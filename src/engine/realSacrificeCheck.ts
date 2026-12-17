import { Chess, type Move, type Square } from 'chess.js';
import { BRILLIANT_CONFIG, type PieceLetter } from '../config/brilliantConfig';
import type { OfferedPiece, SacrificeCandidate, UserColor } from '../types/chess';
import type { UciEngineAdapter } from './uciEngine';

export interface RealSacrificeOutcome {
  isRealSacrifice: boolean;
  isForcedMate: boolean;
  verifiedPiece: OfferedPiece;
  acceptedLineSan: string[];
}

export function getUserMaterialBalance(chess: Chess, userColor: UserColor): number {
  let balance = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const val = BRILLIANT_CONFIG.PIECE_VALUES[cell.type as PieceLetter] ?? 0;
      balance += cell.color === userColor ? val : -val;
    }
  }
  return balance;
}

function playLanMove(chess: Chess, lan: string): Move | null {
  if (!lan || lan.length < 4) return null;
  const from = lan.slice(0, 2);
  const to = lan.slice(2, 4);
  const promotion = lan.length > 4 ? lan[4] : undefined;
  try {
    return chess.move({ from, to, promotion });
  } catch {
    return null;
  }
}

function pvLanListToSan(startFen: string, pvLan: string[]): string[] {
  const sim = new Chess(startFen);
  const sans: string[] = [];
  for (const lan of pvLan) {
    const move = playLanMove(sim, lan);
    if (!move) break;
    sans.push(move.san);
  }
  return sans;
}

async function verifySingleOfferedPiece(
  candidate: SacrificeCandidate,
  offered: OfferedPiece,
  baselineBalance: number,
  engine: UciEngineAdapter,
  signal?: AbortSignal
): Promise<RealSacrificeOutcome> {
  const chessAfter = new Chess(candidate.fenAfter);
  const captures = chessAfter
    .moves({ verbose: true })
    .filter((m) => m.to === (offered.square as Square));

  if (captures.length === 0) {
    return {
      isRealSacrifice: false,
      isForcedMate: false,
      verifiedPiece: offered,
      acceptedLineSan: [],
    };
  }

  const acceptAnalysis = await engine.analyzePosition(
    candidate.fenAfter,
    BRILLIANT_CONFIG.REAL_SACRIFICE_DEPTH,
    1,
    signal,
    { searchMoves: captures.map((m) => m.lan) }
  );

  const line = acceptAnalysis.lines[0];
  if (!line || line.pv.length === 0) {
    return {
      isRealSacrifice: false,
      isForcedMate: false,
      verifiedPiece: offered,
      acceptedLineSan: [],
    };
  }

  const initialLineSan = pvLanListToSan(candidate.fenAfter, line.pv.slice(0, 8));

  // On fenAfter, it is the opponent's turn: mate <= 0 means opponent is getting mated (forced mate for user)
  if (line.score.type === 'mate' && line.score.value <= 0) {
    return {
      isRealSacrifice: true,
      isForcedMate: true,
      verifiedPiece: offered,
      acceptedLineSan: initialLineSan,
    };
  }

  const sim = new Chess(candidate.fenAfter);
  const pvQueue = [...line.pv];
  const lineSan: string[] = [];

  async function ensurePvAvailable(): Promise<void> {
    if (pvQueue.length > 0 || sim.isGameOver()) return;
    const ext = await engine.analyzePosition(
      sim.fen(),
      Math.min(12, BRILLIANT_CONFIG.REAL_SACRIFICE_DEPTH),
      1,
      signal
    );
    const extPv = ext.lines[0]?.pv;
    if (extPv && extPv.length > 0) {
      pvQueue.push(...extPv);
    }
  }

  async function peekNextLan(): Promise<string | null> {
    await ensurePvAvailable();
    return pvQueue[0] ?? null;
  }

  async function popAndPlayNext(): Promise<Move | null> {
    await ensurePvAvailable();
    const lan = pvQueue.shift();
    if (!lan) return null;
    const played = playLanMove(sim, lan);
    if (!played) return null;
    lineSan.push(played.san);
    return played;
  }

  // Ply 1: opponent captures the offered piece
  const oppCapture = await popAndPlayNext();
  if (!oppCapture) {
    return {
      isRealSacrifice: false,
      isForcedMate: false,
      verifiedPiece: offered,
      acceptedLineSan: initialLineSan,
    };
  }

  if (sim.isCheckmate() && sim.turn() !== candidate.userColor) {
    return {
      isRealSacrifice: true,
      isForcedMate: true,
      verifiedPiece: offered,
      acceptedLineSan: lineSan,
    };
  }

  const maxUserMoves = BRILLIANT_CONFIG.REAL_SACRIFICE_LOOKAHEAD_USER_MOVES;
  for (let userMoveIdx = 1; userMoveIdx <= maxUserMoves; userMoveIdx++) {
    if (sim.isGameOver()) break;

    const userMove = await popAndPlayNext();
    if (!userMove) break;

    if (sim.isCheckmate()) {
      return {
        isRealSacrifice: true,
        isForcedMate: true,
        verifiedPiece: offered,
        acceptedLineSan: lineSan,
      };
    }

    if (userMoveIdx < maxUserMoves) {
      // Opponent reply before user's next move
      if (!sim.isGameOver()) {
        const oppReply = await popAndPlayNext();
        if (oppReply) {
          // If no recapture exchange continues on userMove.to, check if user already won it back
          const nextLanAfterOpp = await peekNextLan();
          const continuingOnSameSquare =
            nextLanAfterOpp !== null &&
            nextLanAfterOpp.slice(2, 4) === userMove.to &&
            oppReply.to === userMove.to;

          if (!continuingOnSameSquare && getUserMaterialBalance(sim, candidate.userColor) >= baselineBalance) {
            return {
              isRealSacrifice: false,
              isForcedMate: false,
              verifiedPiece: offered,
              acceptedLineSan: lineSan.length > 0 ? lineSan : initialLineSan,
            };
          }
        }
      }
    } else {
      // On user's 2nd move: finish any capture exchange in progress on userMove.to
      const exchangeSquare = userMove.to;
      while (!sim.isGameOver()) {
        const nextLan = await peekNextLan();
        if (!nextLan) break;
        const targetSq = nextLan.slice(2, 4) as Square;
        if (targetSq !== exchangeSquare) break;
        const targetOccupant = sim.get(targetSq);
        if (!targetOccupant) break;

        const exchangeMove = await popAndPlayNext();
        if (!exchangeMove) break;
        if (sim.isCheckmate() && sim.turn() !== candidate.userColor) {
          return {
            isRealSacrifice: true,
            isForcedMate: true,
            verifiedPiece: offered,
            acceptedLineSan: lineSan,
          };
        }
      }

      if (getUserMaterialBalance(sim, candidate.userColor) >= baselineBalance) {
        return {
          isRealSacrifice: false,
          isForcedMate: false,
          verifiedPiece: offered,
          acceptedLineSan: lineSan.length > 0 ? lineSan : initialLineSan,
        };
      }
    }
  }

  // Append a couple more moves from remaining PV for display context
  while (lineSan.length < 6 && pvQueue.length > 0 && !sim.isGameOver()) {
    const extra = await popAndPlayNext();
    if (!extra) break;
  }

  return {
    isRealSacrifice: true,
    isForcedMate: false,
    verifiedPiece: offered,
    acceptedLineSan: lineSan.length > 0 ? lineSan : initialLineSan,
  };
}

