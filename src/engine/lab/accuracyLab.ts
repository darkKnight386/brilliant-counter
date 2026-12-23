/**
 * Multi-algorithm Accuracy (`CAPS2`) test suite.
 * Compares brilliant-counter's default Lichess mean against published
 * open-source and reverse-engineered Chess.com accuracy formulas.
 */
import { computeMoveAccuracy as oursMoveAccuracy } from '../accuracyFormula';
import type { AccuracyAlgoId, AccuracyAlgoMeta, AccuracyAlgoResult, AccuracyMoveSample } from './types';

export const ACCURACY_ALGORITHMS: AccuracyAlgoMeta[] = [
  {
    id: 'ours-lichess-mean',
    name: 'Brilliant Counter Default',
    shortName: 'Ours (Lichess)',
    sourceLabel: 'src/engine/accuracyFormula.ts',
    sourceUrl: 'https://lichess.org/page/accuracy',
    license: 'MIT / Public Formula',
    formula: 'mean(103.1668 * exp(-0.04354 * Δwin%) - 3.1669)',
    reportedMae: '~7.5 pts vs Chess.com (typical Lichess gap)',
    isDefault: true,
  },
  {
    id: 'lichess-official',
    name: 'Lichess Official Aggregation',
    shortName: 'Lichess Official',
    sourceLabel: 'lichess-org/lila AccuracyPercent.scala',
    sourceUrl: 'https://lichess.org/page/accuracy',
    license: 'AGPL-3.0',
    formula: '0.5 * volatilityWeightedMean(a) + 0.5 * harmonicMean(a), +1 bonus',
    reportedMae: '~7.4–7.5 pts, r ≈ 0.66',
  },
  {
    id: 'whatsthisposition',
    name: 'WhatIsThisPosition (Fitted)',
    shortName: 'WhatIsThisPos',
    sourceLabel: 'acunli/whatsthisposition (0e386a85)',
    sourceUrl: 'https://github.com/acunli/whatsthisposition/blob/main/src/lib/review/accuracy.ts',
    license: 'GPL-3.0',
    formula: '1.444 * mean(103.1668 * exp(-0.07 * Δwin%) - 3.1669) - 43.3',
    reportedMae: '3.3–4.1 pts, r = 0.89 (46 games)',
  },
  {
    id: 'wazir',
    name: 'Wazir Harmonic Fit',
    shortName: 'Wazir',
    sourceLabel: 'shreyashchandra/Wazir (a0fd308a)',
    sourceUrl: 'https://github.com/shreyashchandra/Wazir/blob/main/web/src/lib/accuracy.ts',
    license: 'See repo',
    formula: 'harmonic(103.1668 * exp(-0.1124375 * Δwin_s%) - 3.1669 + 0.484375, floor=24.75), slope=0.0015625',
    reportedMae: '4.1 pts held-out (3.8 Lite vs 3.9 Full, 56 games)',
  },
  {
    id: 'chessgrader-caps2',
    name: 'ChessGrader CAPS2 Approx',
    shortName: 'ChessGrader',
    sourceLabel: 'chessgrader.com & erkaltet/chess-checkracy',
    sourceUrl: 'https://chessgrader.com/methodology/',
    license: 'Public formula',
    formula: 'mean(max(0, 100 - 7.2 * ΔEP%^1.75))',
    reportedMae: '4.30 pts, 65% label agreement (406 moves)',
  },
  {
    id: 'chess-analyzer-v2',
    name: 'Chess-Analyzer- V2 (Rating-Scaled)',
    shortName: 'Analyzer V2',
    sourceLabel: 'Krrish-Verma/Chess-Analyzer- (051efa6a)',
    sourceUrl: 'https://github.com/Krrish-Verma/Chess-Analyzer-/blob/main/src/analysis/accuracy.ts',
    license: 'Open source',
    formula: 'weighted(100 * exp(-3.35 * normLoss^0.82)), scaleCp=235*(1-0.12*normRating)',
    reportedMae: 'Unfitted theoretical model',
  },
  {
    id: 'old-caps-v1',
    name: 'Legacy CAPS v1 Scale',
    shortName: 'CAPS v1 (99)',
    sourceLabel: 'erkaltet/chess-checkracy (1f685057)',
    sourceUrl: 'https://github.com/erkaltet/chess-checkracy',
    license: 'Open source',
    formula: '100 - 100 * ((100 - lichessMean) / 100)^1.6',
    reportedMae: 'Inflated display transform (90→97.5)',
  },
  {
    id: 'freechess-buckets',
    name: 'Freechess Legacy Buckets',
    shortName: 'Freechess',
    sourceLabel: 'WintrCat/freechess (c5933267)',
    sourceUrl: 'https://github.com/WintrCat/freechess/blob/master/src/lib/classification.ts',
    license: 'GPL-3.0',
    formula: 'mean(best/great/brilliant=1, exc=0.9, good=0.65, inacc=0.4, mist=0.2, blunder=0)',
    reportedMae: 'Legacy quadratic cp-loss buckets',
  },
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function round1(n: number): number {
  return Math.round(clamp(n, 0, 100) * 10) / 10;
}

function stdDev(xs: number[]): number {
  if (xs.length === 0) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

/** Wazir's custom flatter win-chance curve (slope = 0.0015625). */
export function wazirAccWin(cp: number): number {
  const c = clamp(cp, -1000, 1000);
  return 50 + 50 * (2 / (1 + Math.exp(-0.0015625 * c)) - 1);
}

/** Krrish-Verma/Chess-Analyzer- rating-scaled expected points. */
export function chessAnalyzerExpectedPoints(cp: number, rating: number | null): number {
  const r = clamp(rating ?? 1600, 600, 2600);
  const norm = (r - 1600) / 1000;
  const scaleCp = 235 * (1 - 0.12 * norm);
  return clamp(1 / (1 + Math.exp(-cp / scaleCp)), 0.002, 0.998);
}

/** WintrCat/freechess legacy quadratic centipawn loss bucket accuracy. */
function freechessMoveBucketScore(cpBefore: number, cpAfter: number): number {
  const prev = Math.abs(cpBefore);
  const loss = Math.max(0, cpBefore - cpAfter);
  const tBest = Math.max(0, 0.0001 * prev ** 2 + 0.0236 * prev - 3.7143);
  const tExc = Math.max(0, 0.0002 * prev ** 2 + 0.1231 * prev + 27.5455);
  const tGood = Math.max(0, 0.0002 * prev ** 2 + 0.2643 * prev + 60.5455);
  const tInacc = Math.max(0, 0.0002 * prev ** 2 + 0.3624 * prev + 108.0909);
  const tMist = Math.max(0, 0.0003 * prev ** 2 + 0.4027 * prev + 225.8182);

  if (loss <= tBest) return 1;
  if (loss <= tExc) return 0.9;
  if (loss <= tGood) return 0.65;
  if (loss <= tInacc) return 0.4;
  if (loss <= tMist) return 0.2;
  return 0;
}

export function evaluateAccuracyAlgorithm(
  id: AccuracyAlgoId,
  samples: AccuracyMoveSample[],
  userRating: number | null = null
): AccuracyAlgoResult {
  if (samples.length === 0) {
    return { id, accuracy: null, perMoveMean: null, note: 'No moves available.' };
  }

  const nonForced = samples.filter((s) => !s.isForced);
  const active = nonForced.length > 0 ? nonForced : samples;

  switch (id) {
    case 'ours-lichess-mean': {
      const vals = samples.map((s) => oursMoveAccuracy(s.epBest, s.epPlayed));
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return {
        id,
        accuracy: round1(mean),
        perMoveMean: round1(mean),
        note: `Plain mean across ${samples.length} moves.`,
      };
    }

    case 'lichess-official': {
      const moveAccs = samples.map((s) => {
        const diff = Math.max(0, (s.epBest - s.epPlayed) * 100);
        if (diff <= 0) return 100;
        return clamp(
          103.1668100711649 * Math.exp(-0.04354415386753951 * diff) - 3.166924740191411 + 1,
          0,
          100
        );
      });
      const winSeq = samples.map((s) => (s.whiteCpBefore !== undefined ? s.whiteCpBefore : s.cpBefore));
      const wpSeq = winSeq.map((cp) => 100 / (1 + Math.exp(-0.00368208 * clamp(cp, -1000, 1000))));
      const n = moveAccs.length;
      const winSize = Math.max(2, Math.min(8, Math.floor(n / 10) || 2));
      let wSum = 0;
      let wAcc = 0;
      let invSum = 0;
      for (let i = 0; i < n; i++) {
        const start = Math.max(0, i - Math.floor(winSize / 2));
        const slice = wpSeq.slice(start, start + winSize);
        const w = clamp(stdDev(slice), 0.5, 12);
        wSum += w;
        wAcc += moveAccs[i] * w;
        invSum += 1 / Math.max(moveAccs[i], 0.1);
      }
      const weighted = wSum > 0 ? wAcc / wSum : 100;
      const harmonic = n / invSum;
      const combined = 0.5 * weighted + 0.5 * harmonic;
      const mean = moveAccs.reduce((a, b) => a + b, 0) / n;
      return {
        id,
        accuracy: round1(combined),
        perMoveMean: round1(mean),
        note: `Volatility-weighted (${weighted.toFixed(1)}) + harmonic (${harmonic.toFixed(1)}).`,
      };
    }

    case 'whatsthisposition': {
      const vals = active.map((s) => {
        const diff = Math.max(0, (s.epBest - s.epPlayed) * 100);
        return clamp(103.1668 * Math.exp(-0.07 * diff) - 3.1669, 0, 100);
      });
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const scaled = 1.444 * mean - 43.3;
      return {
        id,
        accuracy: round1(scaled),
        perMoveMean: round1(mean),
        note: `Unscaled mean ${mean.toFixed(1)} mapped by 1.444x - 43.3 (forced excluded).`,
      };
    }

    case 'wazir': {
      const vals = samples.map((s) => {
        const diff = wazirAccWin(s.cpBefore) - wazirAccWin(s.cpAfter);
        if (diff <= 0) return 100;
        const raw =
          103.1668100711649 * Math.exp(-0.1124375 * diff) - 3.166924740191411 + 0.484375;
        return clamp(raw, 0, 100);
      });
      const invSum = vals.reduce((sum, a) => sum + 1 / Math.max(a, 24.75), 0);
      const harmonic = vals.length / invSum;
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return {
        id,
        accuracy: round1(harmonic),
        perMoveMean: round1(mean),
        note: `Harmonic mean with 24.75 per-move floor (slope 0.0015625).`,
      };
    }

    case 'chessgrader-caps2': {
      const vals = active.map((s) => {
        if (s.isBook) return 100;
        const wpLoss = Math.max(0, (s.epBest - s.epPlayed) * 100);
        return clamp(100 - 7.2 * Math.pow(wpLoss, 1.75), 0, 100);
      });
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return {
        id,
        accuracy: round1(mean),
        perMoveMean: round1(mean),
        note: `Plain mean of max(0, 100 - 7.2 * ΔEP%^1.75) (Book = 100).`,
      };
    }

    case 'chess-analyzer-v2': {
      let wSum = 0;
      let accSum = 0;
      let rawSum = 0;
      for (const s of samples) {
        const epB = chessAnalyzerExpectedPoints(s.cpBefore, userRating);
        const epA = chessAnalyzerExpectedPoints(s.cpAfter, userRating);
        const normLoss = Math.max(0, epB - epA);
        const a = clamp(100 * Math.exp(-3.35 * Math.pow(normLoss, 0.82)), 0, 100);
        rawSum += a;
        let w = 1;
        if (s.isForced) w = 0;
        else if (s.isBook) w = 0.2;
        else if (epB <= 0.03 || epB >= 0.97) w = 0.35;
        wSum += w;
        accSum += a * w;
      }
      const mean = rawSum / samples.length;
      const weighted = wSum > 0 ? accSum / wSum : mean;
      return {
        id,
        accuracy: round1(weighted),
        perMoveMean: round1(mean),
        note: `Rating ${userRating ?? 1600} scaled; weighted (${wSum.toFixed(1)} eff. moves).`,
      };
    }

    case 'old-caps-v1': {
      const vals = samples.map((s) => oursMoveAccuracy(s.epBest, s.epPlayed));
      const base = vals.reduce((a, b) => a + b, 0) / vals.length;
      const inflated = 100 - 100 * Math.pow((100 - base) / 100, 1.6);
      return {
        id,
        accuracy: round1(inflated),
        perMoveMean: round1(base),
        note: `Power transform of ${base.toFixed(1)}% Lichess mean.`,
      };
    }

    case 'freechess-buckets': {
      const vals = samples.map((s) => freechessMoveBucketScore(s.cpBefore, s.cpAfter) * 100);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return {
        id,
        accuracy: round1(mean),
        perMoveMean: round1(mean),
        note: `Mean bucket score using legacy quadratic cp thresholds.`,
      };
    }
  }
}

export function evaluateAllAccuracyAlgorithms(
  samples: AccuracyMoveSample[],
  userRating: number | null = null
): AccuracyAlgoResult[] {
  return ACCURACY_ALGORITHMS.map((meta) => evaluateAccuracyAlgorithm(meta.id, samples, userRating));
}
