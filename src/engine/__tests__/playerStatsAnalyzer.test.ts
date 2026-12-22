import { describe, expect, it } from 'vitest';
import type {
  AnalyzedGameRecord,
  BrilliantMove,
  PlayerProfile,
} from '../../types/chess';
import {
  buildPlayerDetails,
  formatResultReasonLabel,
} from '../playerStatsAnalyzer';

const BASE_PROFILE: PlayerProfile = {
  username: 'alice',
  url: 'https://www.chess.com/member/alice',
};

function makeGame(overrides: Partial<AnalyzedGameRecord> = {}): AnalyzedGameRecord {
  return {
    cacheKey: 'k1',
    gameUrl: 'https://www.chess.com/game/live/1',
    username: 'alice',
    algorithmVersion: '3.1.0',
    endTime: 1704067200, // 2024-01-01T00:00:00Z (Mon, dayIndex=1)
    timeClass: 'blitz',
    userColor: 'w',
    userRating: 1500,
    opponentUsername: 'bob',
    opponentRating: 1490,
    outcome: 'win',
    resultLabel: 'Win',
    pgn: '',
    candidateCount: 0,
    brilliants: [],
    analyzedAt: 1704067210,
    ...overrides,
  };
}

function makeBrilliant(overrides: Partial<BrilliantMove> = {}): BrilliantMove {
  return {
    id: 'b1',
    gameUrl: 'https://www.chess.com/game/live/1',
    endTime: 1704067200,
    monthKey: '2024-01',
    timeClass: 'blitz',
    opponentUsername: 'bob',
    opponentRating: 1490,
    userRating: 1500,
    userColor: 'w',
    outcome: 'win',
    resultLabel: 'Win',
    pgn: '',
    ply: 15,
    moveNumber: 8,
    san: 'Bxh7+',
    lan: 'd3h7',
    from: 'd3',
    to: 'h7',
    piece: 'b',
    sacrificedPiece: 'b',
    sacrificedSquare: 'h7',
    fenBefore: '',
    fenAfter: '',
    netSacrifice: 3,
    epBest: 0.78,
    epPlayed: 0.77,
    epBestAlternative: 0.55,
    epLost: 0.01,
    scoreCpAfter: 250,
    mateAfter: null,
    bestMoveSan: 'Bxh7+',
    bestMoveLan: 'd3h7',
    evalBefore: { cp: 240, mate: null },
    evalAfter: { cp: 250, mate: null },
    acceptedLineSan: ['Kxh7', 'Ng5+'],
    acceptedLineForcedMate: false,
    ...overrides,
  };
}

describe('formatResultReasonLabel', () => {
  it('maps known Chess.com reason codes', () => {
    expect(formatResultReasonLabel('checkmated')).toBe('Checkmate');
    expect(formatResultReasonLabel('resigned')).toBe('Resignation');
    expect(formatResultReasonLabel('timeout')).toBe('Timeout');
    expect(formatResultReasonLabel('abandoned')).toBe('Abandoned');
    expect(formatResultReasonLabel('agreed')).toBe('Draw by Agreement');
    expect(formatResultReasonLabel('repetition')).toBe('Threefold Repetition');
    expect(formatResultReasonLabel('stalemate')).toBe('Stalemate');
    expect(formatResultReasonLabel('insufficient')).toBe('Insufficient Material');
    expect(formatResultReasonLabel('50move')).toBe('50-Move Rule');
    expect(formatResultReasonLabel('timevsinsufficient')).toBe('Timeout vs Insufficient');
  });

  it('title-cases unknown reasons and defaults empty input to Other', () => {
    expect(formatResultReasonLabel('three_check')).toBe('Three Check');
    expect(formatResultReasonLabel('other')).toBe('Other');
    expect(formatResultReasonLabel('')).toBe('Other');
    expect(formatResultReasonLabel(undefined)).toBe('Other');
  });
});

