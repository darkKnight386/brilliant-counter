import { describe, expect, it } from 'vitest';
import {
  ACCURACY_ALGORITHMS,
  BRILLIANT_ALGORITHMS,
  classifyAcrossAllSchemes,
  evaluateAllAccuracyAlgorithms,
  evaluateAllBrilliantAlgorithms,
  runMuteExchangeV8,
  type AccuracyMoveSample,
  type SharedMoveEvidence,
} from '../index';

function makeSample(cpBefore: number, cpAfter: number, ply = 1): AccuracyMoveSample {
  const ep = (cp: number) => 1 / (1 + Math.exp(-0.00368208 * cp));
  return {
    ply,
    cpBefore,
    cpAfter,
    epBest: ep(cpBefore),
    epPlayed: ep(cpAfter),
    whiteCpBefore: cpBefore,
  };
}

describe('Algorithm Lab — Accuracy formulas (8 models)', () => {
  it('returns valid [0, 100] scores for all 8 models and rewards cleaner play', () => {
    const clean = [makeSample(30, 30, 1), makeSample(50, 40, 3), makeSample(60, 55, 5)];
    const sloppy = [makeSample(30, -250, 1), makeSample(50, -180, 3), makeSample(60, -90, 5)];

    const cleanRes = evaluateAllAccuracyAlgorithms(clean, 1500);
    const sloppyRes = evaluateAllAccuracyAlgorithms(sloppy, 1500);

    expect(cleanRes).toHaveLength(ACCURACY_ALGORITHMS.length);
    for (let i = 0; i < cleanRes.length; i++) {
      expect(cleanRes[i].accuracy).not.toBeNull();
      expect(cleanRes[i].accuracy!).toBeGreaterThanOrEqual(0);
      expect(cleanRes[i].accuracy!).toBeLessThanOrEqual(100);
      expect(cleanRes[i].accuracy!).toBeGreaterThan(sloppyRes[i].accuracy!);
    }
  });

  it('produces exact expected legacy CAPS v1 boost and exact 100% on zero-loss games', () => {
    const perfect = [makeSample(0, 0, 1), makeSample(100, 100, 3), makeSample(200, 200, 5)];
    const res = evaluateAllAccuracyAlgorithms(perfect, 1500);
    const byId = Object.fromEntries(res.map((r) => [r.id, r.accuracy]));

    expect(byId['ours-lichess-mean']).toBe(100);
    expect(byId['lichess-official']).toBe(100);
    expect(byId['whatsthisposition']).toBe(100);
    expect(byId['wazir']).toBe(100);
    expect(byId['chessgrader-caps2']).toBe(100);
    expect(byId['old-caps-v1']).toBe(100);
    expect(byId['freechess-buckets']).toBe(100);
  });

  it('reflects rating scaling in Chess-Analyzer- V2', () => {
    const samples = [makeSample(50, -100, 1), makeSample(100, 0, 3)];
    const low = evaluateAllAccuracyAlgorithms(samples, 700).find((r) => r.id === 'chess-analyzer-v2')!;
    const high = evaluateAllAccuracyAlgorithms(samples, 2500).find((r) => r.id === 'chess-analyzer-v2')!;
    expect(low.accuracy).not.toBe(high.accuracy);
  });
});

