import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { BRILLIANT_CONFIG, type PieceLetter } from '../config/brilliantConfig';
import type { OfferedPiece, SacrificeCandidate, UserColor } from '../types/chess';
import { isOpeningTheoryPosition } from './openingBook';

const NON_PAWN_PIECES = new Set<PieceSymbol>(['n', 'b', 'r', 'q']);

const ATTACKER_ORDER_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

function getPieceValue(piece: PieceSymbol): number {
  return BRILLIANT_CONFIG.PIECE_VALUES[piece as PieceLetter] ?? 0;
}

/**
 * Static Exchange Evaluation (SEE) on `targetSquare` from the point of view of
 * `chess.turn()`, playing out legal captures on `targetSquare` with either side
 * able to stop at any point.
 */
export function seeOnSquare(chess: Chess, targetSquare: Square): number {
  const victim = chess.get(targetSquare);
  if (!victim) return 0;

  const sideToMove = chess.turn();
  const attackerSquares = chess.attackers(targetSquare, sideToMove);
  if (attackerSquares.length === 0) return 0;

  const candidateCaptures: Move[] = [];
  for (const fromSq of attackerSquares) {
    const movesFromSq = chess.moves({ verbose: true, square: fromSq });
    for (const m of movesFromSq) {
      if (m.to !== targetSquare) continue;
      // For pawn promotion captures, only consider queen promotion (best value)
      if (m.promotion && m.promotion !== 'q') continue;
      candidateCaptures.push(m);
    }
  }

  if (candidateCaptures.length === 0) return 0;

  let minAttackerRank = Infinity;
  for (const m of candidateCaptures) {
    const rank = ATTACKER_ORDER_VALUE[m.piece];
    if (rank < minAttackerRank) minAttackerRank = rank;
  }

  const leastValuableCaptures = candidateCaptures.filter(
    (m) => ATTACKER_ORDER_VALUE[m.piece] === minAttackerRank
  );

  let bestGain = 0; // Stopping is always an option (0 gain)
  for (const cap of leastValuableCaptures) {
    const promoBonus = cap.promotion
      ? getPieceValue(cap.promotion) - BRILLIANT_CONFIG.PIECE_VALUES.p
      : 0;
    const immediateGain = getPieceValue(victim.type) + promoBonus;

    chess.move(cap);
    const opponentReplyGain = seeOnSquare(chess, targetSquare);
    chess.undo();

    const netGain = immediateGain - opponentReplyGain;
    if (netGain > bestGain) {
      bestGain = netGain;
    }
  }

  return bestGain;
}

function makeOpponentTurnFen(fen: string): string {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-'; // Clear en-passant target when artificially flipping side to move
  return parts.join(' ');
}

/**
 * Pseudo-legal Static Exchange Evaluation (SEE) on `targetSquare` from `sideToMove`'s POV.
 * Used when the mover's king is currently in check so unrelated already-hanging pieces
 * are measured accurately instead of returning 0 (and defended pieces aren't falsely marked
 * hanging because legal recaptures would be blocked by the existing check).
 */
function seePseudoLegal(
  chess: Chess,
  targetSquare: Square,
  sideToMove: UserColor
): number {
  const victim = chess.get(targetSquare);
  if (!victim) return 0;

  const attackerSquares = chess.attackers(targetSquare, sideToMove);
  if (attackerSquares.length === 0) return 0;

  let minRank = Infinity;
  for (const fromSq of attackerSquares) {
    const piece = chess.get(fromSq);
    if (!piece) continue;
    const rank = ATTACKER_ORDER_VALUE[piece.type];
    if (rank < minRank) minRank = rank;
  }

  const oppSide: UserColor = sideToMove === 'w' ? 'b' : 'w';
  const targetRank = targetSquare[1];
  let bestGain = 0;

  for (const fromSq of attackerSquares) {
    const attacker = chess.get(fromSq);
    if (!attacker || ATTACKER_ORDER_VALUE[attacker.type] !== minRank) continue;

    const isPromotion =
      attacker.type === 'p' && (targetRank === '1' || targetRank === '8');
    const promoBonus = isPromotion
      ? BRILLIANT_CONFIG.PIECE_VALUES.q - BRILLIANT_CONFIG.PIECE_VALUES.p
      : 0;
    const immediateGain = getPieceValue(victim.type) + promoBonus;

    chess.remove(fromSq);
    chess.put(
      isPromotion ? { type: 'q', color: attacker.color } : attacker,
      targetSquare
    );
    const opponentReplyGain = seePseudoLegal(chess, targetSquare, oppSide);
    chess.put(victim, targetSquare);
    chess.put(attacker, fromSq);

    const netGain = immediateGain - opponentReplyGain;
    if (netGain > bestGain) {
      bestGain = netGain;
    }
  }

  return bestGain;
}

