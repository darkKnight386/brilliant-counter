/**
 * Shared board-level piece safety, SEE, trapped-piece, danger-levels, and
 * sacrifice helpers used by the Algorithm Lab test detectors.
 *
 * Concepts reference:
 * - WintrCat/wintrchess (GPL-3.0, d145b2096895): pieceSafety, dangerLevels, pieceTrapped
 * - acunli/whatsthisposition (GPL-3.0, 0e386a85c0c5): safety.ts (SEE + mate-allowing note)
 * - shreyashchandra/Wazir (a0fd308a5f51): hangingPieces, isSacrifice
 */
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const ORDER_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

export interface BoardPieceInfo {
  square: Square;
  type: PieceSymbol;
  color: Color;
  value: number;
}

export function oppositeColor(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

export function setTurnFen(fen: string, turn: Color): string {
  const parts = fen.split(' ');
  parts[1] = turn;
  parts[3] = '-';
  return parts.join(' ');
}

function safeChess(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    try {
      return new Chess(fen, { skipValidation: true });
    } catch {
      return null;
    }
  }
}

/**
 * Legal Static Exchange Evaluation (SEE) on `target` from `chess.turn()`'s POV.
 * Stops cleanly if a capture sequence is no longer profitable.
 */
export function seeLegal(chess: Chess, target: Square): number {
  const victim = chess.get(target);
  if (!victim) return 0;

  const side = chess.turn();
  const attackers = chess.attackers(target, side);
  if (attackers.length === 0) return 0;

  const captures = [];
  for (const from of attackers) {
    const moves = chess.moves({ verbose: true, square: from });
    for (const m of moves) {
      if (m.to !== target) continue;
      if (m.promotion && m.promotion !== 'q') continue;
      captures.push(m);
    }
  }
  if (captures.length === 0) return 0;

  let minRank = Infinity;
  for (const c of captures) {
    const r = ORDER_VALUE[c.piece];
    if (r < minRank) minRank = r;
  }

  let best = 0;
  for (const cap of captures) {
    if (ORDER_VALUE[cap.piece] !== minRank) continue;
    const promoBonus = cap.promotion ? PIECE_VALUE[cap.promotion] - 1 : 0;
    const immediate = PIECE_VALUE[victim.type] + promoBonus;
    chess.move(cap);
    const reply = seeLegal(chess, target);
    chess.undo();
    const gain = immediate - reply;
    if (gain > best) best = gain;
  }

  return best;
}

/**
 * Returns non-pawn, non-king pieces of `color` that the opponent can capture for
 * a positive SEE gain (> `minLossExclusive`).
 */
export function getUnsafePiecesSee(
  fen: string,
  color: Color,
  minLossExclusive = 0
): Array<BoardPieceInfo & { seeLoss: number }> {
  const opp = oppositeColor(color);
  const turnFen = fen.split(' ')[1] === opp ? fen : setTurnFen(fen, opp);
  const chess = safeChess(turnFen);
  if (!chess) return [];

  const out: Array<BoardPieceInfo & { seeLoss: number }> = [];
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === 'p' || p.type === 'k') continue;
      const loss = seeLegal(chess, p.square);
      if (loss > minLossExclusive) {
        out.push({
          square: p.square,
          type: p.type,
          color: p.color,
          value: PIECE_VALUE[p.type],
          seeLoss: loss,
        });
      }
    }
  }
  return out;
}

/**
 * Wazir-style hanging piece detector: minor or bigger pieces attacked by a
 * cheaper piece or attacked while undefended.
 */
export function getHangingPiecesSimple(fen: string, color: Color): Map<Square, number> {
  const chess = safeChess(fen);
  const out = new Map<Square, number>();
  if (!chess) return out;
  const opp = oppositeColor(color);

  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === 'k' || p.type === 'p') continue;
      const attackers = chess.attackers(p.square, opp);
      if (attackers.length === 0) continue;
      const cheapest = Math.min(
        ...attackers.map((sq) => PIECE_VALUE[chess.get(sq)?.type ?? 'k'])
      );
      const defended = chess.attackers(p.square, color).length > 0;
      if (cheapest < PIECE_VALUE[p.type] || !defended) {
        out.set(p.square, PIECE_VALUE[p.type]);
      }
    }
  }
  return out;
}

/**
 * Wazir `isSacrifice`: true when the move leaves a minor+ piece newly hanging
 * (or lands it hanging) worth strictly more than what the move captured.
 */
