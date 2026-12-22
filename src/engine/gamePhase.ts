import { Chess } from 'chess.js';
import type { GamePhase } from '../types/chess';
import { isOpeningTheoryPosition } from './openingBook';

const PIECE_PHASE_VALUE: Record<string, number> = {
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

const PHASE_ORDER: Record<GamePhase, number> = {
  opening: 0,
  middlegame: 1,
  endgame: 2,
};

export interface PgnPhaseAnalysis {
  moveCount: number;
  reachedPhases: Set<GamePhase>;
  terminationPhase: GamePhase;
  phasesByPly: GamePhase[];
}

export interface PgnOpeningMeta {
  eco?: string;
  openingName?: string;
  openingUrl?: string;
}

/**
 * Classifies a single chess position into opening, middlegame, or endgame
 * using opening book membership, material balance, and back-rank development.
 */
export function detectPositionPhase(chess: Chess, ply: number): GamePhase {
  const board = chess.board();
  let totalNonPawnValue = 0;
  let queensCount = 0;
  let minorAndRookCount = 0;
  let majorsAndMinors = 0;
  let backRankPieces = 0;

  for (let row = 0; row < board.length; row++) {
    const rank = board[row];
    for (let col = 0; col < rank.length; col++) {
      const cell = rank[col];
      if (!cell) continue;

      const value = PIECE_PHASE_VALUE[cell.type] ?? 0;
      if (value > 0) {
        totalNonPawnValue += value;
        majorsAndMinors++;
        if (cell.type === 'q') {
          queensCount++;
        } else {
          minorAndRookCount++;
        }
      }

      if (
        (row === 0 && cell.color === 'b' && cell.type !== 'k' && cell.type !== 'r' && cell.type !== 'p') ||
        (row === 7 && cell.color === 'w' && cell.type !== 'k' && cell.type !== 'r' && cell.type !== 'p')
      ) {
        backRankPieces++;
      }
    }
  }

  const protectedEarlyPosition = ply <= 12 && queensCount === 2 && totalNonPawnValue >= 52;
  if (!protectedEarlyPosition) {
    const isEndgame =
      (queensCount === 0 && minorAndRookCount <= 4) ||
      totalNonPawnValue <= 24 ||
      (queensCount === 0 && totalNonPawnValue <= 26) ||
      (queensCount === 0 && majorsAndMinors <= 6);

    if (isEndgame) {
      return 'endgame';
    }
  }

  if (
    isOpeningTheoryPosition(chess.fen()) ||
    (ply <= 20 && backRankPieces >= 3 && totalNonPawnValue >= 48)
  ) {
    return 'opening';
  }

  return 'middlegame';
}

/**
 * Walks a PGN game move-by-move and records monotonic phase transitions
 * (`opening` -> `middlegame` -> `endgame`).
 */
export function analyzePgnPhases(pgn: string): PgnPhaseAnalysis {
  if (!pgn || !pgn.trim()) {
    return {
      moveCount: 0,
      reachedPhases: new Set<GamePhase>(['opening']),
      terminationPhase: 'opening',
      phasesByPly: [],
    };
  }

  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch {
    return {
      moveCount: 0,
      reachedPhases: new Set<GamePhase>(['opening']),
      terminationPhase: 'opening',
      phasesByPly: [],
    };
  }

  const history = chess.history({ verbose: true });
  if (history.length === 0) {
    return {
      moveCount: 0,
      reachedPhases: new Set<GamePhase>(['opening']),
      terminationPhase: 'opening',
      phasesByPly: [],
    };
  }

  const reachedPhases = new Set<GamePhase>();
  const phasesByPly: GamePhase[] = [];
  let currentPhase: GamePhase | null = null;

  for (let i = 0; i < history.length; i++) {
    const move = history[i];
    const detected = detectPositionPhase(new Chess(move.before), i + 1);
    if (currentPhase === null || PHASE_ORDER[detected] > PHASE_ORDER[currentPhase]) {
      currentPhase = detected;
    }
    phasesByPly.push(currentPhase);
    reachedPhases.add(currentPhase);
  }

  const finalDetected = detectPositionPhase(
    new Chess(history[history.length - 1].after),
    history.length,
  );
  if (currentPhase === null || PHASE_ORDER[finalDetected] > PHASE_ORDER[currentPhase]) {
    currentPhase = finalDetected;
  }
  reachedPhases.add(currentPhase);

  return {
    moveCount: Math.ceil(history.length / 2),
    reachedPhases,
    terminationPhase: currentPhase,
    phasesByPly,
  };
}

function readPgnHeader(pgn: string, headerName: string): string | undefined {
  const regex = new RegExp(`^\\[${headerName}\\s+"([^"]*)"\\]`, 'im');
  const match = pgn.match(regex);
  const value = match?.[1]?.trim();
  return value ? value : undefined;
}

function formatOpeningFromUrl(url: string): string | undefined {
  const match = url.match(/\/openings\/([^?#]+)/i);
  if (!match?.[1]) return undefined;

  let decoded = match[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep raw slug if percent-decoding fails
  }

  const spaced = decoded.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return undefined;

  const stripped = spaced.replace(/\s+\d+\.{1,3}\S.*$/, '').trim();
  return stripped || spaced;
}

/**
 * Extracts ECO code, opening name, and ECO URL headers from a PGN string.
 * Falls back to formatting the `/openings/<slug>` URL when `[Opening "..."]` is absent.
 */
export function extractPgnOpeningMeta(pgn: string): PgnOpeningMeta {
  if (!pgn || !pgn.trim()) return {};

  const eco = readPgnHeader(pgn, 'ECO');
  const openingUrl = readPgnHeader(pgn, 'ECOUrl');
  const rawOpeningName = readPgnHeader(pgn, 'Opening');
  const openingName = rawOpeningName ?? (openingUrl ? formatOpeningFromUrl(openingUrl) : undefined);

  const meta: PgnOpeningMeta = {};
  if (eco) meta.eco = eco;
  if (openingName) meta.openingName = openingName;
  if (openingUrl) meta.openingUrl = openingUrl;
  return meta;
}
