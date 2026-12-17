import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import {
  centipawnsToExpectedPoints,
  evaluateBrilliantRules,
  parseUciInfoLine,
  scoreToExpectedPoints,
} from '../uciParser';
import { createLineBasedUciEngine } from '../uciEngine';
import { evaluateCandidateWithEngine } from '../brilliantEvaluator';
import { checkRealSacrifice } from '../realSacrificeCheck';
import { analyzePositionSacrifice, findSacrificeCandidatesFromPgn } from '../sacrificeFilter';
import type { UciEngineAdapter } from '../uciEngine';

const require = createRequire(import.meta.url);

function createNodeStockfishAdapter(): UciEngineAdapter {
  const findEngine = require('stockfish').findEngine as (kind: string) => string;
  const enginePath = findEngine('lite-single');
  const child = spawn(process.execPath, [enginePath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let lineHandler: ((line: string) => void) | null = null;
  let buffer = '';

  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim()) {
        lineHandler?.(line);
      }
    }
  });

  return createLineBasedUciEngine({
    send: (cmd) => {
      if (!child.killed && child.stdin.writable) {
        child.stdin.write(`${cmd}\n`);
      }
    },
    subscribe: (cb) => {
      lineHandler = cb;
    },
    terminate: () => {
      try {
        child.stdin.write('quit\n');
      } catch {
        // ignore
      }
      child.kill();
    },
  });
}

describe('UCI score conversion and expected points', () => {
  it('computes expected points formula accurately', () => {
    expect(centipawnsToExpectedPoints(0)).toBeCloseTo(0.5, 6);
    expect(centipawnsToExpectedPoints(100)).toBeCloseTo(
      1 / (1 + Math.exp(-0.00368208 * 100)),
      6
    );
    expect(centipawnsToExpectedPoints(-300)).toBeCloseTo(
      1 / (1 + Math.exp(-0.00368208 * -300)),
      6
    );
  });

  it('converts UCI scores accurately when user plays Black (both before and after move)', () => {
    // Position BEFORE Black moves: sideToMove is 'b' (same as userColor 'b')
    expect(scoreToExpectedPoints({ type: 'cp', value: 200 }, 'b', 'b')).toBeCloseTo(
      centipawnsToExpectedPoints(200),
      6
    );
    expect(scoreToExpectedPoints({ type: 'cp', value: -200 }, 'b', 'b')).toBeCloseTo(
      centipawnsToExpectedPoints(-200),
      6
    );
    expect(scoreToExpectedPoints({ type: 'mate', value: 3 }, 'b', 'b')).toBe(1);
    expect(scoreToExpectedPoints({ type: 'mate', value: -3 }, 'b', 'b')).toBe(0);

    // Position AFTER Black moves: sideToMove is 'w' (opponent!)
    // +400 cp for White means -400 cp for Black
    expect(scoreToExpectedPoints({ type: 'cp', value: 400 }, 'w', 'b')).toBeCloseTo(
      centipawnsToExpectedPoints(-400),
      6
    );
    // -400 cp for White means +400 cp for Black
    expect(scoreToExpectedPoints({ type: 'cp', value: -400 }, 'w', 'b')).toBeCloseTo(
      centipawnsToExpectedPoints(400),
      6
    );
    // mate +2 for White (opponent) means Black is getting mated -> 0
    expect(scoreToExpectedPoints({ type: 'mate', value: 2 }, 'w', 'b')).toBe(0);
    // mate -2 for White (opponent) means Black is delivering mate -> 1
    expect(scoreToExpectedPoints({ type: 'mate', value: -2 }, 'w', 'b')).toBe(1);
  });

  it('parses UCI info lines including multipv, mate, cp, and bounds', () => {
    const line =
      'info depth 16 seldepth 22 multipv 2 score cp -72 nodes 12345 nps 500000 pv f1c4 g7g6';
    expect(parseUciInfoLine(line)).toEqual({
      depth: 16,
      multiPv: 2,
      score: { type: 'cp', value: -72 },
      bound: null,
      pv: ['f1c4', 'g7g6'],
    });

    const mateLine = 'info depth 12 multipv 1 score mate 3 nodes 900 pv d1h5 g7g6 h5e5';
    expect(parseUciInfoLine(mateLine)).toEqual({
      depth: 12,
      multiPv: 1,
      score: { type: 'mate', value: 3 },
      bound: null,
      pv: ['d1h5', 'g7g6', 'h5e5'],
    });
  });

  it('enforces strict 0.02 expected-points loss for all ratings including under 1200', () => {
    // epLost = 0.03: rejected for both 1500 and 1000 rated players
    expect(
      evaluateBrilliantRules({
        epBest: 0.7,
        epPlayed: 0.67,
        epBestAlternative: 0.7,
        userRating: 1500,
      }).isBrilliant
    ).toBe(false);

    expect(
      evaluateBrilliantRules({
        epBest: 0.7,
        epPlayed: 0.67,
        epBestAlternative: 0.7,
        userRating: 1000,
      }).isBrilliant
    ).toBe(false);

    // epLost = 0.015 <= 0.02 passes
    expect(
      evaluateBrilliantRules({
        epBest: 0.7,
        epPlayed: 0.685,
        epBestAlternative: 0.7,
        userRating: 1000,
      }).isBrilliant
    ).toBe(true);

    // Fails (b): epPlayed < 0.45
    expect(
      evaluateBrilliantRules({
        epBest: 0.44,
        epPlayed: 0.44,
        epBestAlternative: 0.4,
        userRating: 1500,
      }).isBrilliant
    ).toBe(false);

    // Fails (c): epBestAlternative >= 0.92 (already completely winning without it)
    expect(
      evaluateBrilliantRules({
        epBest: 0.94,
        epPlayed: 0.94,
        epBestAlternative: 0.92,
        userRating: 1500,
      }).isBrilliant
    ).toBe(false);
  });
});