describe('Algorithm Lab — Move classification (5 schemes)', () => {
  it('detects Great, Miss, and heuristic Tricky (!?) correctly', () => {
    const greatRes = classifyAcrossAllSchemes({
      cpBefore: 250,
      cpAfter: 250,
      mateBefore: null,
      mateAfter: null,
      epBest: 0.72,
      epPlayed: 0.72,
      epSecond: 0.5,
      prevOpponentEpLoss: 0.05,
      isTopMove: true,
      isBook: false,
      isForced: false,
      isSacrifice: false,
      isRecapture: false,
      capturedFree: false,
      givesCheck: false,
      createsMateThreat: false,
      materialLossInLine: 0,
      userRating: 1500,
    });
    expect(greatRes.find((r) => r.scheme === 'chesscom-v2')?.moveClass).toBe('great');
    expect(greatRes.find((r) => r.scheme === 'wintrchess')?.moveClass).toBe('great');
    expect(greatRes.find((r) => r.scheme === 'wintrchess-lib')?.moveClass).toBe('great');
    expect(greatRes.find((r) => r.scheme === 'lichess')?.moveClass).toBe('best');

    const missRes = classifyAcrossAllSchemes({
      cpBefore: 350,
      cpAfter: 50,
      mateBefore: null,
      mateAfter: null,
      epBest: 0.79,
      epPlayed: 0.55,
      epSecond: 0.55,
      prevOpponentEpLoss: 0.25,
      isTopMove: false,
      isBook: false,
      isForced: false,
      isSacrifice: false,
      isRecapture: false,
      capturedFree: false,
      givesCheck: false,
      createsMateThreat: false,
      materialLossInLine: 0,
      userRating: 1500,
    });
    expect(missRes.find((r) => r.scheme === 'chesscom-v2')?.moveClass).toBe('miss');
    expect(missRes.find((r) => r.scheme === 'wintrchess-lib')?.moveClass).toBe('miss');

    const trickyRes = classifyAcrossAllSchemes({
      cpBefore: 40,
      cpAfter: -60,
      mateBefore: null,
      mateAfter: null,
      epBest: 0.54,
      epPlayed: 0.45,
      epSecond: 0.5,
      prevOpponentEpLoss: 0.02,
      isTopMove: false,
      isBook: false,
      isForced: false,
      isSacrifice: true,
      isRecapture: false,
      capturedFree: false,
      givesCheck: false,
      createsMateThreat: false,
      materialLossInLine: 0,
      userRating: 1200,
    });
    expect(trickyRes.find((r) => r.scheme === 'chesscom-v2')?.moveClass).toBe('tricky');
  });
});