export function isSacrificeWazir(fenBefore: string, uci: string): boolean {
  const before = safeChess(fenBefore);
  const after = safeChess(fenBefore);
  if (!before || !after) return false;
  const mover = before.turn();
  const hangingBefore = getHangingPiecesSimple(fenBefore, mover);

  let move;
  try {
    move = after.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined,
    });
  } catch {
    return false;
  }
  if (after.isCheckmate()) return false;
  const captured = move.captured ? PIECE_VALUE[move.captured] : 0;
  const hangingAfter = getHangingPiecesSimple(after.fen(), mover);
  let worst = 0;
  for (const [sq, val] of hangingAfter) {
    if (!hangingBefore.has(sq) || sq === move.to) {
      worst = Math.max(worst, val);
    }
  }
  return worst >= 3 && worst > captured;
}

/** Was the piece on `square` capturable for profit right now? */
export function wasFreeMaterial(fen: string, square: Square): boolean {
  const chess = safeChess(fen);
  if (!chess) return false;
  const target = chess.get(square);
  if (!target) return false;
  const opp = oppositeColor(target.color);
  const evalBoard = chess.turn() === opp ? chess : safeChess(setTurnFen(fen, opp));
  if (!evalBoard) return false;
  return seeLegal(evalBoard, square) > 0;
}

/** True if `piece` is unsafe where it stands AND every legal move leaves it unsafe. */
export function isTrappedSee(fen: string, square: Square, color: Color): boolean {
  const own = safeChess(setTurnFen(fen, color));
  if (!own) return false;
  const piece = own.get(square);
  if (!piece || piece.color !== color) return false;

  const oppBoard = safeChess(setTurnFen(fen, oppositeColor(color)));
  if (!oppBoard || seeLegal(oppBoard, square) <= 0) return false;

  const moves = own.moves({ square, verbose: true });
  if (moves.length === 0) return true;

  return moves.every((m) => {
    if (m.captured && PIECE_VALUE[m.captured] >= PIECE_VALUE[piece.type]) return false;
    const next = safeChess(m.after);
    if (!next) return true;
    return seeLegal(next, m.to) > 0;
  });
}

/**
 * Checks whether EVERY legal capture of `piece` leaves the taker with an equal or
 * greater counter-hanging piece (and optionally, mate-in-1 when `includeMateInOne`
 * is true — WintrChess enables it, whatsthisposition deliberately disables it).
 */
export function allCapturesBackfire(
  fenAfter: string,
  piece: BoardPieceInfo,
  options: { includeMateInOne?: boolean; toleranceMinusOne?: boolean } = {}
): boolean {
  const chess = safeChess(fenAfter);
  if (!chess) return false;
  const taker = oppositeColor(piece.color);
  if (chess.turn() !== taker) return false;

  const captures = chess.moves({ verbose: true }).filter((m) => m.to === piece.square);
  if (captures.length === 0) return false;

  const minThreat = options.toleranceMinusOne
    ? Math.max(2, piece.value - 1)
    : piece.value;

  return captures.every((cap) => {
    const afterCap = safeChess(cap.after);
    if (!afterCap) return false;

    if (options.includeMateInOne && piece.value < 9) {
      const hasMate = afterCap.moves().some((san) => san.endsWith('#'));
      if (hasMate) return true;
    }

    const oppUnsafe = getUnsafePiecesSee(cap.after, taker, minThreat - 1);
    return oppUnsafe.some((u) => u.value >= minThreat);
  });
}

/**
 * Simplified WintrChess `pieceSafety` check (attackers vs defenders, pawn defense,
 * cheaper attacker, rook-for-two-minors approximation).
 */
export function isPieceSafeWintr(fen: string, square: Square, color: Color): boolean {
  const chess = safeChess(fen);
  if (!chess) return true;
  const piece = chess.get(square);
  if (!piece || piece.color !== color) return true;

  const opp = oppositeColor(color);
  const attackers = chess.attackers(square, opp);
  const defenders = chess.attackers(square, color);
  if (attackers.length === 0) return true;

  const attVals = attackers.map((s) => ORDER_VALUE[chess.get(s)?.type ?? 'k']);
  const defVals = defenders.map((s) => ORDER_VALUE[chess.get(s)?.type ?? 'k']);
  const pVal = ORDER_VALUE[piece.type];

  // Lower-value direct attacker -> unsafe
  if (attVals.some((v) => v < pVal)) return false;
  // Attackers <= defenders -> safe
  if (attackers.length <= defenders.length) return true;
  // Defended by pawn -> safe (if no cheaper direct attacker)
  if (defVals.some((v) => v === 1)) return true;

  const minAtt = Math.min(...attVals);
  if (pVal < minAtt && defVals.some((v) => v < minAtt)) return true;
  return false;
}

export function getUnsafePiecesWintr(
  fen: string,
  color: Color,
  capturedValue = 0
): BoardPieceInfo[] {
  const chess = safeChess(fen);
  if (!chess) return [];
  const out: BoardPieceInfo[] = [];
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === 'p' || p.type === 'k') continue;
      const val = PIECE_VALUE[p.type];
      if (val <= capturedValue) continue;
      if (!isPieceSafeWintr(fen, p.square, color)) {
        out.push({ square: p.square, type: p.type, color, value: val });
      }
    }
  }
  return out;
}

