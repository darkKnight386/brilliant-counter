import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAccuracyCacheKey,
  getCachedGameAccuracy,
  loadPlayerStats,
  putCachedGameAccuracy,
  resetDbForTests,
  savePlayerStats,
} from '../../cache/brilliantCache';
import {
  buildPlayerAccuracySummary,
  evaluateGamePhaseAccuracyWithEngine,
  PhaseAccuracyRunner,
  type PhaseAccuracyProgress,
} from '../phaseAccuracyRunner';
import type { EngineAnalysisResult, UciEngineAdapter } from '../uciEngine';
import type {
  AnalyzedGameRecord,
  GamePhaseAccuracy,
  PhaseAccuracyStats,
  PlayerAccuracySummary,
  PlayerStats,
} from '../../types/chess';

function makePhaseStats(overrides: Partial<PhaseAccuracyStats> = {}): PhaseAccuracyStats {
  return {
    moves: 0,
    accuracy: null,
    avgEpLoss: 0,
    avgCpLoss: 0,
    best: 0,
    inaccuracies: 0,
    mistakes: 0,
    blunders: 0,
    ...overrides,
  };
}

function makeAnalyzedGame(overrides: Partial<AnalyzedGameRecord> = {}): AnalyzedGameRecord {
  const gameUrl = overrides.gameUrl ?? 'https://www.chess.com/game/live/1001';
  const username = overrides.username ?? 'hikaru';
  return {
    cacheKey: `1.0.0::${username}::${gameUrl}`,
    gameUrl,
    username,
    algorithmVersion: '1.0.0',
    endTime: 1700000000,
    timeClass: 'blitz',
    userColor: 'w',
    userRating: 3000,
    opponentUsername: 'Opponent',
    opponentRating: 2950,
    outcome: 'win',
    resultLabel: '1-0',
    pgn: '1. e4 e5 2. Nf3 Nc6 1-0',
    candidateCount: 0,
    brilliants: [],
    analyzedAt: 1700000100,
    moveCount: 2,
    ...overrides,
  };
}

function makeGameAccuracy(overrides: Partial<GamePhaseAccuracy> = {}): GamePhaseAccuracy {
  const gameUrl = overrides.gameUrl ?? 'https://www.chess.com/game/live/1001';
  const username = (overrides.username ?? 'hikaru').toLowerCase();
  const depth = overrides.depth ?? 10;
  const accuracyVersion = overrides.accuracyVersion ?? '1.0.0';
  return {
    cacheKey: buildAccuracyCacheKey(gameUrl, username, depth, accuracyVersion),
    gameUrl,
    username,
    accuracyVersion,
    depth,
    endTime: 1700000000,
    timeClass: 'blitz',
    userColor: 'w',
    opponentUsername: 'Opponent',
    opponentRating: 2950,
    userRating: 3000,
    outcome: 'win',
    resultLabel: '1-0',
    chessComAccuracy: null,
    overall: makePhaseStats({ moves: 10, accuracy: 80, avgEpLoss: 0.04, avgCpLoss: 25, best: 5 }),
    opening: makePhaseStats({ moves: 4, accuracy: 90, avgEpLoss: 0.02, avgCpLoss: 10, best: 3 }),
    middlegame: makePhaseStats({ moves: 6, accuracy: 73.33, avgEpLoss: 0.05, avgCpLoss: 35, best: 2 }),
    endgame: makePhaseStats(),
    moveQuality: { best: 5, excellent: 2, good: 2, inaccuracy: 1, mistake: 0, blunder: 0 },
    analyzedAt: 1700000200,
    ...overrides,
  };
}

describe('brilliantCache accuracy & playerStats stores', () => {
  beforeEach(async () => {
    await resetDbForTests();
  });

  it('stores and loads player stats case-insensitively', async () => {
    const stats: PlayerStats = {
      blitz: {
        current: 2850,
        currentDate: 1700000000,
        best: 2920,
        bestDate: 1690000000,
        wins: 100,
        losses: 40,
        draws: 10,
      },
      fetchedAt: 1700000500,
    };

    await savePlayerStats('  Hikaru  ', stats);
    const loaded = await loadPlayerStats('hikaru');
    expect(loaded).toEqual(stats);
    expect(await loadPlayerStats('nobody')).toBeNull();
  });

  it('isolates cached game accuracies by username, depth, and accuracyVersion', async () => {
    const rec = makeGameAccuracy({ username: 'hikaru', depth: 10, accuracyVersion: '1.0.0' });
    await putCachedGameAccuracy(rec);

    expect(await getCachedGameAccuracy(rec.gameUrl, 'Hikaru', 10, '1.0.0')).toEqual(rec);
    expect(await getCachedGameAccuracy(rec.gameUrl, 'opponent', 10, '1.0.0')).toBeNull();
    expect(await getCachedGameAccuracy(rec.gameUrl, 'hikaru', 12, '1.0.0')).toBeNull();
    expect(await getCachedGameAccuracy(rec.gameUrl, 'hikaru', 10, '2.0.0')).toBeNull();
  });
});

