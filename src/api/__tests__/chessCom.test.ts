import { describe, it, expect, vi } from 'vitest';
import {
  ChessComApiError,
  fetchPlayerGames,
  fetchPlayerProfile,
  normalizeUsername,
  pgnHasMoves,
  type ChessComGameRaw,
} from '../chessCom';

function makeRawGame(overrides: Partial<ChessComGameRaw> = {}): ChessComGameRaw {
  return {
    url: 'https://www.chess.com/game/live/1001',
    pgn: '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0',
    time_control: '180',
    end_time: 1700000100,
    rated: true,
    time_class: 'blitz',
    rules: 'chess',
    white: { username: 'Hikaru', rating: 3250, result: 'win' },
    black: { username: 'Opponent', rating: 3100, result: 'resigned' },
    ...overrides,
  };
}

describe('normalizeUsername', () => {
  it('trims whitespace and lowercases username', () => {
    expect(normalizeUsername('  HiKaRu \n')).toBe('hikaru');
  });

  it('throws INVALID_INPUT for empty or whitespace-only usernames', () => {
    expect(() => normalizeUsername('   ')).toThrowError(ChessComApiError);
    try {
      normalizeUsername('');
    } catch (err) {
      expect((err as ChessComApiError).code).toBe('INVALID_INPUT');
    }
  });
});

describe('pgnHasMoves', () => {
  it('returns true for PGN containing moves', () => {
    expect(pgnHasMoves('[Event "Live"]\n\n1. e4 e5 1-0')).toBe(true);
  });

  it('returns false for empty, header-only, or result-only PGN', () => {
    expect(pgnHasMoves('')).toBe(false);
    expect(pgnHasMoves('[Event "Live"]\n[Result "*"]\n\n*')).toBe(false);
    expect(pgnHasMoves('[Event "Live"]\n[Result "1-0"]\n\n1-0')).toBe(false);
  });
});

describe('fetchPlayerProfile', () => {
  it('fetches normalized user profile', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          username: 'hikaru',
          url: 'https://www.chess.com/member/hikaru',
          avatar: 'https://images.chesscomfiles.com/hikaru.jpg',
          title: 'GM',
        }),
        { status: 200 }
      )
    );

    const profile = await fetchPlayerProfile('  Hikaru ', { fetchFn: mockFetch });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.chess.com/pub/player/hikaru',
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(profile.username).toBe('hikaru');
    expect(profile.avatar).toBe('https://images.chesscomfiles.com/hikaru.jpg');
  });

  it('throws USER_NOT_FOUND on 404', async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response('', { status: 404 }));
    await expect(fetchPlayerProfile('doesnotexist99999', { fetchFn: mockFetch })).rejects.toMatchObject({
      code: 'USER_NOT_FOUND',
    });
  });

  it('throws NETWORK_ERROR when fetch rejects', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchPlayerProfile('hikaru', { fetchFn: mockFetch })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });
});

