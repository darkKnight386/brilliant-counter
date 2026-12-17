import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildGameCacheKey,
  clearActiveJob,
  getCachedGame,
  getCachedGamesBatch,
  loadActiveJob,
  putCachedGame,
  resetDbForTests,
  saveActiveJob,
  type SavedJobSession,
} from '../brilliantCache';
import type { AnalyzedGameRecord } from '../../types/chess';

function makeRecord(overrides: Partial<AnalyzedGameRecord> = {}): AnalyzedGameRecord {
  const gameUrl = overrides.gameUrl ?? 'https://www.chess.com/game/live/101';
  const username = overrides.username ?? 'hikaru';
  const algorithmVersion = overrides.algorithmVersion ?? '1.0.0';
  return {
    cacheKey: buildGameCacheKey(gameUrl, username, algorithmVersion),
    gameUrl,
    username,
    algorithmVersion,
    endTime: 1700000000,
    timeClass: 'blitz',
    userColor: 'w',
    userRating: 3200,
    opponentUsername: 'Opponent',
    opponentRating: 3000,
    outcome: 'win',
    resultLabel: '1-0',
    pgn: '1. e4 e5 1-0',
    candidateCount: 0,
    brilliants: [],
    analyzedAt: Date.now(),
    ...overrides,
  };
}

describe('IndexedDB brilliantCache', () => {
  beforeEach(async () => {
    await resetDbForTests();
  });

  it('caches games by gameUrl + username + algorithmVersion', async () => {
    const rec = makeRecord();
    await putCachedGame(rec);

    const hit = await getCachedGame(rec.gameUrl, 'Hikaru', '1.0.0');
    expect(hit).not.toBeNull();
    expect(hit?.cacheKey).toBe(rec.cacheKey);

    // Same game URL but different player perspective must NOT collide
    const otherPlayer = await getCachedGame(rec.gameUrl, 'opponent', '1.0.0');
    expect(otherPlayer).toBeNull();

    // Bumped algorithm version must invalidate old entry
    const newerAlgo = await getCachedGame(rec.gameUrl, 'hikaru', '2.0.0');
    expect(newerAlgo).toBeNull();
  });

  it('retrieves batch of cached games accurately', async () => {
    const rec1 = makeRecord({ gameUrl: 'https://www.chess.com/game/live/1' });
    const rec2 = makeRecord({ gameUrl: 'https://www.chess.com/game/live/2' });
    await putCachedGame(rec1);
    await putCachedGame(rec2);

    const map = await getCachedGamesBatch(
      [
        'https://www.chess.com/game/live/1',
        'https://www.chess.com/game/live/2',
        'https://www.chess.com/game/live/3',
      ],
      'hikaru',
      '1.0.0'
    );

    expect(map.size).toBe(2);
    expect(map.has('https://www.chess.com/game/live/1')).toBe(true);
    expect(map.has('https://www.chess.com/game/live/3')).toBe(false);
  });

  it('persists and clears active scan session for tab-close recovery', async () => {
    const session: SavedJobSession = {
      jobId: 'active-scan',
      username: 'hikaru',
      profile: { username: 'hikaru', url: 'https://www.chess.com/member/hikaru' },
      limit: 50,
      timeControl: 'all',
      games: [],
      status: 'running',
      startedAt: 1000,
      elapsedMsBeforePause: 500,
      updatedAt: 1500,
    };

    await saveActiveJob(session);
    const loaded = await loadActiveJob();
    expect(loaded).toMatchObject({ username: 'hikaru', status: 'running', limit: 50 });

    await clearActiveJob();
    expect(await loadActiveJob()).toBeNull();
  });
});