describe('buildPlayerAccuracySummary', () => {
  it('aggregates phase metrics weighted by move count and sorts games newest-first', () => {
    const older = makeGameAccuracy({
      gameUrl: 'https://www.chess.com/game/live/1',
      endTime: 1000,
      timeClass: 'blitz',
      overall: makePhaseStats({
        moves: 10,
        accuracy: 90,
        avgEpLoss: 0.02,
        avgCpLoss: 10,
        best: 6,
        inaccuracies: 1,
        mistakes: 0,
        blunders: 0,
      }),
      opening: makePhaseStats({ moves: 5, accuracy: 96, avgEpLoss: 0.01, avgCpLoss: 4, best: 4 }),
      middlegame: makePhaseStats({ moves: 5, accuracy: 84, avgEpLoss: 0.03, avgCpLoss: 16, best: 2, inaccuracies: 1 }),
      endgame: makePhaseStats({ moves: 0, accuracy: null, avgEpLoss: 0, avgCpLoss: 0 }),
      moveQuality: { best: 6, excellent: 2, good: 1, inaccuracy: 1, mistake: 0, blunder: 0 },
    });

    const newer = makeGameAccuracy({
      gameUrl: 'https://www.chess.com/game/live/2',
      endTime: 2000,
      timeClass: 'rapid',
      overall: makePhaseStats({
        moves: 30,
        accuracy: 70,
        avgEpLoss: 0.06,
        avgCpLoss: 50,
        best: 10,
        inaccuracies: 3,
        mistakes: 2,
        blunders: 1,
      }),
      opening: makePhaseStats({ moves: 10, accuracy: 81, avgEpLoss: 0.04, avgCpLoss: 22, best: 5 }),
      middlegame: makePhaseStats({ moves: 15, accuracy: 64, avgEpLoss: 0.07, avgCpLoss: 60, best: 3, inaccuracies: 2, mistakes: 2, blunders: 1 }),
      endgame: makePhaseStats({ moves: 5, accuracy: 66, avgEpLoss: 0.07, avgCpLoss: 76, best: 2, inaccuracies: 1 }),
      moveQuality: { best: 10, excellent: 8, good: 6, inaccuracy: 3, mistake: 2, blunder: 1 },
    });

    const thirdBlitz = makeGameAccuracy({
      gameUrl: 'https://www.chess.com/game/live/3',
      endTime: 1500,
      timeClass: 'blitz',
      overall: makePhaseStats({
        moves: 30,
        accuracy: 50,
        avgEpLoss: 0.1,
        avgCpLoss: 90,
        best: 4,
        inaccuracies: 4,
        mistakes: 3,
        blunders: 2,
      }),
      opening: makePhaseStats(),
      middlegame: makePhaseStats({ moves: 30, accuracy: 50, avgEpLoss: 0.1, avgCpLoss: 90, best: 4, inaccuracies: 4, mistakes: 3, blunders: 2 }),
      endgame: makePhaseStats(),
      moveQuality: { best: 4, excellent: 5, good: 12, inaccuracy: 4, mistake: 3, blunder: 2 },
    });

    const summary = buildPlayerAccuracySummary('hikaru', 10, [older, newer, thirdBlitz], 1, 450);

    expect(summary.username).toBe('hikaru');
    expect(summary.depth).toBe(10);
    expect(summary.gamesAnalyzed).toBe(3);
    expect(summary.cachedGames).toBe(1);
    expect(summary.elapsedMs).toBe(450);

    // Overall weighted across 10 + 30 + 30 = 70 moves
    expect(summary.overall.moves).toBe(70);
    expect(summary.overall.accuracy).toBeCloseTo((90 * 10 + 70 * 30 + 50 * 30) / 70, 5);
    expect(summary.overall.avgEpLoss).toBeCloseTo((0.02 * 10 + 0.06 * 30 + 0.1 * 30) / 70, 5);
    expect(summary.overall.avgCpLoss).toBeCloseTo((10 * 10 + 50 * 30 + 90 * 30) / 70, 5);
    expect(summary.overall.best).toBe(20);
    expect(summary.overall.inaccuracies).toBe(8);
    expect(summary.overall.mistakes).toBe(5);
    expect(summary.overall.blunders).toBe(3);

    // Opening weighted across 5 + 10 = 15 moves
    expect(summary.opening.moves).toBe(15);
    expect(summary.opening.accuracy).toBeCloseTo((96 * 5 + 81 * 10) / 15, 5);

    // Endgame only has 5 moves from newer game
    expect(summary.endgame.moves).toBe(5);
    expect(summary.endgame.accuracy).toBeCloseTo(66, 5);

    // Move quality summed
    expect(summary.moveQuality).toEqual({
      best: 20,
      excellent: 15,
      good: 19,
      inaccuracy: 8,
      mistake: 5,
      blunder: 3,
    });

    // byTimeControl excludes bullet/daily with 0 games
    expect(summary.byTimeControl).toHaveLength(2);
    expect(summary.byTimeControl[0]).toMatchObject({
      timeClass: 'blitz',
      games: 2,
    });
    expect(summary.byTimeControl[0].accuracy).toBeCloseTo((90 * 10 + 50 * 30) / 40, 5);
    expect(summary.byTimeControl[0].avgCpLoss).toBeCloseTo((10 * 10 + 90 * 30) / 40, 5);
    expect(summary.byTimeControl[1]).toEqual({
      timeClass: 'rapid',
      games: 1,
      accuracy: 70,
      avgCpLoss: 50,
    });

    // Newest first
    expect(summary.games.map((g) => g.gameUrl)).toEqual([
      'https://www.chess.com/game/live/2',
      'https://www.chess.com/game/live/3',
      'https://www.chess.com/game/live/1',
    ]);
  });

  it('handles empty records cleanly', () => {
    const summary = buildPlayerAccuracySummary('hikaru', 10, [], 0, 12);
    expect(summary.gamesAnalyzed).toBe(0);
    expect(summary.overall.moves).toBe(0);
    expect(summary.overall.accuracy).toBeNull();
    expect(summary.overall.avgCpLoss).toBe(0);
    expect(summary.byTimeControl).toEqual([]);
    expect(summary.games).toEqual([]);
  });
});

