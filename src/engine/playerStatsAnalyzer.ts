import type { PieceLetter } from '../config/brilliantConfig';
import type {
  AccuracyPoint,
  AnalyzedGameRecord,
  BestWinHighlight,
  BrilliantMove,
  DayOfWeekStat,
  GameOutcome,
  GamePhase,
  OpeningStat,
  PhaseOutcomeStat,
  PlayerDetailsSnapshot,
  PlayerProfile,
  PlayerStats,
  RatingPoint,
  TerminationStat,
  TimeClass,
  TimeControlDetailStat,
  WldStats,
} from '../types/chess';
import { analyzePgnPhases, extractPgnOpeningMeta } from './gamePhase';

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];
const PHASES: GamePhase[] = ['opening', 'middlegame', 'endgame'];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const RESULT_REASON_LABELS: Record<string, string> = {
  checkmated: 'Checkmate',
  resigned: 'Resignation',
  timeout: 'Timeout',
  abandoned: 'Abandoned',
  agreed: 'Draw by Agreement',
  repetition: 'Threefold Repetition',
  stalemate: 'Stalemate',
  insufficient: 'Insufficient Material',
  '50move': '50-Move Rule',
  timevsinsufficient: 'Timeout vs Insufficient',
};

interface MutableWld {
  wins: number;
  losses: number;
  draws: number;
}

interface MutableOpening extends MutableWld {
  key: string;
  eco: string;
  name: string;
  url?: string;
  asWhite: number;
  asBlack: number;
}

function createWld(): MutableWld {
  return { wins: 0, losses: 0, draws: 0 };
}

function recordOutcome(target: MutableWld, outcome: GameOutcome): void {
  if (outcome === 'win') target.wins++;
  else if (outcome === 'loss') target.losses++;
  else target.draws++;
}