function seeBeforeMove(chessBefore: Chess, square: Square): number {
  if (chessBefore.inCheck()) {
    const oppColor: UserColor = chessBefore.turn() === 'w' ? 'b' : 'w';
    const scratch = new Chess(chessBefore.fen(), { skipValidation: true });
    return seePseudoLegal(scratch, square, oppColor);
  }
  const flipped = new Chess(makeOpponentTurnFen(chessBefore.fen()), {
    skipValidation: true,
  });
  return seeOnSquare(flipped, square);
}

function isPieceAlreadyTrappedAndLost(
  chessBefore: Chess,
  fromSq: Square,
  userColor: UserColor
): boolean {
  const lossBefore = seeBeforeMove(chessBefore, fromSq);
  if (lossBefore < BRILLIANT_CONFIG.TRAPPED_BEFORE_THRESHOLD) {
    return false;
  }

  // Check if this piece had any safe square to move to
  const pieceMoves = chessBefore.moves({ verbose: true, square: fromSq });
  for (const escapeMove of pieceMoves) {
    chessBefore.move(escapeMove);
    const capVal = escapeMove.captured ? getPieceValue(escapeMove.captured) : 0;
    const escapeLoss = seeOnSquare(chessBefore, escapeMove.to);
    chessBefore.undo();

    if (escapeLoss - capVal < BRILLIANT_CONFIG.TRAPPED_BEFORE_THRESHOLD) {
      return false;
    }
  }

  // Check if another legal move could safely defend `fromSq` without dropping >= 2 elsewhere
  const allMoves = chessBefore.moves({ verbose: true });
  for (const m of allMoves) {
    if (m.from === fromSq) continue;
    chessBefore.move(m);
    const lossAfterDefense = seeOnSquare(chessBefore, fromSq);
    if (lossAfterDefense < BRILLIANT_CONFIG.TRAPPED_BEFORE_THRESHOLD) {
      // Ensure this defending move didn't just hang another piece for free
      const board = chessBefore.board();
      let hangsSomethingElse = false;
      for (const row of board) {
        for (const cell of row) {
          if (!cell || cell.color !== userColor || !NON_PAWN_PIECES.has(cell.type)) continue;
          const capVal = m.captured ? getPieceValue(m.captured) : 0;
          if (seeOnSquare(chessBefore, cell.square) - capVal >= BRILLIANT_CONFIG.MIN_NET_SACRIFICE) {
            hangsSomethingElse = true;
            break;
          }
        }
        if (hangsSomethingElse) break;
      }
      chessBefore.undo();
      if (!hangsSomethingElse) {
        return false;
      }
    } else {
      chessBefore.undo();
    }
  }

  return true;
}

export interface AnalyzeMoveInput {
  fenBefore: string;
  san: string;
  ply: number;
  moveNumber: number;
  userColor: UserColor;
}

/**
 * Evaluates a single move in a known position for Step 1 sacrifice candidacy.
 * Returns null if rejected by any Step 1 filter rule.
 */