describe('buildPlayerDetails', () => {
  it('handles empty game history cleanly', () => {
    const snap = buildPlayerDetails({
      username: 'alice',
      profile: BASE_PROFILE,
      stats: null,
      games: [],
      brilliants: [],
    });

    expect(snap.overall).toEqual({ games: 0, wins: 0, losses: 0, draws: 0, winRate: 0 });
    expect(snap.byColor.white.games).toBe(0);
    expect(snap.byColor.black.games).toBe(0);
    expect(snap.byTimeControl).toEqual([]);
    expect(snap.avgGameMoves).toBeNull();
    expect(snap.gamesWithPhaseData).toBe(0);
    expect(snap.endgameReachRate).toBe(0);
    expect(snap.chessComAccuracy.overall).toBeNull();
    expect(snap.chessComAccuracy.trend).toEqual([]);
    expect(snap.ratingTrend).toEqual([]);
    expect(snap.dayOfWeek).toHaveLength(7);
    expect(snap.streaks).toEqual({
      currentStreakType: null,
      currentStreakCount: 0,
      longestWinStreak: 0,
      longestUnbeatenStreak: 0,
    });
    expect(snap.bestWin).toBeNull();
    expect(snap.brilliantInsights).toEqual({
      total: 0,
      winsInBrilliantGames: 0,
      lossesInBrilliantGames: 0,
      drawsInBrilliantGames: 0,
      forcedMates: 0,
      avgEpLost: null,
      byPiece: [],
    });
  });

  it('aggregates WLD, colors, time controls, accuracy, ratings, terminations, openings, phases, streaks, and bestWin', () => {
    const openingWinPgn = [
      '[ECO "C50"]',
      '[Opening "Italian Game: Giuoco Piano"]',
      '',
      '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#',
    ].join('\n');

    const endgamePgn = [
      '[ECO "C65"]',
      '[ECOUrl "https://www.chess.com/openings/Ruy-Lopez-Berlin-Defense-3...Nf6"]',
      '',
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6',
      '8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8',
      '14. Ng3 g6 15. Bg5 h6 16. Bd2 Bg7 17. Qc1 Kh7 18. d5 c6 19. dxc6 Bxc6',
      '20. Be3 Qc7 21. Qd2 Rad8 22. Rad1 d5 23. exd5 Nxd5 24. Nh4 Nxe3',
      '25. Qxe3 f5 26. Nhxf5 gxf5 27. Nxf5 e4 28. Nxg7 Kxg7 29. Bxe4 Bxe4',
      '30. Qd4+ Nf6 31. Qxd8 Rxd8 32. Rxd8 Qxd8 33. Rxe4 Nxe4',
    ].join('\n');

    const games: AnalyzedGameRecord[] = [
      // Game 1: Mon 2024-01-01, blitz win as white vs 1600
      makeGame({
        cacheKey: 'k1',
        gameUrl: 'https://www.chess.com/game/live/1',
        endTime: 1704067200, // Mon
        timeClass: 'blitz',
        userColor: 'w',
        userRating: 1500,
        opponentUsername: 'strongOpp',
        opponentRating: 1600,
        outcome: 'win',
        opponentResultReason: 'checkmated',
        userAccuracy: 90,
        pgn: openingWinPgn,
      }),
      // Game 2: Tue 2024-01-02, blitz draw as black vs 1550
      makeGame({
        cacheKey: 'k2',
        gameUrl: 'https://www.chess.com/game/live/2',
        endTime: 1704153600, // Tue
        timeClass: 'blitz',
        userColor: 'b',
        userRating: 1505,
        opponentUsername: 'drawOpp',
        opponentRating: 1550,
        outcome: 'draw',
        userResultReason: 'repetition',
        userAccuracy: 80,
        terminationPhase: 'middlegame',
        moveCount: 25,
        eco: 'C50',
        openingName: 'Italian Game: Two Knights Defense',
      }),
      // Game 3: Wed 2024-01-03, rapid loss as black vs 1700
      makeGame({
        cacheKey: 'k3',
        gameUrl: 'https://www.chess.com/game/live/3',
        endTime: 1704240000, // Wed
        timeClass: 'rapid',
        userColor: 'b',
        userRating: 1620,
        opponentUsername: 'gmOpp',
        opponentRating: 1700,
        outcome: 'loss',
        userResultReason: 'resigned',
        userAccuracy: 70,
        pgn: endgamePgn,
      }),
      // Game 4: Thu 2024-01-04, blitz win as white vs 1450 (no opponentResultReason -> 'other')
      makeGame({
        cacheKey: 'k4',
        gameUrl: 'https://www.chess.com/game/live/4',
        endTime: 1704326400, // Thu
        timeClass: 'blitz',
        userColor: 'w',
        userRating: 1520,
        opponentUsername: 'opp4',
        opponentRating: 1450,
        outcome: 'win',
        opponentResultReason: 'win',
        eco: 'B01',
        openingName: 'Scandinavian Defense: Main Line',
        terminationPhase: 'endgame',
        moveCount: 40,
      }),
      // Game 5: Fri 2024-01-05, blitz win as white vs 1520
      makeGame({
        cacheKey: 'k5',
        gameUrl: 'https://www.chess.com/game/live/5',
        endTime: 1704412800, // Fri
        timeClass: 'blitz',
        userColor: 'w',
        userRating: 1530,
        opponentUsername: 'opp5',
        opponentRating: 1520,
        outcome: 'win',
        opponentResultReason: 'timeout',
        userAccuracy: 86,
        terminationPhase: 'opening',
        moveCount: 10,
      }),
    ];

    const snap = buildPlayerDetails({
      username: 'alice',
      profile: BASE_PROFILE,
      stats: null,
      games,
      brilliants: [],
    });

    // Overall & Color
    expect(snap.overall).toEqual({
      games: 5,
      wins: 3,
      losses: 1,
      draws: 1,
      winRate: 60,
    });
    expect(snap.byColor.white).toEqual({
      games: 3,
      wins: 3,
      losses: 0,
      draws: 0,
      winRate: 100,
    });
    expect(snap.byColor.black).toEqual({
      games: 2,
      wins: 0,
      losses: 1,
      draws: 1,
      winRate: 0,
    });

    // Time controls (only non-empty)
    expect(snap.byTimeControl.map((t) => t.timeClass)).toEqual(['blitz', 'rapid']);
    const blitz = snap.byTimeControl.find((t) => t.timeClass === 'blitz')!;
    expect(blitz.games).toBe(4);
    expect(blitz.avgUserRating).toBeCloseTo((1500 + 1505 + 1520 + 1530) / 4);
    expect(blitz.accuracyGames).toBe(3);
    expect(blitz.avgAccuracy).toBeCloseTo((90 + 80 + 86) / 3);

    // Phases
    expect(snap.gamesWithPhaseData).toBe(5);
    expect(snap.avgGameMoves).toBeCloseTo((4 + 25 + 33 + 40 + 10) / 5);
    const endgame = snap.byPhase.find((p) => p.phase === 'endgame')!;
    expect(endgame.reachedGames).toBe(2);
    expect(endgame.reachedPct).toBeCloseTo(40);
    expect(endgame.games).toBe(2);
    expect(snap.endgameReachRate).toBeCloseTo(40);

    // Accuracy summary & chronological trends
    expect(snap.chessComAccuracy.gamesWithData).toBe(4);
    expect(snap.chessComAccuracy.overall).toBeCloseTo((90 + 80 + 70 + 86) / 4);
    expect(snap.chessComAccuracy.asWhite).toBeCloseTo((90 + 86) / 2);
    expect(snap.chessComAccuracy.asBlack).toBeCloseTo((80 + 70) / 2);
    expect(snap.chessComAccuracy.trend.map((p) => p.endTime)).toEqual([
      1704067200,
      1704153600,
      1704240000,
      1704412800,
    ]);
    expect(snap.ratingTrend).toHaveLength(5);

    // Terminations ('win' normalized to 'other')
    expect(snap.terminations.find((t) => t.reason === 'other')?.label).toBe('Other');
    expect(snap.terminations.find((t) => t.reason === 'checkmated')?.wins).toBe(1);
    expect(snap.terminations.find((t) => t.reason === 'resigned')?.losses).toBe(1);
    expect(snap.terminations.find((t) => t.reason === 'repetition')?.draws).toBe(1);

    // Openings grouped by ECO + base name before ':'
    const italian = snap.openings.find((o) => o.eco === 'C50');
    expect(italian).toBeDefined();
    expect(italian?.name).toBe('Italian Game');
    expect(italian?.games).toBe(2);
    expect(italian?.asWhite).toBe(1);
    expect(italian?.asBlack).toBe(1);
    expect(snap.openingsAsWhite.some((o) => o.name === 'Italian Game')).toBe(true);
    expect(snap.openingsAsBlack.some((o) => o.name === 'Ruy Lopez Berlin Defense')).toBe(true);

    // Day of week UTC
    expect(snap.dayOfWeek[1].games).toBe(1); // Mon
    expect(snap.dayOfWeek[2].games).toBe(1); // Tue
    expect(snap.dayOfWeek[3].games).toBe(1); // Wed
    expect(snap.dayOfWeek[4].games).toBe(1); // Thu
    expect(snap.dayOfWeek[5].games).toBe(1); // Fri
    expect(snap.dayOfWeek[0].games).toBe(0); // Sun

    // Streaks (chronological: W, D, L, W, W)
    expect(snap.streaks).toEqual({
      currentStreakType: 'win',
      currentStreakCount: 2,
      longestWinStreak: 2,
      longestUnbeatenStreak: 2,
    });

    // Best win (highest opponentRating among wins = 1600, NOT the 1700 loss)
    expect(snap.bestWin).toMatchObject({
      gameUrl: 'https://www.chess.com/game/live/1',
      opponentUsername: 'strongOpp',
      opponentRating: 1600,
    });
  });

  it('deduplicates unique games when aggregating brilliantInsights', () => {
    const brilliants: BrilliantMove[] = [
      makeBrilliant({
        id: 'b1',
        gameUrl: 'https://www.chess.com/game/live/1',
        outcome: 'win',
        sacrificedPiece: 'q',
        acceptedLineForcedMate: true,
        epLost: 0.0,
      }),
      makeBrilliant({
        id: 'b2',
        gameUrl: 'https://www.chess.com/game/live/1',
        outcome: 'win',
        sacrificedPiece: 'n',
        acceptedLineForcedMate: false,
        epLost: 0.02,
      }),
      makeBrilliant({
        id: 'b3',
        gameUrl: 'https://www.chess.com/game/live/2',
        outcome: 'loss',
        sacrificedPiece: 'n',
        acceptedLineForcedMate: false,
        epLost: 0.01,
      }),
    ];

    const snap = buildPlayerDetails({
      username: 'alice',
      profile: BASE_PROFILE,
      stats: null,
      games: [],
      brilliants,
    });

    expect(snap.brilliantInsights).toEqual({
      total: 3,
      winsInBrilliantGames: 1,
      lossesInBrilliantGames: 1,
      drawsInBrilliantGames: 0,
      forcedMates: 1,
      avgEpLost: (0.0 + 0.02 + 0.01) / 3,
      byPiece: [
        { piece: 'n', count: 2 },
        { piece: 'q', count: 1 },
      ],
    });
  });
});