describe('fetchPlayerGames', () => {
  it('fetches archives sequentially newest-first, never in parallel, and stops at limit', async () => {
    let activeMonthFetches = 0;
    let maxParallelFetches = 0;
    const requestedUrls: string[] = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({
            archives: [
              'https://api.chess.com/pub/player/hikaru/games/2024/01',
              'https://api.chess.com/pub/player/hikaru/games/2024/02',
              'https://api.chess.com/pub/player/hikaru/games/2024/03',
            ],
          }),
          { status: 200 }
        );
      }

      activeMonthFetches++;
      maxParallelFetches = Math.max(maxParallelFetches, activeMonthFetches);
      await new Promise((r) => setTimeout(r, 5));
      activeMonthFetches--;

      if (url.endsWith('/2024/03')) {
        return new Response(
          JSON.stringify({
            games: [
              makeRawGame({ url: 'g-mar-1', end_time: 300 }),
              makeRawGame({ url: 'g-mar-2', end_time: 310 }),
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/2024/02')) {
        return new Response(
          JSON.stringify({
            games: [
              makeRawGame({ url: 'g-feb-1', end_time: 200 }),
              makeRawGame({ url: 'g-feb-2', end_time: 210 }),
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ games: [makeRawGame({ url: 'g-jan-1', end_time: 100 })] }), {
        status: 200,
      });
    });

    const result = await fetchPlayerGames('Hikaru', {
      limit: 3,
      timeControl: 'all',
      fetchFn: mockFetch,
    });

    expect(maxParallelFetches).toBe(1);
    expect(requestedUrls).toEqual([
      'https://api.chess.com/pub/player/hikaru/games/archives',
      'https://api.chess.com/pub/player/hikaru/games/2024/03',
      'https://api.chess.com/pub/player/hikaru/games/2024/02',
    ]);
    expect(result.games.map((g) => g.url)).toEqual(['g-mar-2', 'g-mar-1', 'g-feb-2']);
  });

  it('retries on 429 with backoff and succeeds', async () => {
    let attempts = 0;
    const sleepCalls: number[] = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({ archives: ['https://api.chess.com/pub/player/hikaru/games/2024/03'] }),
          { status: 200 }
        );
      }
      attempts++;
      if (attempts < 3) {
        return new Response('Too many requests', { status: 429 });
      }
      return new Response(JSON.stringify({ games: [makeRawGame()] }), { status: 200 });
    });

    const result = await fetchPlayerGames('hikaru', {
      limit: 50,
      timeControl: 'all',
      fetchFn: mockFetch,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
      baseRetryDelayMs: 100,
    });

    expect(attempts).toBe(3);
    expect(sleepCalls).toEqual([100, 200]);
    expect(result.games).toHaveLength(1);
  });

  it('throws RATE_LIMITED when 429 persists beyond max retries', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({ archives: ['https://api.chess.com/pub/player/hikaru/games/2024/03'] }),
          { status: 200 }
        );
      }
      return new Response('Too many requests', { status: 429 });
    });

    await expect(
      fetchPlayerGames('hikaru', {
        limit: 50,
        timeControl: 'all',
        fetchFn: mockFetch,
        sleepFn: async () => {},
        baseRetryDelayMs: 10,
        maxRetries: 2,
      })
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('filters out non-chess rules, empty PGNs, determines user color/outcome, and reports NO_MATCHING_GAMES', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({ archives: ['https://api.chess.com/pub/player/hikaru/games/2024/03'] }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          games: [
            makeRawGame({ url: 'chess960', rules: 'chess960' }),
            makeRawGame({ url: 'no-pgn', pgn: '' }),
            makeRawGame({ url: 'no-moves', pgn: '[Event "Live"]\n\n*' }),
            makeRawGame({
              url: 'valid-black-blitz',
              time_class: 'blitz',
              white: { username: 'Carlsen', rating: 3200, result: 'agreed' },
              black: { username: 'Hikaru', rating: 3280, result: 'agreed' },
            }),
          ],
        }),
        { status: 200 }
      );
    });

    const blitzOnly = await fetchPlayerGames('hikaru', {
      limit: 50,
      timeControl: 'blitz',
      fetchFn: mockFetch,
    });
    expect(blitzOnly.games).toHaveLength(1);
    expect(blitzOnly.games[0]).toMatchObject({
      url: 'valid-black-blitz',
      userColor: 'b',
      userRating: 3280,
      opponentUsername: 'Carlsen',
      opponentRating: 3200,
      outcome: 'draw',
      resultLabel: '1/2-1/2',
    });

    await expect(
      fetchPlayerGames('hikaru', {
        limit: 50,
        timeControl: 'rapid',
        fetchFn: mockFetch,
      })
    ).rejects.toMatchObject({ code: 'NO_MATCHING_GAMES' });
  });

  it('throws NO_GAMES when player has no archives or zero standard chess games', async () => {
    const mockFetch = vi.fn(async () => new Response(JSON.stringify({ archives: [] }), { status: 200 }));
    await expect(
      fetchPlayerGames('newplayer', { limit: 50, timeControl: 'all', fetchFn: mockFetch })
    ).rejects.toMatchObject({ code: 'NO_GAMES' });
  });
});
