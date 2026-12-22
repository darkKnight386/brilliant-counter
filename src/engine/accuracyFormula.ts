import type {
  MoveQualityBucket,
  MoveQualityCounts,
  PhaseAccuracyStats,
} from '../types/chess';

export const ACCURACY_VERSION = '1.0.0';

/**
 * Converts expected points (0..1) into win percentage (0..100).
 */
export function expectedPointsToWinPercent(ep: number): number {
  return Math.max(0, Math.min(100, ep * 100));
}

/**
 * Lichess win-percent-based move accuracy score clamped to [0, 100].
 */
export function computeMoveAccuracy(epBest: number, epPlayed: number): number {
  const deltaWp = Math.max(
    0,
    expectedPointsToWinPercent(epBest) - expectedPointsToWinPercent(epPlayed),
  );
  const raw = 103.1668 * Math.exp(-0.04354 * deltaWp) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Classifies expected-points loss into a move quality bucket.
 */
export function classifyMoveQuality(epLost: number): MoveQualityBucket {
  if (epLost <= 0.005) return 'best';
  if (epLost <= 0.02) return 'excellent';
  if (epLost <= 0.05) return 'good';
  if (epLost <= 0.1) return 'inaccuracy';
  if (epLost <= 0.2) return 'mistake';
  return 'blunder';
}

/**
 * Computes centipawn loss (clamped to [0, 1000]), falling back to expected-points
 * delta when centipawn evaluations are unavailable (e.g. forced mates).
 */
export function computeCpLoss(
  bestCp: number | null,
  playedCp: number | null,
  epBest: number,
  epPlayed: number,
): number {
  if (
    bestCp !== null &&
    playedCp !== null &&
    Number.isFinite(bestCp) &&
    Number.isFinite(playedCp)
  ) {
    return Math.min(1000, Math.max(0, bestCp - playedCp));
  }

  if (epPlayed >= epBest) return 0;
  return Math.min(1000, Math.round(Math.max(0, epBest - epPlayed) * 1000));
}

/**
 * Aggregates per-move evaluation samples into phase-level accuracy statistics.
 */
export function aggregatePhaseStats(
  samples: Array<{
    epBest: number;
    epPlayed: number;
    cpLoss: number;
    quality: MoveQualityBucket;
  }>,
): PhaseAccuracyStats {
  if (samples.length === 0) {
    return {
      moves: 0,
      accuracy: null,
      avgEpLoss: 0,
      avgCpLoss: 0,
      best: 0,
      inaccuracies: 0,
      mistakes: 0,
      blunders: 0,
    };
  }

  let accSum = 0;
  let epLossSum = 0;
  let cpLossSum = 0;
  let best = 0;
  let inaccuracies = 0;
  let mistakes = 0;
  let blunders = 0;

  for (const s of samples) {
    accSum += computeMoveAccuracy(s.epBest, s.epPlayed);
    epLossSum += Math.max(0, s.epBest - s.epPlayed);
    cpLossSum += Math.max(0, s.cpLoss);

    if (s.quality === 'best') best++;
    else if (s.quality === 'inaccuracy') inaccuracies++;
    else if (s.quality === 'mistake') mistakes++;
    else if (s.quality === 'blunder') blunders++;
  }

  const count = samples.length;
  return {
    moves: count,
    accuracy: accSum / count,
    avgEpLoss: epLossSum / count,
    avgCpLoss: cpLossSum / count,
    best,
    inaccuracies,
    mistakes,
    blunders,
  };
}

/**
 * Sums multiple move quality count records into one combined record.
 */
export function aggregateMoveQuality(list: MoveQualityCounts[]): MoveQualityCounts {
  const total: MoveQualityCounts = {
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  for (const item of list) {
    total.best += item.best;
    total.excellent += item.excellent;
    total.good += item.good;
    total.inaccuracy += item.inaccuracy;
    total.mistake += item.mistake;
    total.blunder += item.blunder;
  }

  return total;
}