describe('evaluateGamePhaseAccuracyWithEngine', () => {
  it('uses fast-path when user plays engine best move and analyzes move.after otherwise', async () => {
    const game = makeAnalyzedGame({
      userColor: 'w',
      pgn: '1. e4 e5 2. Nf3 Nc6 1-0',
    });

    const analyzedFens: string[] = [];
    const newGameSpy = vi.fn(async () => undefined);

    const mockEngine: UciEngineAdapter = {
      newGame: newGameSpy,
      async analyzePosition(fen): Promise<EngineAnalysisResult> {
        analyzedFens.push(fen);
        if (fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w')) {
          // Move 1: engine recommends e2e4 (matches user's e4 -> fast-path!)
          return {
            bestMove: 'e2e4',
            lines: [{ depth: 10, multiPv: 1, score: { type: 'cp', value: 30 }, bound: null, pv: ['e2e4'] }],
          };
        }
        if (fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w')) {
          // Move 2: engine recommends d2d4 (+40cp), user played Nf3 -> triggers move.after search
          return {
            bestMove: 'd2d4',
            lines: [{ depth: 10, multiPv: 1, score: { type: 'cp', value: 40 }, bound: null, pv: ['d2d4'] }],
          };
        }
        if (fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b')) {
          // Side to move is Black: +20cp for Black means -20cp for White
          return {
            bestMove: 'b8c6',
            lines: [{ depth: 10, multiPv: 1, score: { type: 'cp', value: 20 }, bound: null, pv: ['b8c6'] }],
          };
        }
        throw new Error(`Unexpected FEN analyzed: ${fen}`);
      },
      terminate: vi.fn(),
    };

    const doneSpy = vi.fn();
    const result = await evaluateGamePhaseAccuracyWithEngine(game, 10, mockEngine, '1.0.0', undefined, doneSpy);

    expect(newGameSpy).toHaveBeenCalledTimes(1);
    expect(doneSpy).toHaveBeenCalledTimes(2);
    // Only 3 calls: startpos (fast-path skipped after-e4), before-Nf3, after-Nf3
    expect(analyzedFens).toHaveLength(3);
    expect(result.overall.moves).toBe(2);
    expect(result.opening.moves).toBe(2);
    expect(result.middlegame.moves).toBe(0);
    expect(result.endgame.moves).toBe(0);
    expect(result.overall.best).toBe(1);
    expect(result.moveQuality.best).toBe(1);
    // Average cp loss: (0 + (40 - (-20))) / 2 = 30
    expect(result.overall.avgCpLoss).toBeCloseTo(30, 5);
  });

  it('handles checkmate on move.after without calling analyzePosition on the mated board', async () => {
    // Scholar's mate: 4. Qxf7#
    const game = makeAnalyzedGame({
      userColor: 'w',
      pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
    });

    const analyzedFens: string[] = [];
    const mockEngine: UciEngineAdapter = {
      async analyzePosition(fen): Promise<EngineAnalysisResult> {
        analyzedFens.push(fen);
        // Always suggest a different move so Qxf7# hits the checkmate branch instead of fast-path
        return {
          bestMove: 'a2a3',
          lines: [{ depth: 10, multiPv: 1, score: { type: 'mate', value: 1 }, bound: null, pv: ['a2a3'] }],
        };
      },
      terminate: vi.fn(),
    };

    const result = await evaluateGamePhaseAccuracyWithEngine(game, 10, mockEngine, '1.0.0');

    // Verify none of the analyzed FENs is the checkmate position (after Qxf7#)
    expect(analyzedFens.some((f) => f.includes('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR'))).toBe(false);
    expect(result.overall.moves).toBe(4);
    expect(result.overall.accuracy).not.toBeNull();
  });

  it('buckets moves across opening, middlegame, and endgame', async () => {
    // Game where queens and most pieces are traded off early, reaching endgame
    const pgn = [
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. d4 exd4 6. Qxd4 Qxd4 7. Nxd4',
      'Bd7 8. Nc3 O-O-O 9. Be3 Nf6 10. f3 Bb4 11. Nde2 Rhe8 12. O-O-O Be6',
      '13. Rxd8+ Rxd8 14. Rd1 Rxd1+ 15. Kxd1 Kd7 16. a3 Bd6 17. g3 h6 18. Kd2',
      '1/2-1/2',
    ].join(' ');

    const game = makeAnalyzedGame({
      userColor: 'w',
      outcome: 'draw',
      resultLabel: '1/2-1/2',
      pgn,
    });

    const mockEngine: UciEngineAdapter = {
      async analyzePosition(_fen): Promise<EngineAnalysisResult> {
        return {
          bestMove: 'e2e4',
          lines: [{ depth: 10, multiPv: 1, score: { type: 'cp', value: 0 }, bound: null, pv: ['e2e4'] }],
        };
      },
      terminate: vi.fn(),
    };

    const result = await evaluateGamePhaseAccuracyWithEngine(game, 10, mockEngine, '1.0.0');

    expect(result.opening.moves).toBeGreaterThan(0);
    expect(result.endgame.moves).toBeGreaterThan(0);
    expect(result.opening.moves + result.middlegame.moves + result.endgame.moves).toBe(
      result.overall.moves
    );
    expect(result.overall.moves).toBe(18);
  });

  it('retries once and skips gracefully if engine returns no score line', async () => {
    const game = makeAnalyzedGame({
      userColor: 'w',
      pgn: '1. e4 e5 1-0',
    });

    const analyzeSpy = vi.fn(async (): Promise<EngineAnalysisResult> => ({ bestMove: null, lines: [] }));
    const newGameSpy = vi.fn(async () => undefined);
    const doneSpy = vi.fn();

    const mockEngine: UciEngineAdapter = {
      newGame: newGameSpy,
      analyzePosition: analyzeSpy,
      terminate: vi.fn(),
    };

    const result = await evaluateGamePhaseAccuracyWithEngine(game, 10, mockEngine, '1.0.0', undefined, doneSpy);

    expect(analyzeSpy).toHaveBeenCalledTimes(2); // initial + 1 retry
    expect(newGameSpy).toHaveBeenCalledTimes(2); // game start + retry reset
    expect(doneSpy).toHaveBeenCalledTimes(1);
    expect(result.overall.moves).toBe(0);
    expect(result.overall.accuracy).toBeNull();
  });
});