function finalizeWld(target: MutableWld): WldStats {
  const games = target.wins + target.losses + target.draws;
  return {
    games,
    wins: target.wins,
    losses: target.losses,
    draws: target.draws,
    winRate: games > 0 ? (target.wins / games) * 100 : 0,
  };
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Maps Chess.com termination reason codes into readable labels.
 */
export function formatResultReasonLabel(reason?: string): string {
  if (!reason || !reason.trim()) return 'Other';
  const normalized = reason.trim().toLowerCase();
  const mapped = RESULT_REASON_LABELS[normalized];
  if (mapped) return mapped;

  return normalized
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function inferReachedPhases(terminationPhase: GamePhase): Set<GamePhase> {
  if (terminationPhase === 'endgame') {
    return new Set<GamePhase>(['opening', 'middlegame', 'endgame']);
  }
  if (terminationPhase === 'middlegame') {
    return new Set<GamePhase>(['opening', 'middlegame']);
  }
  return new Set<GamePhase>(['opening']);
}

function normalizeBaseOpeningName(rawName: string): string {
  const base = rawName.split(':')[0]?.trim() ?? '';
  return base || rawName.trim();
}

function addOpeningEntry(
  map: Map<string, MutableOpening>,
  key: string,
  eco: string,
  name: string,
  url: string | undefined,
  userColor: 'w' | 'b',
  outcome: GameOutcome,
): void {
  let entry = map.get(key);
  if (!entry) {
    entry = {
      key,
      eco,
      name,
      url,
      asWhite: 0,
      asBlack: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    };
    map.set(key, entry);
  } else if (!entry.url && url) {
    entry.url = url;
  }

  if (userColor === 'w') entry.asWhite++;
  else entry.asBlack++;
  recordOutcome(entry, outcome);
}

function finalizeOpenings(map: Map<string, MutableOpening>): OpeningStat[] {
  return Array.from(map.values())
    .map((entry) => ({
      key: entry.key,
      eco: entry.eco,
      name: entry.name,
      url: entry.url,
      asWhite: entry.asWhite,
      asBlack: entry.asBlack,
      ...finalizeWld(entry),
    }))
    .sort((a, b) => {
      if (b.games !== a.games) return b.games - a.games;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 12);
}

/**
 * Aggregates player profile, game history, phase reach/outcomes, openings,
 * accuracy trends, streaks, and brilliant-move insights into a single snapshot.
 */
export function buildPlayerDetails(params: {
  username: string;
  profile: PlayerProfile;
  stats: PlayerStats | null;
  games: AnalyzedGameRecord[];
  brilliants: BrilliantMove[];
}): PlayerDetailsSnapshot {
  const { username, profile, stats, games, brilliants } = params;

  const overallWld = createWld();
  const whiteWld = createWld();
  const blackWld = createWld();

  const tcBuckets = new Map<
    TimeClass,
    { wld: MutableWld; ratings: number[]; accuracies: number[] }
  >();
  for (const tc of TIME_CLASSES) {
    tcBuckets.set(tc, { wld: createWld(), ratings: [], accuracies: [] });
  }

  const phaseBuckets = new Map<GamePhase, { reached: number; decided: MutableWld }>();
  for (const phase of PHASES) {
    phaseBuckets.set(phase, { reached: 0, decided: createWld() });
  }
  let gamesWithPhaseData = 0;
  let totalMoveCount = 0;
  let gamesWithMoveCount = 0;

  const accAll: number[] = [];
  const accWhite: number[] = [];
  const accBlack: number[] = [];
  const accTrend: AccuracyPoint[] = [];
  const ratingTrend: RatingPoint[] = [];

  const terminationMap = new Map<string, TerminationStat>();

  const openingsAll = new Map<string, MutableOpening>();
  const openingsWhite = new Map<string, MutableOpening>();
  const openingsBlack = new Map<string, MutableOpening>();

  const dayBuckets: MutableWld[] = DAY_LABELS.map(() => createWld());

  let bestWinGame: { game: AnalyzedGameRecord; openingName?: string } | null = null;

  for (const game of games) {
    recordOutcome(overallWld, game.outcome);
    if (game.userColor === 'w') recordOutcome(whiteWld, game.outcome);
    else recordOutcome(blackWld, game.outcome);

    const tcBucket = tcBuckets.get(game.timeClass);
    if (tcBucket) {
      recordOutcome(tcBucket.wld, game.outcome);
      if (isFiniteNumber(game.userRating)) tcBucket.ratings.push(game.userRating);
      if (isFiniteNumber(game.userAccuracy)) tcBucket.accuracies.push(game.userAccuracy);
    }

    if (isFiniteNumber(game.userRating)) {
      ratingTrend.push({
        endTime: game.endTime,
        rating: game.userRating,
        timeClass: game.timeClass,
        outcome: game.outcome,
        opponentUsername: game.opponentUsername,
      });
    }

    if (isFiniteNumber(game.userAccuracy)) {
      accAll.push(game.userAccuracy);
      if (game.userColor === 'w') accWhite.push(game.userAccuracy);
      else accBlack.push(game.userAccuracy);
      accTrend.push({
        endTime: game.endTime,
        accuracy: game.userAccuracy,
        timeClass: game.timeClass,
        outcome: game.outcome,
        opponentUsername: game.opponentUsername,
      });
    }

    // Phase analysis
    let reachedPhases: Set<GamePhase> | null = null;
    let terminationPhase: GamePhase | null = null;
    let moveCount: number | null = null;

    if (game.pgn && game.pgn.trim()) {
      const parsed = analyzePgnPhases(game.pgn);
      if (parsed.moveCount > 0) {
        reachedPhases = parsed.reachedPhases;
        terminationPhase = parsed.terminationPhase;
        moveCount = parsed.moveCount;
      }
    }

    if (!reachedPhases && game.terminationPhase) {
      reachedPhases = inferReachedPhases(game.terminationPhase);
      terminationPhase = game.terminationPhase;
      if (isFiniteNumber(game.moveCount) && game.moveCount > 0) {
        moveCount = game.moveCount;
      }
    } else if (moveCount === null && isFiniteNumber(game.moveCount) && game.moveCount > 0) {
      moveCount = game.moveCount;
    }

    if (reachedPhases && terminationPhase) {
      gamesWithPhaseData++;
      for (const phase of reachedPhases) {
        const bucket = phaseBuckets.get(phase);
        if (bucket) bucket.reached++;
      }
      const decidedBucket = phaseBuckets.get(terminationPhase);
      if (decidedBucket) recordOutcome(decidedBucket.decided, game.outcome);
    }

    if (moveCount !== null && moveCount > 0) {
      totalMoveCount += moveCount;
      gamesWithMoveCount++;
    }

    // Terminations
    let rawReason: string;
    if (game.outcome === 'win') {
      rawReason = game.opponentResultReason?.trim().toLowerCase() || 'win';
    } else if (game.outcome === 'loss') {
      rawReason = game.userResultReason?.trim().toLowerCase() || 'loss';
    } else {
      rawReason =
        game.userResultReason?.trim().toLowerCase() ||
        game.opponentResultReason?.trim().toLowerCase() ||
        'draw';
    }
    if (rawReason === 'win' || rawReason === 'loss') {
      rawReason = 'other';
    }

    let termStat = terminationMap.get(rawReason);
    if (!termStat) {
      termStat = {
        reason: rawReason,
        label: formatResultReasonLabel(rawReason),
        count: 0,
        wins: 0,
        losses: 0,
        draws: 0,
      };
      terminationMap.set(rawReason, termStat);
    }
    termStat.count++;
    if (game.outcome === 'win') termStat.wins++;
    else if (game.outcome === 'loss') termStat.losses++;
    else termStat.draws++;

    // Opening extraction
    const needsPgnMeta =
      (!game.eco || !game.openingName || !game.openingUrl) && Boolean(game.pgn?.trim());
    const pgnMeta = needsPgnMeta ? extractPgnOpeningMeta(game.pgn) : {};
    const eco = (game.eco ?? pgnMeta.eco ?? '').trim().toUpperCase();
    const rawOpeningName = (game.openingName ?? pgnMeta.openingName ?? '').trim();
    const openingUrl = game.openingUrl ?? pgnMeta.openingUrl;

    if (eco || rawOpeningName) {
      const baseName = rawOpeningName ? normalizeBaseOpeningName(rawOpeningName) : eco;
      const key = `${eco}::${baseName.toLowerCase()}`;
      addOpeningEntry(openingsAll, key, eco, baseName, openingUrl, game.userColor, game.outcome);
      if (game.userColor === 'w') {
        addOpeningEntry(
          openingsWhite,
          key,
          eco,
          baseName,
          openingUrl,
          game.userColor,
          game.outcome,
        );
      } else {
        addOpeningEntry(
          openingsBlack,
          key,
          eco,
          baseName,
          openingUrl,
          game.userColor,
          game.outcome,
        );
      }
    }

    // Day of week (UTC)
    const dayIndex = new Date(game.endTime * 1000).getUTCDay();
    if (dayIndex >= 0 && dayIndex < 7) {
      recordOutcome(dayBuckets[dayIndex], game.outcome);
    }

    // Best win highlight
    if (game.outcome === 'win' && isFiniteNumber(game.opponentRating)) {
      if (
        !bestWinGame ||
        game.opponentRating > (bestWinGame.game.opponentRating ?? -Infinity) ||
        (game.opponentRating === bestWinGame.game.opponentRating &&
          game.endTime > bestWinGame.game.endTime)
      ) {
        bestWinGame = {
          game,
          openingName: rawOpeningName || undefined,
        };
      }
    }
  }

  ratingTrend.sort((a, b) => a.endTime - b.endTime);
  accTrend.sort((a, b) => a.endTime - b.endTime);

  const byTimeControl: TimeControlDetailStat[] = [];
  const accByTimeControl: Array<{ timeClass: TimeClass; games: number; avg: number }> = [];
  for (const tc of TIME_CLASSES) {
    const bucket = tcBuckets.get(tc)!;
    const wld = finalizeWld(bucket.wld);
    if (wld.games === 0) continue;
    const avgAccuracy = average(bucket.accuracies);
    byTimeControl.push({
      timeClass: tc,
      ...wld,
      avgUserRating: average(bucket.ratings),
      avgAccuracy,
      accuracyGames: bucket.accuracies.length,
    });
    if (avgAccuracy !== null && bucket.accuracies.length > 0) {
      accByTimeControl.push({
        timeClass: tc,
        games: bucket.accuracies.length,
        avg: avgAccuracy,
      });
    }
  }

  const byPhase: PhaseOutcomeStat[] = PHASES.map((phase) => {
    const bucket = phaseBuckets.get(phase)!;
    const wld = finalizeWld(bucket.decided);
    return {
      phase,
      ...wld,
      reachedGames: bucket.reached,
      reachedPct: gamesWithPhaseData > 0 ? (bucket.reached / gamesWithPhaseData) * 100 : 0,
      decidedPct: gamesWithPhaseData > 0 ? (wld.games / gamesWithPhaseData) * 100 : 0,
    };
  });
  const endgameReachRate = byPhase.find((p) => p.phase === 'endgame')?.reachedPct ?? 0;

  const terminations = Array.from(terminationMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label);
  });

  const dayOfWeek: DayOfWeekStat[] = DAY_LABELS.map((label, dayIndex) => ({
    dayIndex,
    label,
    ...finalizeWld(dayBuckets[dayIndex]),
  }));

  // Streaks
  const gamesAsc = [...games].sort((a, b) => a.endTime - b.endTime);
  let longestWinStreak = 0;
  let runningWinStreak = 0;
  let longestUnbeatenStreak = 0;
  let runningUnbeatenStreak = 0;

  for (const game of gamesAsc) {
    if (game.outcome === 'win') {
      runningWinStreak++;
      if (runningWinStreak > longestWinStreak) longestWinStreak = runningWinStreak;
    } else {
      runningWinStreak = 0;
    }

    if (game.outcome === 'win' || game.outcome === 'draw') {
      runningUnbeatenStreak++;
      if (runningUnbeatenStreak > longestUnbeatenStreak) {
        longestUnbeatenStreak = runningUnbeatenStreak;
      }
    } else {
      runningUnbeatenStreak = 0;
    }
  }

  let currentStreakType: GameOutcome | null = null;
  let currentStreakCount = 0;
  if (gamesAsc.length > 0) {
    currentStreakType = gamesAsc[gamesAsc.length - 1].outcome;
    for (let i = gamesAsc.length - 1; i >= 0; i--) {
      if (gamesAsc[i].outcome === currentStreakType) {
        currentStreakCount++;
      } else {
        break;
      }
    }
  }

  const bestWin: BestWinHighlight | null = bestWinGame
    ? {
        gameUrl: bestWinGame.game.gameUrl,
        opponentUsername: bestWinGame.game.opponentUsername,
        opponentRating: bestWinGame.game.opponentRating as number,
        userRating: bestWinGame.game.userRating,
        timeClass: bestWinGame.game.timeClass,
        endTime: bestWinGame.game.endTime,
        openingName: bestWinGame.openingName,
      }
    : null;

  // Brilliant insights (deduplicated per game for W/L/D counts)
  const brilliantGameOutcomes = new Map<string, GameOutcome>();
  const pieceCounts = new Map<PieceLetter, number>();
  const epLosses: number[] = [];
  let forcedMates = 0;

  for (const move of brilliants) {
    if (!brilliantGameOutcomes.has(move.gameUrl)) {
      brilliantGameOutcomes.set(move.gameUrl, move.outcome);
    }
    if (move.acceptedLineForcedMate) forcedMates++;
    if (isFiniteNumber(move.epLost)) epLosses.push(move.epLost);
    pieceCounts.set(move.sacrificedPiece, (pieceCounts.get(move.sacrificedPiece) ?? 0) + 1);
  }

  let winsInBrilliantGames = 0;
  let lossesInBrilliantGames = 0;
  let drawsInBrilliantGames = 0;
  for (const outcome of brilliantGameOutcomes.values()) {
    if (outcome === 'win') winsInBrilliantGames++;
    else if (outcome === 'loss') lossesInBrilliantGames++;
    else drawsInBrilliantGames++;
  }

  const byPiece = Array.from(pieceCounts.entries())
    .map(([piece, count]) => ({ piece, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.piece.localeCompare(b.piece);
    });

  return {
    username,
    profile,
    stats,
    overall: finalizeWld(overallWld),
    byColor: {
      white: finalizeWld(whiteWld),
      black: finalizeWld(blackWld),
    },
    byTimeControl,
    byPhase,
    avgGameMoves: gamesWithMoveCount > 0 ? totalMoveCount / gamesWithMoveCount : null,
    gamesWithPhaseData,
    endgameReachRate,
    chessComAccuracy: {
      gamesWithData: accAll.length,
      overall: average(accAll),
      asWhite: average(accWhite),
      asBlack: average(accBlack),
      byTimeControl: accByTimeControl,
      trend: accTrend,
    },
    ratingTrend,
    terminations,
    openings: finalizeOpenings(openingsAll),
    openingsAsWhite: finalizeOpenings(openingsWhite),
    openingsAsBlack: finalizeOpenings(openingsBlack),
    dayOfWeek,
    streaks: {
      currentStreakType,
      currentStreakCount,
      longestWinStreak,
      longestUnbeatenStreak,
    },
    bestWin,
    brilliantInsights: {
      total: brilliants.length,
      winsInBrilliantGames,
      lossesInBrilliantGames,
      drawsInBrilliantGames,
      forcedMates,
      avgEpLost: average(epLosses),
      byPiece,
    },
  };
}
