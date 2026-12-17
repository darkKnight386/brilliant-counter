import { Chess } from 'chess.js';
import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type { EngineEvalSummary, UserColor } from '../types/chess';

export type UciScore =
  | { type: 'cp'; value: number }
  | { type: 'mate'; value: number };

export interface ParsedUciInfo {
  depth: number;
  multiPv: number;
  score: UciScore;
  bound: 'lowerbound' | 'upperbound' | null;
  pv: string[];
}

export function parseUciInfoLine(line: string): ParsedUciInfo | null {
  if (!line.startsWith('info ')) return null;
  const tokens = line.trim().split(/\s+/);

  let depth: number | null = null;
  let multiPv = 1;
  let score: UciScore | null = null;
  let bound: 'lowerbound' | 'upperbound' | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'depth' && i + 1 < tokens.length) {
      const parsed = Number(tokens[++i]);
      if (Number.isFinite(parsed)) depth = parsed;
    } else if (token === 'multipv' && i + 1 < tokens.length) {
      const parsed = Number(tokens[++i]);
      if (Number.isFinite(parsed)) multiPv = parsed;
    } else if (token === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const val = Number(tokens[++i]);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(val)) {
        score = { type: kind, value: val };
      }
      const next = tokens[i + 1];
      if (next === 'lowerbound' || next === 'upperbound') {
        bound = next;
        i++;
      }
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (depth === null || score === null) {
    return null;
  }

  return { depth, multiPv, score, bound, pv };
}

export function centipawnsToExpectedPoints(cp: number): number {
  return 1 / (1 + Math.exp(-BRILLIANT_CONFIG.EXPECTED_POINTS_COEFF * cp));
}

export function fenSideToMove(fen: string): UserColor {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/**
 * Converts a UCI score (which is always from `sideToMove`'s point of view) into
 * centipawns from `userColor`'s POV, or `null` if it's a mate score.
 */
export function scoreToUserCentipawns(
  score: UciScore,
  sideToMove: UserColor,
  userColor: UserColor
): number | null {
  if (score.type === 'mate') return null;
  const povSign = sideToMove === userColor ? 1 : -1;
  return score.value * povSign;
}

/**
 * Converts a UCI score into a user-POV evaluation summary `{ cp, mate }`.
 */
export function scoreToEvalSummary(
  score: UciScore,
  sideToMove: UserColor,
  userColor: UserColor
): EngineEvalSummary {
  const povSign = sideToMove === userColor ? 1 : -1;
  if (score.type === 'mate') {
    return { cp: null, mate: score.value * povSign };
  }
  return { cp: score.value * povSign, mate: null };
}

/**
 * Converts a UCI score from `sideToMove`'s POV into expected points [0, 1]
 * from `userColor`'s POV. Mate scores map to 1 (user wins) or 0 (user loses).
 */
export function scoreToExpectedPoints(
  score: UciScore,
  sideToMove: UserColor,
  userColor: UserColor
): number {
  const sameSide = sideToMove === userColor;

  if (score.type === 'mate') {
    if (score.value === 0) {
      // Side to move is already checkmated
      return sameSide ? 0 : 1;
    }
    const sideToMoveWins = score.value > 0;
    const userWins = sameSide ? sideToMoveWins : !sideToMoveWins;
    return userWins ? 1 : 0;
  }

  const userCp = score.value * (sameSide ? 1 : -1);
  return centipawnsToExpectedPoints(userCp);
}

/**
 * Converts a UCI LAN move (e.g. "d3b5" or "e7e8q") to SAN in the given FEN.
 */
export function uciToSan(fen: string, lan: string): string {
  if (!lan || lan.length < 4) return lan;
  try {
    const chess = new Chess(fen);
    const from = lan.slice(0, 2);
    const to = lan.slice(2, 4);
    const promotion = lan.length > 4 ? lan[4] : undefined;
    const move = chess.move({ from, to, promotion });
    return move ? move.san : lan;
  } catch {
    return lan;
  }
}

export interface BrilliantRuleEvaluation {
  isBrilliant: boolean;
  epLost: number;
  maxEpLossAllowed: number;
}

export function evaluateBrilliantRules(params: {
  epBest: number;
  epPlayed: number;
  epBestAlternative: number;
  userRating?: number | null;
  fastPassTolerance?: boolean;
}): BrilliantRuleEvaluation {
  const baseMaxLoss = BRILLIANT_CONFIG.MAX_EP_LOSS;

  const maxEpLossAllowed = params.fastPassTolerance
    ? baseMaxLoss + BRILLIANT_CONFIG.FAST_PASS_EP_LOSS_MARGIN
    : baseMaxLoss;

  const minEpAfter = params.fastPassTolerance
    ? BRILLIANT_CONFIG.MIN_EP_AFTER_MOVE - BRILLIANT_CONFIG.FAST_PASS_MIN_EP_MARGIN
    : BRILLIANT_CONFIG.MIN_EP_AFTER_MOVE;

  const maxBestAlt = params.fastPassTolerance
    ? Math.min(0.99, BRILLIANT_CONFIG.MAX_BEST_ALT_EP + BRILLIANT_CONFIG.FAST_PASS_MAX_ALT_MARGIN)
    : BRILLIANT_CONFIG.MAX_BEST_ALT_EP;

  const epLost = Math.max(0, params.epBest - params.epPlayed);
  const passesLoss = epLost <= maxEpLossAllowed;
  const passesAfter = params.epPlayed >= minEpAfter;
  const passesNotAlreadyWinning = params.epBestAlternative < maxBestAlt;

  return {
    isBrilliant: passesLoss && passesAfter && passesNotAlreadyWinning,
    epLost,
    maxEpLossAllowed,
  };
}