/**
 * Checks whether at least one hanging piece in `candidate.offeredPieces` is a real
 * sacrifice (not recovered within the user's next 2 moves once any ongoing
 * exchange finishes, unless the line leads to forced checkmate).
 */
export async function checkRealSacrifice(
  candidate: SacrificeCandidate,
  engine: UciEngineAdapter,
  signal?: AbortSignal
): Promise<RealSacrificeOutcome> {
  const offeredList =
    candidate.offeredPieces && candidate.offeredPieces.length > 0
      ? candidate.offeredPieces
      : [
          {
            square: candidate.sacrificedSquare,
            piece: candidate.sacrificedPiece,
            maxMaterialLost: candidate.maxMaterialLost,
            netSacrifice: candidate.netSacrifice,
          },
        ];

  if (!BRILLIANT_CONFIG.ENABLE_REAL_SACRIFICE_CHECK) {
    return {
      isRealSacrifice: true,
      isForcedMate: false,
      verifiedPiece: offeredList[0],
      acceptedLineSan: [],
    };
  }

  const baselineBalance = getUserMaterialBalance(
    new Chess(candidate.fenBefore),
    candidate.userColor
  );

  let fallbackOutcome: RealSacrificeOutcome | null = null;
  for (const offered of offeredList) {
    const outcome = await verifySingleOfferedPiece(
      candidate,
      offered,
      baselineBalance,
      engine,
      signal
    );
    if (!fallbackOutcome) fallbackOutcome = outcome;
    if (outcome.isRealSacrifice) {
      return outcome;
    }
  }

  return (
    fallbackOutcome ?? {
      isRealSacrifice: false,
      isForcedMate: false,
      verifiedPiece: offeredList[0],
      acceptedLineSan: [],
    }
  );
}