describe('PhaseAccuracyRunner', () => {
  beforeEach(async () => {
    await resetDbForTests();
  });

  it('skips cached games, persists new results, and streams partial summaries', async () => {
    const cachedGame = makeAnalyzedGame({
      gameUrl: 'https://www.chess.com/game/live/cached',
      endTime: 1000,
      opponentUsername: 'CachedOpp',
      moveCount: 10,
    });
    const pendingGame1 = makeAnalyzedGame({
      gameUrl: 'https://www.chess.com/game/live/new1',
      endTime: 2000,
      opponentUsername: 'PendingOpp1',
      moveCount: 20,
    });
    const pendingGame2 = makeAnalyzedGame({
      gameUrl: 'https://www.chess.com/game/live/new2',
      endTime: 3000,
      opponentUsername: 'PendingOpp2',
      moveCount: 15,
    });

    const cachedAcc = makeGameAccuracy({
      gameUrl: cachedGame.gameUrl,
      username: 'hikaru',
      depth: 10,
      endTime: 1000,
    });
    await putCachedGameAccuracy(cachedAcc);

    const evaluatedUrls: string[] = [];
    const runner = new PhaseAccuracyRunner({
      depth: 10,
      concurrency: 1,
      evaluateGame: async (game, depth, _signal, onMoveDone) => {
        evaluatedUrls.push(game.gameUrl);
        onMoveDone?.();
        onMoveDone?.();
        return makeGameAccuracy({
          gameUrl: game.gameUrl,
          username: game.username,
          depth,
          endTime: game.endTime,
          opponentUsername: game.opponentUsername,
        });
      },
    });

    const partials: PlayerAccuracySummary[] = [];
    const progressSnapshots: PhaseAccuracyProgress[] = [];

    const summary = await runner.run({
      username: 'Hikaru',
      games: [cachedGame, pendingGame1, pendingGame2],
      onProgress: (p) => progressSnapshots.push(p),
      onPartialSummary: (s) => partials.push(s),
    });

    // Cached game must NOT be re-evaluated
    expect(evaluatedUrls).toEqual([pendingGame1.gameUrl, pendingGame2.gameUrl]);
    expect(summary.cachedGames).toBe(1);
    expect(summary.gamesAnalyzed).toBe(3);

    // Newly evaluated games persisted in IndexedDB
    expect(await getCachedGameAccuracy(pendingGame1.gameUrl, 'hikaru', 10)).not.toBeNull();
    expect(await getCachedGameAccuracy(pendingGame2.gameUrl, 'hikaru', 10)).not.toBeNull();

    // Partial summaries streamed incrementally: 1 (cached) -> 2 -> 3
    expect(partials.map((p) => p.gamesAnalyzed)).toEqual([1, 2, 3]);

    // Progress reached completed with 4 moves done across 2 pending games
    const lastProgress = progressSnapshots[progressSnapshots.length - 1];
    expect(lastProgress).toMatchObject({
      status: 'completed',
      completedGames: 3,
      totalGames: 3,
      cachedHits: 1,
      completedMoves: 4,
      totalMoves: 35,
      etaMs: 0,
    });
  });

  it('aborts cleanly on cancel and emits cancelled status', async () => {
    const game = makeAnalyzedGame({
      gameUrl: 'https://www.chess.com/game/live/slow',
      opponentUsername: 'SlowOpp',
    });

    const progressSnapshots: PhaseAccuracyProgress[] = [];
    let runner!: PhaseAccuracyRunner;

    runner = new PhaseAccuracyRunner({
      depth: 10,
      concurrency: 1,
      evaluateGame: (_g, _d, signal) =>
        new Promise<GamePhaseAccuracy>((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true }
          );
          setTimeout(() => runner.cancel(), 5);
        }),
    });

    await expect(
      runner.run({
        username: 'hikaru',
        games: [game],
        onProgress: (p) => progressSnapshots.push(p),
      })
    ).rejects.toMatchObject({ name: 'AbortError' });

    const lastProgress = progressSnapshots[progressSnapshots.length - 1];
    expect(lastProgress.status).toBe('cancelled');
    expect(await getCachedGameAccuracy(game.gameUrl, 'hikaru', 10)).toBeNull();
  });
});