describe('Step 2 engine check with real Stockfish 19 WASM', () => {
  it('rejects 1.e4 e5 2.Qh5 Nc6 3.Qxf7+ (candidate in Step 1, blunder in Step 2)', async () => {
    const pgn = '1. e4 e5 2. Qh5 Nc6 3. Qxf7+ *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'w');
    expect(candidates).toHaveLength(1);

    const engine = createNodeStockfishAdapter();
    try {
      const outcome = await evaluateCandidateWithEngine(candidates[0], 1500, engine);
      expect(outcome.isBrilliant).toBe(false);
      expect(outcome.epPlayed).toBeLessThan(0.2);
    } finally {
      engine.terminate();
    }
  });

  it('rejects Qd3-b5 and Qd3xb5 (wins Nd2 back within 2 moves via Rxc6 Nxc6 Qxb6)', async () => {
    const approxFen = '8/3knp2/1brp1p1p/5Pq1/8/1P1Q4/3N1PPP/2R2RK1 w - - 0 1';
    const pawnOnB5Fen = '8/3knp2/1brp1p1p/1p3Pq1/8/1P1Q4/3N1PPP/2R2RK1 w - - 0 1';

    const candNoCap = analyzePositionSacrifice({
      fenBefore: approxFen,
      san: 'Qb5',
      ply: 55,
      moveNumber: 28,
      userColor: 'w',
    });
    const candWithCap = analyzePositionSacrifice({
      fenBefore: pawnOnB5Fen,
      san: 'Qxb5',
      ply: 55,
      moveNumber: 28,
      userColor: 'w',
    });

    expect(candNoCap).not.toBeNull();
    expect(candWithCap).not.toBeNull();

    const engine = createNodeStockfishAdapter();
    try {
      const outNoCap = await evaluateCandidateWithEngine(candNoCap!, 1000, engine);
      expect(outNoCap.isBrilliant).toBe(false);

      const outWithCapUnder1200 = await evaluateCandidateWithEngine(candWithCap!, 1000, engine);
      expect(outWithCapUnder1200.isBrilliant).toBe(false);

      const outWithCap1500 = await evaluateCandidateWithEngine(candWithCap!, 1500, engine);
      expect(outWithCap1500.isBrilliant).toBe(false);

      // Directly verify the real sacrifice check rejects Qb5 Qxd2, Rxc6 Nxc6, Qxb6
      const sacCheck = await checkRealSacrifice(candWithCap!, engine);
      expect(sacCheck.isRealSacrifice).toBe(false);
      expect(sacCheck.acceptedLineSan[0]).toBe('Qxd2');
      expect(sacCheck.acceptedLineSan).toContain('Qxb6');
    } finally {
      engine.terminate();
    }
  });

  it('confirms 5.Nxe5 in Legal trap (1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6 5.Nxe5) passes real sacrifice check', async () => {
    const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'w');
    expect(candidates).toHaveLength(1);

    const engine = createNodeStockfishAdapter();
    try {
      const outcome = await evaluateCandidateWithEngine(candidates[0], 1500, engine);
      expect(outcome.isBrilliant).toBe(true);
      expect(outcome.epPlayed).toBeGreaterThanOrEqual(0.45);
      expect(outcome.epLost).toBeLessThanOrEqual(0.02);
      expect(outcome.epBestAlternative).toBeLessThan(0.92);
      expect(outcome.acceptedLineForcedMate).toBe(true);
      expect(outcome.acceptedLineSan[0]).toBe('Bxd1');
      expect(outcome.bestMoveSan).toBe('Nxe5');
    } finally {
      engine.terminate();
    }
  });

  it('confirms mirrored Legal trap played by Black (userColor = b) using real Stockfish', async () => {
    const pgn = '1. e3 e5 2. e4 Nf6 3. d3 Bc5 4. Bg5 Nc6 5. g3 Nxe4 *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'b');
    expect(candidates).toHaveLength(1);

    const engine = createNodeStockfishAdapter();
    try {
      const outcome = await evaluateCandidateWithEngine(candidates[0], 1500, engine);
      expect(outcome.isBrilliant).toBe(true);
      expect(outcome.epPlayed).toBeGreaterThanOrEqual(0.45);
      expect(outcome.epLost).toBeLessThanOrEqual(0.02);
      expect(outcome.acceptedLineForcedMate).toBe(true);
    } finally {
      engine.terminate();
    }
  });

  it('confirms Greek Gift 10.Bxh7+ (true non-mate attacking sacrifice) passes real sacrifice check', async () => {
    const fenBefore = 'r1b2rk1/pp1nqppp/2n1p3/2ppP3/3P1P2/2NB1N2/PPP3PP/R2QK2R w KQ - 2 10';
    const cand = analyzePositionSacrifice({
      fenBefore,
      san: 'Bxh7+',
      ply: 19,
      moveNumber: 10,
      userColor: 'w',
    });
    expect(cand).not.toBeNull();

    const engine = createNodeStockfishAdapter();
    try {
      const outcome = await evaluateCandidateWithEngine(cand!, 1600, engine);
      expect(outcome.isBrilliant).toBe(true);
      expect(outcome.acceptedLineSan[0]).toBe('Kxh7');
    } finally {
      engine.terminate();
    }
  });
});