describe('Algorithm Lab — Brilliant detectors (10 models incl. pulled Mute Exchange v8)', () => {
  it('runs the verbatim pulled Mute Exchange v8 GBDT model on Legal Trap', async () => {
    const fenBefore = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5';
    const fenAfter = 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5';

    const muteRes = await runMuteExchangeV8({
      fenBefore,
      fenAfter,
      userColor: 'w',
      lan: 'f3e5',
      beforeLines: [
        { score: { type: 'mate', value: 3 }, cp: null, mate: 3, pv: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'], uci: 'f3e5' },
        { score: { type: 'cp', value: 120 }, cp: 120, mate: null, pv: ['h2h3'], uci: 'h2h3' },
      ],
      afterTopLine: { score: { type: 'mate', value: -2 }, cp: null, mate: 2, pv: ['g4d1'], uci: 'g4d1' },
    });

    expect(muteRes.error).toBeUndefined();
    expect(muteRes.candidate).toBe(true);
    expect(muteRes.score).toBeGreaterThan(0.5);

    const evidence: SharedMoveEvidence = {
      fenBefore,
      fenAfter,
      san: 'Nxe5',
      lan: 'f3e5',
      from: 'f3',
      to: 'e5',
      piece: 'n',
      captured: 'p',
      isCheckBefore: false,
      isCheckAfter: false,
      isCheckmateAfter: false,
      userColor: 'w',
      userRating: 1500,
      legalMovesCount: 31,
      depth: 14,
      engineVariant: 'lite',
      beforeLines: [
        { score: { type: 'mate', value: 3 }, cp: null, mate: 3, pv: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'], uci: 'f3e5' },
        { score: { type: 'cp', value: 120 }, cp: 120, mate: null, pv: ['h2h3'], uci: 'h2h3' },
      ],
      playedLine: { score: { type: 'mate', value: 3 }, cp: null, mate: 3, pv: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'], uci: 'f3e5' },
      afterTopLine: { score: { type: 'mate', value: -2 }, cp: null, mate: 2, pv: ['g4d1'], uci: 'g4d1' },
      quietLine: { score: { type: 'cp', value: 120 }, cp: 120, mate: null, pv: ['h2h3'], uci: 'h2h3' },
      oursOutcome: {
        isBrilliant: true,
        rejectedAt: null,
        reason: 'Passed v3.1.0',
        epLost: 0,
        epPlayed: 1,
        epAlt: 0.61,
      },
      muteExchangeOutcome: muteRes,
    };

    const all = evaluateAllBrilliantAlgorithms(evidence);
    expect(all).toHaveLength(BRILLIANT_ALGORITHMS.length);
    const byId = Object.fromEntries(all.map((r) => [r.id, r.isBrilliant]));

    expect(byId['ours-v3']).toBe(true);
    expect(byId['whatsthisposition']).toBe(true);
    // Wazir requires bestWin < 97%, so forced-mate-in-3 (bestWin=100%) is intentionally excluded
    expect(byId['wazir']).toBe(false);
    expect(byId['en-croissant']).toBe(true);
    expect(byId['chess-analyzer-v2']).toBe(true);
    expect(byId['chesskit']).toBe(true);
  });

  it('triggers Wazir on a non-mate sound sacrifice (Greek Gift)', () => {
    const fenBefore = 'r1b2rk1/pp1nqppp/2n1p3/2ppP3/3P1P2/2NB1N2/PPP3PP/R2QK2R w KQ - 2 10';
    const fenAfter = 'r1b2rk1/pp1nqppB/2n1p3/2ppP3/3P1P2/2N2N2/PPP3PP/R2QK2R b KQ - 0 10';
    const ev: SharedMoveEvidence = {
      fenBefore,
      fenAfter,
      san: 'Bxh7+',
      lan: 'd3h7',
      from: 'd3',
      to: 'h7',
      piece: 'b',
      captured: 'p',
      isCheckBefore: false,
      isCheckAfter: true,
      isCheckmateAfter: false,
      userColor: 'w',
      userRating: 1600,
      legalMovesCount: 35,
      depth: 14,
      engineVariant: 'lite',
      beforeLines: [
        { score: { type: 'cp', value: 260 }, cp: 260, mate: null, pv: ['d3h7'], uci: 'd3h7' },
        { score: { type: 'cp', value: 60 }, cp: 60, mate: null, pv: ['e1g1'], uci: 'e1g1' },
      ],
      playedLine: { score: { type: 'cp', value: 260 }, cp: 260, mate: null, pv: ['d3h7'], uci: 'd3h7' },
      afterTopLine: { score: { type: 'cp', value: -260 }, cp: 260, mate: null, pv: ['g8h7'], uci: 'g8h7' },
      quietLine: { score: { type: 'cp', value: 60 }, cp: 60, mate: null, pv: ['e1g1'], uci: 'e1g1' },
    };
    const wazirRes = evaluateAllBrilliantAlgorithms(ev).find((r) => r.id === 'wazir')!;
    expect(wazirRes.isBrilliant).toBe(true);
  });

  it('rejects Scholar blunder (3.Qxf7+) across all detectors', () => {
    const fenBefore = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';
    const fenAfter = 'r1bqkbnr/pppp1Qpp/2n5/4p3/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 3';

    const evidence: SharedMoveEvidence = {
      fenBefore,
      fenAfter,
      san: 'Qxf7+',
      lan: 'h5f7',
      from: 'h5',
      to: 'f7',
      piece: 'q',
      captured: 'p',
      isCheckBefore: false,
      isCheckAfter: true,
      isCheckmateAfter: false,
      userColor: 'w',
      userRating: 1500,
      legalMovesCount: 40,
      depth: 14,
      engineVariant: 'lite',
      beforeLines: [
        { score: { type: 'cp', value: 40 }, cp: 40, mate: null, pv: ['f1c4'], uci: 'f1c4' },
        { score: { type: 'cp', value: 15 }, cp: 15, mate: null, pv: ['g1f3'], uci: 'g1f3' },
      ],
      playedLine: { score: { type: 'cp', value: -900 }, cp: -900, mate: null, pv: ['h5f7', 'e8f7'], uci: 'h5f7' },
      afterTopLine: { score: { type: 'cp', value: 900 }, cp: -900, mate: null, pv: ['e8f7'], uci: 'e8f7' },
      quietLine: null,
      oursOutcome: {
        isBrilliant: false,
        rejectedAt: 'fast-pass',
        reason: 'Loses queen',
        epLost: 0.5,
        epPlayed: 0.03,
        epAlt: 0.54,
      },
      muteExchangeOutcome: { candidate: true, score: 0.01, brilliant: false, cutoff: 0.82 },
    };

    const all = evaluateAllBrilliantAlgorithms(evidence);
    for (const r of all) {
      expect(r.isBrilliant).toBe(false);
    }
  });
});
