import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildGameCacheKey,
  loadActiveJob,
  putCachedGame,
  resetDbForTests,
} from '../../cache/brilliantCache';
import { AnalysisRunner } from '../analysisRunner';
import type { BrilliantMove, FetchedGame, PlayerProfile } from '../../types/chess';

function makeGame(id: number, pgn = '1. e4 e5 2. Nf3 Nc6 *'): FetchedGame {
  return {
    url: `https://www.chess.com/game/live/${id}`,
    pgn,
    endTime: 1700000000 + id * 100,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    userColor: 'w',
    userRating: 1800,
    opponentUsername: `opp${id}`,
    opponentRating: 1790,
    outcome: 'win',
    resultLabel: '1-0',
  };
}

const profile: PlayerProfile = {
  username: 'hikaru',
  url: 'https://www.chess.com/member/hikaru',
};

describe('AnalysisRunner caching, live updates, pause/resume/cancel', () => {
  beforeEach(async () => {
    await resetDbForTests();
  });

  it('skips cached games and only analyzes new ones', async () => {
    const g1 = makeGame(1);
    const g2 = makeGame(2);
    const cachedBrilliant: BrilliantMove = {
      id: `${g1.url}#5`,
      gameUrl: g1.url,
      endTime: g1.endTime,
      monthKey: '2023-11',
      timeClass: 'blitz',
      opponentUsername: 'opp1',
      opponentRating: 1790,
      userRating: 1800,
      userColor: 'w',
      outcome: 'win',
      resultLabel: '1-0',
      pgn: g1.pgn,
      ply: 5,
      moveNumber: 3,
      san: 'Nxe5',
      lan: 'f3e5',
      from: 'f3',
      to: 'e5',
      piece: 'n',
      sacrificedPiece: 'q',
      sacrificedSquare: 'd1',
      fenBefore: '',
      fenAfter: '',
      netSacrifice: 5,
      epBest: 0.75,
      epPlayed: 0.75,
      epBestAlternative: 0.55,
      epLost: 0,
      scoreCpAfter: 250,
      mateAfter: null,
      bestMoveSan: 'Nxe5',
      bestMoveLan: 'f3e5',
      evalBefore: { cp: 250, mate: null },
      evalAfter: { cp: 250, mate: null },
      acceptedLineSan: ['Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
      acceptedLineForcedMate: true,
    };

    await putCachedGame({
      cacheKey: buildGameCacheKey(g1.url, 'hikaru', 'test-v1'),
      gameUrl: g1.url,
      username: 'hikaru',
      algorithmVersion: 'test-v1',
      endTime: g1.endTime,
      timeClass: 'blitz',
      userColor: 'w',
      userRating: 1800,
      opponentUsername: 'opp1',
      opponentRating: 1790,
      outcome: 'win',
      resultLabel: '1-0',
      pgn: g1.pgn,
      candidateCount: 1,
      brilliants: [cachedBrilliant],
      analyzedAt: Date.now(),
    });

    const step1Calls: string[] = [];
    const liveBrilliants: BrilliantMove[] = [];

    const runner = new AnalysisRunner({
      algorithmVersion: 'test-v1',
      step1Analyze: async (pgn) => {
        step1Calls.push(pgn);
        return [];
      },
      step2Evaluate: async () => {
        throw new Error('Should not be called when 0 candidates');
      },
      disposeWorkers: () => {},
    });

    const summary = await runner.run({
      username: 'hikaru',
      profile,
      limit: 50,
      timeControl: 'all',
      games: [g1, g2],
      onBrilliantFound: (b) => liveBrilliants.push(b),
    });

    expect(step1Calls).toEqual([g2.pgn]);
    expect(liveBrilliants).toHaveLength(1);
    expect(liveBrilliants[0].id).toBe(cachedBrilliant.id);
    expect(summary.totalGames).toBe(2);
    expect(summary.brilliants).toHaveLength(1);
    expect(await loadActiveJob()).toBeNull();
  });

  it('supports Pause, Resume, and simulates tab-close recovery from IndexedDB', async () => {
    const games = [makeGame(1, '1. e4 e5 1-0'), makeGame(2, '1. d4 d5 1-0'), makeGame(3, '1. c4 c5 1-0')];

    const runner = new AnalysisRunner({
      algorithmVersion: 'test-v1',
      concurrency: 1,
      step1Analyze: async () => {
        await new Promise((r) => setTimeout(r, 15));
        return [];
      },
      step2Evaluate: async () => ({
        epBest: 0.5,
        epPlayed: 0.1,
        epBestAlternative: 0.5,
        epLost: 0.4,
        scoreCpAfter: -300,
        mateAfter: null,
        bestMoveLan: 'e2e4',
        bestMoveSan: 'e4',
        evalBefore: { cp: 0, mate: null },
        evalAfter: { cp: -300, mate: null },
        isBrilliant: false,
        rejectedAt: 'fast-pass',
        verifiedSacrificePiece: { square: 'd1', piece: 'q', maxMaterialLost: 9, netSacrifice: 8 },
        acceptedLineSan: [],
        acceptedLineForcedMate: false,
      }),
      disposeWorkers: () => {},
    });

    const firstRunPromise = runner.run({
      username: 'hikaru',
      profile,
      limit: 50,
      timeControl: 'all',
      games,
      onProgress: (snap) => {
        if (snap.completedGames === 1 && runner.getStatus() === 'running') {
          void runner.pause();
        }
      },
    });

    // Wait until paused after game 1 finishes and is cached
    await new Promise((r) => setTimeout(r, 80));
    expect(runner.getStatus()).toBe('paused');

    // Simulate tab close: active job is saved in IndexedDB with games [1,2,3], game 1 already cached
    const saved = await loadActiveJob();
    expect(saved).not.toBeNull();
    expect(saved?.status).toBe('paused');

    // Resume via a brand new runner (simulating reopening the tab!)
    const resumedStep1Pgns: string[] = [];
    const resumedRunner = new AnalysisRunner({
      algorithmVersion: 'test-v1',
      concurrency: 1,
      step1Analyze: async (pgn) => {
        resumedStep1Pgns.push(pgn);
        return [];
      },
      step2Evaluate: async () => ({
        epBest: 0.5,
        epPlayed: 0.1,
        epBestAlternative: 0.5,
        epLost: 0.4,
        scoreCpAfter: -300,
        mateAfter: null,
        bestMoveLan: 'e2e4',
        bestMoveSan: 'e4',
        evalBefore: { cp: 0, mate: null },
        evalAfter: { cp: -300, mate: null },
        isBrilliant: false,
        rejectedAt: 'fast-pass',
        verifiedSacrificePiece: { square: 'd1', piece: 'q', maxMaterialLost: 9, netSacrifice: 8 },
        acceptedLineSan: [],
        acceptedLineForcedMate: false,
      }),
      disposeWorkers: () => {},
    });

    const finalSummary = await resumedRunner.run({
      username: 'hikaru',
      profile,
      limit: 50,
      timeControl: 'all',
      games: saved!.games,
    });

    expect(finalSummary.totalGames).toBe(3);
    expect(resumedStep1Pgns).toEqual([games[1].pgn, games[2].pgn]); // Only games 2 and 3 ran!
    expect(await loadActiveJob()).toBeNull();

    // Clean up first paused runner cleanly
    const cleanup = firstRunPromise.catch(() => {});
    await runner.cancel();
    await cleanup;
  });

  it('supports Pause and Resume within the same runner', async () => {
    const games = [makeGame(1, '1. e4 e5 1-0'), makeGame(2, '1. d4 d5 1-0')];
    const step1Calls: string[] = [];

    const runner = new AnalysisRunner({
      algorithmVersion: 'test-v1',
      concurrency: 1,
      step1Analyze: async (pgn) => {
        step1Calls.push(pgn);
        await new Promise((r) => setTimeout(r, 15));
        return [];
      },
      step2Evaluate: async () => ({
        epBest: 0.5,
        epPlayed: 0.1,
        epBestAlternative: 0.5,
        epLost: 0.4,
        scoreCpAfter: -300,
        mateAfter: null,
        bestMoveLan: 'e2e4',
        bestMoveSan: 'e4',
        evalBefore: { cp: 0, mate: null },
        evalAfter: { cp: -300, mate: null },
        isBrilliant: false,
        rejectedAt: 'fast-pass',
        verifiedSacrificePiece: { square: 'd1', piece: 'q', maxMaterialLost: 9, netSacrifice: 8 },
        acceptedLineSan: [],
        acceptedLineForcedMate: false,
      }),
      disposeWorkers: () => {},
    });

    const promise = runner.run({
      username: 'hikaru',
      profile,
      limit: 50,
      timeControl: 'all',
      games,
      onProgress: (snap) => {
        if (snap.completedGames === 1 && runner.getStatus() === 'running') {
          void runner.pause();
        }
      },
    });

    await new Promise((r) => setTimeout(r, 60));
    expect(runner.getStatus()).toBe('paused');
    expect(step1Calls).toHaveLength(1);

    await runner.resume();
    const summary = await promise;
    expect(summary.totalGames).toBe(2);
    expect(step1Calls).toEqual([games[0].pgn, games[1].pgn]);
  });
});
