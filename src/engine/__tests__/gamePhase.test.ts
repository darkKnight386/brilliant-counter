import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  ACCURACY_VERSION,
  aggregateMoveQuality,
  aggregatePhaseStats,
  classifyMoveQuality,
  computeCpLoss,
  computeMoveAccuracy,
  expectedPointsToWinPercent,
} from '../accuracyFormula';
import {
  analyzePgnPhases,
  detectPositionPhase,
  extractPgnOpeningMeta,
} from '../gamePhase';

describe('detectPositionPhase', () => {
  it('classifies the starting position as opening', () => {
    const chess = new Chess();
    expect(detectPositionPhase(chess, 1)).toBe('opening');
  });

  it('classifies a developed middlegame with queens and heavy pieces as middlegame', () => {
    // Both sides castled with queens, rooks, bishops, knights developed off back rank (total = 56)
    const fen = 'r2q1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R2Q1RK1 w - - 4 11';
    const chess = new Chess(fen);
    expect(detectPositionPhase(chess, 22)).toBe('middlegame');
  });

  it('keeps an early game position with queens on and high material out of endgame', () => {
    const chess = new Chess('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(detectPositionPhase(chess, 2)).not.toBe('endgame');
    expect(detectPositionPhase(chess, 2)).toBe('opening');
  });

  it('classifies queenless low-piece positions as endgame', () => {
    // R+B vs R+N (total non-pawn value = 16, no queens)
    const chess = new Chess('4k3/pp3ppp/8/2b5/8/2N5/PP3PPP/3RR2K w - - 0 30');
    expect(detectPositionPhase(chess, 60)).toBe('endgame');
  });

  it('classifies low material with queens on (<= 24 non-pawn value) as endgame', () => {
    // Q+N vs Q+B (total = 24)
    const chess = new Chess('6k1/5ppp/4b3/3q4/3Q4/4N3/5PPP/6K1 w - - 0 38');
    expect(detectPositionPhase(chess, 75)).toBe('endgame');
  });

  it('classifies queenless positions with total non-pawn value <= 26 as endgame', () => {
    // R+R+B vs R+R+N (total = 26, no queens)
    const chess = new Chess('r3r1k1/pp3ppp/2n5/8/8/2B5/PP3PPP/R3R1K1 w - - 0 28');
    expect(detectPositionPhase(chess, 56)).toBe('endgame');
  });

  it('classifies queenless positions with >= 8 pieces and high value (> 26) as middlegame', () => {
    // R+R+B+N vs R+R+B+N (total = 32, 8 pieces, no queens)
    const chess = new Chess('r3r1k1/pp3ppp/2nbn3/8/8/2NBN3/PP3PPP/R3R1K1 w - - 0 24');
    expect(detectPositionPhase(chess, 48)).toBe('middlegame');
  });
});

describe('analyzePgnPhases', () => {
  it('handles empty and invalid PGN strings safely', () => {
    for (const bad of ['', '   ', 'not a valid pgn @@@']) {
      const res = analyzePgnPhases(bad);
      expect(res.moveCount).toBe(0);
      expect(res.phasesByPly).toEqual([]);
      expect(res.terminationPhase).toBe('opening');
      expect(res.reachedPhases).toEqual(new Set(['opening']));
    }
  });

  it('detects a short opening game (Scholar mate)', () => {
    const pgn = '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#';
    const res = analyzePgnPhases(pgn);
    expect(res.moveCount).toBe(4);
    expect(res.phasesByPly).toHaveLength(7);
    expect(res.terminationPhase).toBe('opening');
    expect(res.reachedPhases).toEqual(new Set(['opening']));
  });

  it('maintains monotonic progression from opening through middlegame to endgame', () => {
    const pgn = [
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6',
      '8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8',
      '14. Ng3 g6 15. Bg5 h6 16. Bd2 Bg7 17. Qc1 Kh7 18. d5 c6 19. dxc6 Bxc6',
      '20. Be3 Qc7 21. Qd2 Rad8 22. Rad1 d5 23. exd5 Nxd5 24. Nh4 Nxe3',
      '25. Qxe3 f5 26. Nhxf5 gxf5 27. Nxf5 e4 28. Nxg7 Kxg7 29. Bxe4 Bxe4',
      '30. Qd4+ Nf6 31. Qxd8 Rxd8 32. Rxd8 Qxd8 33. Rxe4 Nxe4',
    ].join(' ');

    const res = analyzePgnPhases(pgn);
    expect(res.moveCount).toBe(33);
    expect(res.phasesByPly).toHaveLength(66);

    const order = { opening: 0, middlegame: 1, endgame: 2 };
    for (let i = 1; i < res.phasesByPly.length; i++) {
      expect(order[res.phasesByPly[i]]).toBeGreaterThanOrEqual(order[res.phasesByPly[i - 1]]);
    }

    expect(res.reachedPhases.has('opening')).toBe(true);
    expect(res.reachedPhases.has('middlegame')).toBe(true);
    expect(res.reachedPhases.has('endgame')).toBe(true);
    expect(res.terminationPhase).toBe('endgame');
  });

  it('handles custom FEN endgame PGN without falsely adding opening', () => {
    const pgn = [
      '[SetUp "1"]',
      '[FEN "4k3/8/8/8/8/8/4R3/4K3 w - - 0 1"]',
      '',
      '1. Kf2+ Kf7 2. Re5 Kf6',
    ].join('\n');

    const res = analyzePgnPhases(pgn);
    expect(res.moveCount).toBe(2);
    expect(res.phasesByPly).toEqual(['endgame', 'endgame', 'endgame', 'endgame']);
    expect(res.reachedPhases).toEqual(new Set(['endgame']));
    expect(res.terminationPhase).toBe('endgame');
  });
});

describe('extractPgnOpeningMeta', () => {
  it('extracts explicit ECO, Opening, and ECOUrl headers', () => {
    const pgn = [
      '[Event "Live Chess"]',
      '[ECO "B90"]',
      '[Opening "Sicilian Defense: Najdorf Variation"]',
      '[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation"]',
      '',
      '1. e4 c5',
    ].join('\n');

    expect(extractPgnOpeningMeta(pgn)).toEqual({
      eco: 'B90',
      openingName: 'Sicilian Defense: Najdorf Variation',
      openingUrl: 'https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation',
    });
  });

  it('derives a readable opening name from ECOUrl when Opening header is missing', () => {
    const pgn = [
      '[ECO "C50"]',
      '[ECOUrl "https://www.chess.com/openings/Italian-Game-Giuoco-Piano-Game-3...Bc5-4.c3"]',
      '',
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3',
    ].join('\n');

    expect(extractPgnOpeningMeta(pgn)).toEqual({
      eco: 'C50',
      openingName: 'Italian Game Giuoco Piano Game',
      openingUrl: 'https://www.chess.com/openings/Italian-Game-Giuoco-Piano-Game-3...Bc5-4.c3',
    });
  });

  it('decodes percent-encoded characters in ECOUrl slugs', () => {
    const pgn = '[ECOUrl "https://www.chess.com/openings/Queen%27s-Gambit-Declined"]';
    expect(extractPgnOpeningMeta(pgn)).toEqual({
      openingName: "Queen's Gambit Declined",
      openingUrl: 'https://www.chess.com/openings/Queen%27s-Gambit-Declined',
    });
  });

  it('returns an empty object when headers are absent', () => {
    expect(extractPgnOpeningMeta('1. e4 e5')).toEqual({});
    expect(extractPgnOpeningMeta('')).toEqual({});
  });
});

describe('accuracyFormula', () => {
  it('exports a version string', () => {
    expect(ACCURACY_VERSION).toBe('1.0.0');
  });

  it('clamps expectedPointsToWinPercent to [0, 100]', () => {
    expect(expectedPointsToWinPercent(-0.2)).toBe(0);
    expect(expectedPointsToWinPercent(0.55)).toBeCloseTo(55);
    expect(expectedPointsToWinPercent(1.5)).toBe(100);
  });

  it('computes Lichess win-percent accuracy properly', () => {
    expect(computeMoveAccuracy(0.6, 0.6)).toBeCloseTo(99.9999, 3);
    expect(computeMoveAccuracy(0.5, 0.7)).toBeCloseTo(99.9999, 3);
    const smallDrop = computeMoveAccuracy(0.6, 0.55);
    const bigDrop = computeMoveAccuracy(0.6, 0.2);
    expect(smallDrop).toBeGreaterThan(bigDrop);
    expect(bigDrop).toBeGreaterThanOrEqual(0);
    expect(bigDrop).toBeLessThanOrEqual(100);
  });

  it('classifies move quality thresholds accurately', () => {
    expect(classifyMoveQuality(0)).toBe('best');
    expect(classifyMoveQuality(0.005)).toBe('best');
    expect(classifyMoveQuality(0.02)).toBe('excellent');
    expect(classifyMoveQuality(0.05)).toBe('good');
    expect(classifyMoveQuality(0.1)).toBe('inaccuracy');
    expect(classifyMoveQuality(0.2)).toBe('mistake');
    expect(classifyMoveQuality(0.201)).toBe('blunder');
  });

  it('computes centipawn loss with fallback to expected points', () => {
    expect(computeCpLoss(120, 75, 0.6, 0.55)).toBe(45);
    expect(computeCpLoss(100, 150, 0.6, 0.65)).toBe(0);
    expect(computeCpLoss(2000, 0, 0.99, 0.5)).toBe(1000);
    expect(computeCpLoss(null, 50, 0.8, 0.6)).toBe(200);
    expect(computeCpLoss(100, null, 0.5, 0.55)).toBe(0);
    expect(computeCpLoss(null, null, 1.0, 0.0)).toBe(1000);
  });

  it('aggregates empty and populated phase stats', () => {
    expect(aggregatePhaseStats([])).toEqual({
      moves: 0,
      accuracy: null,
      avgEpLoss: 0,
      avgCpLoss: 0,
      best: 0,
      inaccuracies: 0,
      mistakes: 0,
      blunders: 0,
    });

    const stats = aggregatePhaseStats([
      { epBest: 0.6, epPlayed: 0.6, cpLoss: 0, quality: 'best' },
      { epBest: 0.6, epPlayed: 0.52, cpLoss: 40, quality: 'inaccuracy' },
      { epBest: 0.6, epPlayed: 0.45, cpLoss: 100, quality: 'mistake' },
      { epBest: 0.7, epPlayed: 0.3, cpLoss: 300, quality: 'blunder' },
    ]);

    expect(stats.moves).toBe(4);
    expect(stats.accuracy).not.toBeNull();
    expect(stats.avgEpLoss).toBeCloseTo((0 + 0.08 + 0.15 + 0.4) / 4);
    expect(stats.avgCpLoss).toBeCloseTo(110);
    expect(stats.best).toBe(1);
    expect(stats.inaccuracies).toBe(1);
    expect(stats.mistakes).toBe(1);
    expect(stats.blunders).toBe(1);
  });

  it('aggregates move quality counts', () => {
    expect(
      aggregateMoveQuality([
        { best: 5, excellent: 3, good: 2, inaccuracy: 1, mistake: 0, blunder: 1 },
        { best: 4, excellent: 1, good: 3, inaccuracy: 2, mistake: 1, blunder: 0 },
      ]),
    ).toEqual({
      best: 9,
      excellent: 4,
      good: 5,
      inaccuracy: 3,
      mistake: 1,
      blunder: 1,
    });
  });
});