/**
 * `acunli/whatsthisposition` style sacrifice detector (with declined-offer
 * awareness and no mate-in-1 disqualification).
 */
export function detectSacrificeWhatsthisposition(
  fenBefore: string,
  uci: string,
  fenPrevious?: string
): BoardPieceInfo[] {
  const chess = safeChess(fenBefore);
  if (!chess) return [];
  let move;
  try {
    move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined,
    });
  } catch {
    return [];
  }
  if (move.promotion) return [];
  const mover = move.color;
  const captured = move.captured ? PIECE_VALUE[move.captured] : 0;

  const declined = fenPrevious ? getUnsafePiecesSee(fenPrevious, mover, 0) : [];
  const before = getUnsafePiecesSee(fenBefore, mover, 0);
  const after = getUnsafePiecesSee(move.after, mover, captured);
  const afterInCheck = safeChess(move.after)?.inCheck() ?? false;

  if (!afterInCheck && after.length < before.length) return [];
  if (after.length === 0) return [];

  const fresh = after.filter(
    (pc) =>
      (pc.square === move.to ||
        !declined.some((d) => d.square === pc.square && d.type === pc.type)) &&
      pc.seeLoss > captured
  );
  if (fresh.length === 0) return [];

  // Deliberately does NOT treat mate-in-1 as "backfiring" (whatsthisposition rule)
  if (fresh.every((pc) => allCapturesBackfire(move.after, pc, { includeMateInOne: false }))) {
    return [];
  }

  const trappedBefore = before.filter((pc) => isTrappedSee(fenBefore, pc.square, mover));
  const trappedAfter = after.filter((pc) => isTrappedSee(move.after, pc.square, mover));
  if (trappedAfter.length === after.length) return [];
  if (trappedBefore.some((pc) => pc.square === move.from)) return [];
  if (trappedAfter.length < trappedBefore.length) return [];

  return fresh.filter((pc) => !trappedAfter.some((t) => t.square === pc.square));
}

/**
 * Total material balance (incl. pawns) from `mover`'s POV.
 */
export function materialBalance(fen: string, mover: Color): number {
  const chess = safeChess(fen);
  if (!chess) return 0;
  let score = 0;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p) continue;
      score += (p.color === mover ? 1 : -1) * PIECE_VALUE[p.type];
    }
  }
  return score;
}

/**
 * Measures net material change along an engine PV until captures settle
 * (used by Chesskit and En Croissant sacrifice approximations).
 */
export function pvSettledMaterialDelta(
  fenBefore: string,
  pv: string[],
  mover: Color,
  maxPlies = 8
): number {
  const chess = safeChess(fenBefore);
  if (!chess) return 0;
  const start = materialBalance(fenBefore, mover);
  const deltas: number[] = [];
  const took: boolean[] = [];

  for (const uci of pv.slice(0, maxPlies)) {
    if (!uci || uci.length < 4) break;
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      took.push(Boolean(m.captured));
      deltas.push(materialBalance(chess.fen(), mover) - start);
    } catch {
      break;
    }
  }

  for (let k = deltas.length - 1; k >= 0; k--) {
    if (!took[k] && (k + 1 >= took.length || !took[k + 1])) {
      return deltas[k];
    }
  }
  return deltas.length > 0 ? deltas[deltas.length - 1] : 0;
}

/**
 * Checks whether the played move immediately leaves `mover` down > `minDrop` pawns
 * after a capture-only quiescence exchange on the board (used as a lightweight
 * En Croissant / Chesskit material sacrifice check).
 */
export function immediatePieceDropAfterCaptures(
  fenBefore: string,
  uci: string,
  capturedPiece?: PieceSymbol
): number {
  const chess = safeChess(fenBefore);
  if (!chess) return 0;
  const mover = chess.turn();
  const unsafeBefore = getUnsafePiecesSee(fenBefore, mover, 0);
  let move;
  try {
    move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined,
    });
  } catch {
    return 0;
  }
  const capturedVal = capturedPiece ? PIECE_VALUE[capturedPiece] : move.captured ? PIECE_VALUE[move.captured] : 0;
  const unsafeAfter = getUnsafePiecesSee(chess.fen(), mover, 0);
  const worstAfter = unsafeAfter.reduce((m, p) => Math.max(m, p.seeLoss), 0);
  const worstBefore = unsafeBefore.reduce((m, p) => Math.max(m, p.seeLoss), 0);
  const netDrop = worstAfter - capturedVal;
  if (worstAfter > worstBefore || move.to === unsafeAfter.find((u) => u.seeLoss === worstAfter)?.square) {
    return Math.max(0, netDrop);
  }
  return 0;
}