export function analyzePositionSacrifice(input: AnalyzeMoveInput): SacrificeCandidate | null {
  const chessBefore = new Chess(input.fenBefore);
  if (chessBefore.turn() !== input.userColor) {
    return null;
  }

  const legalMoves = chessBefore.moves({ verbose: true });
  // Reject forced positions with only one legal move
  if (legalMoves.length <= 1) {
    return null;
  }

  const move = chessBefore.move(input.san);
  if (!move) return null;

  const fenAfter = chessBefore.fen();

  // Reject known opening theory
  if (isOpeningTheoryPosition(fenAfter)) {
    return null;
  }

  const capturedValue = move.captured ? getPieceValue(move.captured) : 0;
  const chessAfter = new Chess(fenAfter);
  const oppColor = input.userColor === 'w' ? 'b' : 'w';

  const offeredPieces: OfferedPiece[] = [];

  const board = chessAfter.board();
  // Create a clean original chessBefore instance for trap/hanging checks
  const cleanBefore = new Chess(input.fenBefore);

  for (const row of board) {
    for (const cell of row) {
      if (!cell) continue;
      if (cell.color !== input.userColor) continue;
      if (!NON_PAWN_PIECES.has(cell.type)) continue;

      if (!chessAfter.isAttacked(cell.square, oppColor)) continue;

      let lossAfter = seeOnSquare(chessAfter, cell.square);
      if (cell.square === move.to && move.promotion) {
        const promoGain = getPieceValue(move.promotion) - BRILLIANT_CONFIG.PIECE_VALUES.p;
        lossAfter = Math.max(0, lossAfter - promoGain);
      }

      const netSacrifice = lossAfter - capturedValue;
      if (netSacrifice < BRILLIANT_CONFIG.MIN_NET_SACRIFICE) continue;

      if (cell.square === move.to) {
        if (isPieceAlreadyTrappedAndLost(cleanBefore, move.from, input.userColor)) {
          continue;
        }
      } else {
        // Piece elsewhere on the board: reject if it was already hanging >= this much before the move,
        // unless the user is not escaping check and plays an active move (capture or check).
        const lossBefore = seeBeforeMove(cleanBefore, cell.square);
        if (lossBefore >= lossAfter && lossBefore >= BRILLIANT_CONFIG.TRAPPED_BEFORE_THRESHOLD) {
          const isActiveMove =
            !cleanBefore.inCheck() &&
            (Boolean(move.captured) || move.san.includes('+') || move.san.includes('#'));
          if (!isActiveMove) {
            continue;
          }
        }
      }

      offeredPieces.push({
        square: cell.square,
        piece: cell.type as PieceLetter,
        maxMaterialLost: lossAfter,
        netSacrifice,
      });
    }
  }

  if (offeredPieces.length === 0) {
    return null;
  }

  offeredPieces.sort((a, b) => {
    if (b.netSacrifice !== a.netSacrifice) {
      return b.netSacrifice - a.netSacrifice;
    }
    if (a.square === move.to && b.square !== move.to) return -1;
    if (b.square === move.to && a.square !== move.to) return 1;
    return 0;
  });

  const bestCandidate = offeredPieces[0];

  return {
    ply: input.ply,
    moveNumber: input.moveNumber,
    san: move.san,
    lan: move.lan,
    from: move.from,
    to: move.to,
    piece: move.piece as PieceLetter,
    captured: move.captured as PieceLetter | undefined,
    fenBefore: input.fenBefore,
    fenAfter,
    userColor: input.userColor,
    sacrificedPiece: bestCandidate.piece,
    sacrificedSquare: bestCandidate.square,
    maxMaterialLost: bestCandidate.maxMaterialLost,
    capturedValue,
    netSacrifice: bestCandidate.netSacrifice,
    offeredPieces,
  };
}

/**
 * Parses a PGN string and extracts all Step 1 sacrifice candidates played by `userColor`.
 */
export function findSacrificeCandidatesFromPgn(
  pgn: string,
  userColor: UserColor
): SacrificeCandidate[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const history = chess.history({ verbose: true });
  const candidates: SacrificeCandidate[] = [];

  for (let i = 0; i < history.length; i++) {
    const move = history[i];
    if (move.color !== userColor) continue;

    const ply = i + 1;
    const moveNumber = Math.floor(i / 2) + 1;
    const candidate = analyzePositionSacrifice({
      fenBefore: move.before,
      san: move.san,
      ply,
      moveNumber,
      userColor,
    });
    if (candidate) {
      candidates.push(candidate);
    }
  }

  return candidates;
}
