import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  BadgeCheck,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  ExternalLink,
  Flame,
  Gauge,
  Globe,
  Layers,
  Play,
  Puzzle,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_ENGINE_VARIANT,
  STOCKFISH_VARIANTS,
  type StockfishVariant,
} from '../config/brilliantConfig';
import type { PhaseAccuracyProgress } from '../engine/phaseAccuracyRunner';
import type {
  GamePhase,
  PhaseAccuracyStats,
  PlayerAccuracySummary,
  PlayerDetailsSnapshot,
  RatingModeStats,
  TimeClass,
} from '../types/chess';
import {
  formatDurationMs,
  formatPieceGlyph,
  formatPieceName,
  formatTimeClassLabel,
  formatUnixDate,
} from '../utils/formatters';
import {
  AccuracyRing,
  MoveQualityBar,
  TrendLineChart,
  WldStackedBar,
} from './PlayerDetailsCharts';

export interface PlayerDetailsPageProps {
  details: PlayerDetailsSnapshot;
  statsLoading?: boolean;
  statsError?: string | null;
  onRefreshStats?: () => void;
  engineVariant?: StockfishVariant;
  onEngineVariantChange?: (variant: StockfishVariant) => void;
  accuracySummary: PlayerAccuracySummary | null;
  accuracyProgress: PhaseAccuracyProgress | null;
  accuracyError?: string | null;
  totalAvailableGames: number;
  onRunAccuracyScan: (gameLimit: number, depth: number, engineVariant: StockfishVariant) => void;
  onCancelAccuracyScan: () => void;
  onNewSearch: () => void;
}

type OpeningFilter = 'all' | 'white' | 'black';

const MODE_ORDER: TimeClass[] = ['rapid', 'blitz', 'bullet', 'daily'];

const ENGINE_OPTIONS: StockfishVariant[] = ['lite', 'full'];

const DEPTH_OPTIONS = [
  { depth: 8, label: 'Fast', badge: 'D8' },
  { depth: 10, label: 'Balanced', badge: 'D10' },
  { depth: 12, label: 'Deep', badge: 'D12' },
] as const;

const PHASE_META: Record<
  GamePhase,
  {
    title: string;
    subtitle: string;
    accentBorder: string;
    iconBg: string;
  }
> = {
  opening: {
    title: 'Opening',
    subtitle: 'Structure, book play & early initiative',
    accentBorder: 'border-sky-500/20',
    iconBg: 'bg-sky-500/15 text-sky-300',
  },
  middlegame: {
    title: 'Middlegame',
    subtitle: 'Tactics, plans & piece coordination',
    accentBorder: 'border-teal-500/25',
    iconBg: 'bg-teal-500/15 text-teal-300',
  },
  endgame: {
    title: 'Endgame',
    subtitle: 'Technique, conversion & king activity',
    accentBorder: 'border-amber-500/20',
    iconBg: 'bg-amber-500/15 text-amber-300',
  },
};

function formatShortDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString('en-US');
}

function getAccuracyTextClass(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'text-slate-500';
  if (value >= 85) return 'text-teal-300';
  if (value >= 70) return 'text-sky-300';
  if (value >= 55) return 'text-amber-300';
  return 'text-rose-300';
}

function getTimeClassIcon(tc: TimeClass): React.ReactNode {
  switch (tc) {
    case 'bullet':
      return <Zap className="h-4 w-4 text-amber-300" />;
    case 'blitz':
      return <Flame className="h-4 w-4 text-orange-300" />;
    case 'rapid':
      return <Clock className="h-4 w-4 text-teal-300" />;
    case 'daily':
      return <Calendar className="h-4 w-4 text-sky-300" />;
  }
}

function getModeStats(
  stats: PlayerDetailsSnapshot['stats'],
  tc: TimeClass
): RatingModeStats | undefined {
  if (!stats) return undefined;
  return stats[tc];
}

function buildSampleOptions(totalAvailableGames: number): Array<{ value: number; label: string }> {
  if (totalAvailableGames <= 0) return [];
  const cap = Math.min(totalAvailableGames, 50);
  const options: Array<{ value: number; label: string }> = [];
  for (const preset of [5, 10, 20]) {
    if (totalAvailableGames >= preset) {
      options.push({ value: preset, label: String(preset) });
    }
  }
  if (!options.some((opt) => opt.value === cap)) {
    options.push({
      value: cap,
      label: totalAvailableGames <= 50 ? `All (${cap})` : `${cap}`,
    });
  } else if (totalAvailableGames <= 50) {
    const idx = options.findIndex((opt) => opt.value === cap);
    if (idx !== -1) {
      options[idx] = { value: cap, label: `All (${cap})` };
    }
  }
  return options;
}

function getOutcomeBadge(outcome: 'win' | 'loss' | 'draw', resultLabel?: string): React.ReactNode {
  const styles =
    outcome === 'win'
      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
      : outcome === 'loss'
      ? 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
      : 'bg-slate-700/50 text-slate-300 ring-slate-600/40';
  const text = outcome === 'win' ? 'WIN' : outcome === 'loss' ? 'LOSS' : 'DRAW';
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ring-1 ${styles}`}>
      {text}
      {resultLabel ? ` ${resultLabel}` : ''}
    </span>
  );
}

export const PlayerDetailsPage: React.FC<PlayerDetailsPageProps> = ({
  details,
  statsLoading = false,
  statsError = null,
  onRefreshStats,
  engineVariant = DEFAULT_ENGINE_VARIANT,
  onEngineVariantChange,
  accuracySummary,
  accuracyProgress,
  accuracyError = null,
  totalAvailableGames,
  onRunAccuracyScan,
  onCancelAccuracyScan,
  onNewSearch,
}) => {
  const sampleOptions = useMemo(
    () => buildSampleOptions(totalAvailableGames),
    [totalAvailableGames]
  );

  const [selectedLimit, setSelectedLimit] = useState<number>(() => {
    if (totalAvailableGames >= 10) return 10;
    if (totalAvailableGames > 0) return Math.min(totalAvailableGames, 50);
    return 10;
  });
  const [selectedDepth, setSelectedDepth] = useState<number>(10);
  const [selectedVariant, setSelectedVariant] = useState<StockfishVariant>(engineVariant);
  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>('all');
  const [showGameBreakdown, setShowGameBreakdown] = useState<boolean>(true);

  const handleSelectVariant = (variant: StockfishVariant) => {
    setSelectedVariant(variant);
    onEngineVariantChange?.(variant);
  };

  const effectiveLimit = useMemo(() => {
    if (sampleOptions.length === 0) return 0;
    if (sampleOptions.some((o) => o.value === selectedLimit)) return selectedLimit;
    return sampleOptions[0].value;
  }, [sampleOptions, selectedLimit]);

  const availableRatingTrendSpeeds = useMemo(() => {
    const present = new Set<TimeClass>();
    for (const point of details.ratingTrend) {
      present.add(point.timeClass);
    }
    return MODE_ORDER.filter((tc) => present.has(tc));
  }, [details.ratingTrend]);

  const [selectedTrendSpeed, setSelectedTrendSpeed] = useState<TimeClass | 'all'>(() => {
    return availableRatingTrendSpeeds.length === 1 ? availableRatingTrendSpeeds[0] : 'all';
  });

  const effectiveTrendSpeed: TimeClass | 'all' = useMemo(() => {
    if (selectedTrendSpeed === 'all') {
      return availableRatingTrendSpeeds.length === 1 ? availableRatingTrendSpeeds[0] : 'all';
    }
    if (availableRatingTrendSpeeds.includes(selectedTrendSpeed)) return selectedTrendSpeed;
    return availableRatingTrendSpeeds[0] ?? 'all';
  }, [selectedTrendSpeed, availableRatingTrendSpeeds]);

  const filteredRatingPoints = useMemo(() => {
    const sorted = [...details.ratingTrend].sort((a, b) => a.endTime - b.endTime);
    const list =
      effectiveTrendSpeed === 'all'
        ? sorted
        : sorted.filter((p) => p.timeClass === effectiveTrendSpeed);
    return list.map((p) => ({
      label: formatShortDate(p.endTime),
      value: p.rating,
      meta: `${formatTimeClassLabel(p.timeClass)} vs ${p.opponentUsername} (${p.outcome.toUpperCase()})`,
    }));
  }, [details.ratingTrend, effectiveTrendSpeed]);

  const chessComTrendPoints = useMemo(() => {
    return [...details.chessComAccuracy.trend]
      .sort((a, b) => a.endTime - b.endTime)
      .map((p) => ({
        label: formatShortDate(p.endTime),
        value: p.accuracy,
        meta: `${formatTimeClassLabel(p.timeClass)} vs ${p.opponentUsername}`,
      }));
  }, [details.chessComAccuracy.trend]);

  const activeOpenings = useMemo(() => {
    if (openingFilter === 'white') return details.openingsAsWhite;
    if (openingFilter === 'black') return details.openingsAsBlack;
    return details.openings;
  }, [details.openings, details.openingsAsWhite, details.openingsAsBlack, openingFilter]);

  const isScanning = accuracyProgress?.status === 'running';
  const scanPercent = useMemo(() => {
    if (!accuracyProgress || !isScanning) return 0;
    if (accuracyProgress.totalMoves > 0) {
      return Math.min(
        100,
        Math.round((accuracyProgress.completedMoves / accuracyProgress.totalMoves) * 100)
      );
    }
    if (accuracyProgress.totalGames > 0) {
      return Math.min(
        100,
        Math.round((accuracyProgress.completedGames / accuracyProgress.totalGames) * 100)
      );
    }
    return 0;
  }, [accuracyProgress, isScanning]);

  const maxTerminationCount = Math.max(1, ...details.terminations.map((t) => t.count));
  const maxDayGames = Math.max(1, ...details.dayOfWeek.map((d) => d.games));
  const initials = details.username.slice(0, 2).toUpperCase();
  const profile = details.profile;
  const stats = details.stats;

  const hasPuzzlePills =
    (stats?.puzzlesBest !== null && stats?.puzzlesBest !== undefined) ||
    (stats?.puzzleRushBest !== null && stats?.puzzleRushBest !== undefined);

  const phaseOrder: GamePhase[] = ['opening', 'middlegame', 'endgame'];
  const getPhaseAccuracy = (phase: GamePhase): PhaseAccuracyStats | null => {
    if (!accuracySummary) return null;
    return accuracySummary[phase];
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
      {/* Top Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onNewSearch}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          New Analysis
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {details.overall.games > 0 && (
            <span className="rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-400">
              Snapshot of <strong className="text-slate-200">{details.overall.games}</strong> analyzed games
            </span>
          )}
          <a
            href={profile.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-teal-300 transition hover:border-teal-500/40 hover:bg-slate-800"
          >
            Chess.com Profile
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* 1. Player Identity & Ratings Hero */}
      <section className="relative mb-8 overflow-hidden rounded-3xl border border-teal-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/30 p-6 shadow-2xl sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {profile.avatar ? (
              <img
                src={profile.avatar}
                alt={`${details.username} avatar`}
                className="h-20 w-20 shrink-0 rounded-2xl border border-slate-700/80 bg-slate-950 object-cover shadow-lg"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-500/15 font-display text-2xl font-bold text-teal-300 shadow-lg">
                {initials}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {profile.title && (
                  <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-extrabold text-amber-300 ring-1 ring-amber-500/30">
                    {profile.title}
                  </span>
                )}
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-50 sm:text-3xl">
                  {details.username}
                </h1>
                {profile.verified && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300 ring-1 ring-sky-500/30"
                    title="Verified account"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Verified
                  </span>
                )}
                {profile.isStreamer && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300 ring-1 ring-purple-500/30">
                    <Radio className="h-3 w-3" />
                    Streamer
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
                {profile.name && <span className="font-medium text-slate-200">{profile.name}</span>}
                {profile.countryCode && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                    <Globe className="h-3 w-3 text-slate-400" />
                    {profile.countryCode.toUpperCase()}
                  </span>
                )}
                {profile.league && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-teal-300 ring-1 ring-teal-500/25">
                    <ShieldCheck className="h-3 w-3" />
                    {profile.league} League
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {profile.joined && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-500" />
                    Joined {formatUnixDate(profile.joined)}
                  </span>
                )}
                {profile.lastOnline && (
                  <span className="inline-flex items-center gap-1">
                    <Activity className="h-3.5 w-3.5 text-slate-500" />
                    Last online {formatUnixDate(profile.lastOnline)}
                  </span>
                )}
                {typeof profile.followers === 'number' && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-slate-500" />
                    <strong className="font-mono text-slate-200">
                      {formatCompactNumber(profile.followers)}
                    </strong>{' '}
                    followers
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            {hasPuzzlePills && (
              <>
                {typeof stats?.puzzlesBest === 'number' && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-300">
                    <Puzzle className="h-3.5 w-3.5 text-teal-300" />
                    Puzzles Best:{' '}
                    <strong className="font-mono text-slate-100">{stats.puzzlesBest}</strong>
                  </span>
                )}
                {typeof stats?.puzzleRushBest === 'number' && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-300">
                    <Zap className="h-3.5 w-3.5 text-amber-300" />
                    Rush Best:{' '}
                    <strong className="font-mono text-slate-100">{stats.puzzleRushBest}</strong>
                  </span>
                )}
              </>
            )}

            {onRefreshStats && (
              <button
                type="button"
                onClick={onRefreshStats}
                disabled={statsLoading}
                aria-label="Refresh Chess.com stats"
                title="Refresh Chess.com stats"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-teal-500/40 hover:text-teal-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
                {statsLoading ? 'Refreshing…' : 'Refresh Stats'}
              </button>
            )}
          </div>
        </div>

        {/* Ratings Error Banner */}
        {statsError && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>Could not load full Chess.com ratings: {statsError}</span>
            {onRefreshStats && (
              <button
                type="button"
                onClick={onRefreshStats}
                className="font-semibold text-amber-100 underline underline-offset-2 hover:text-white"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Ratings Grid */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MODE_ORDER.map((mode) => {
            if (statsLoading && !stats) {
              return (
                <div
                  key={mode}
                  className="animate-pulse rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <div className="h-4 w-20 rounded bg-slate-800" />
                  <div className="mt-3 h-8 w-24 rounded bg-slate-800" />
                  <div className="mt-2 h-3 w-32 rounded bg-slate-800/80" />
                  <div className="mt-4 h-2.5 w-full rounded-full bg-slate-800" />
                </div>
              );
            }

            const modeStats = getModeStats(stats, mode);
            const hasRating = modeStats && modeStats.current !== null;
            const totalCareer = modeStats
              ? modeStats.wins + modeStats.losses + modeStats.draws
              : 0;

            return (
              <div
                key={mode}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/75 p-4 transition hover:border-slate-700"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {getTimeClassIcon(mode)}
                      {formatTimeClassLabel(mode)}
                    </span>
                    {totalCareer > 0 && (
                      <span className="font-mono text-[11px] text-slate-500">
                        {totalCareer.toLocaleString('en-US')}g
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="font-display text-3xl font-extrabold text-slate-50">
                      {hasRating ? modeStats.current : '—'}
                    </span>
                    {modeStats?.best !== null && modeStats?.best !== undefined && (
                      <span className="font-mono text-xs text-teal-300">
                        Peak {modeStats.best}
                      </span>
                    )}
                  </div>

                  <div className="mt-1 min-h-[16px] text-[11px] text-slate-500">
                    {modeStats?.bestDate
                      ? `Peak reached ${formatUnixDate(modeStats.bestDate)}`
                      : hasRating
                      ? 'Official live rating'
                      : 'No rated games recorded'}
                  </div>
                </div>

                {modeStats && totalCareer > 0 && (
                  <div className="mt-4">
                    <WldStackedBar
                      wins={modeStats.wins}
                      draws={modeStats.draws}
                      losses={modeStats.losses}
                      heightClass="h-2"
                      showLegend={true}
                      compact={true}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Accuracy & Game Phases (Hero Analytics Section) */}
      <section className="mb-8 rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-teal-300 ring-1 ring-teal-500/20">
              <Gauge className="h-3.5 w-3.5" />
              Stockfish Accuracy Engine
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold text-slate-100">
              Accuracy & Game Phases
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Measure Opening, Middlegame, and Endgame precision using move-by-move centipawn loss.
            </p>
          </div>

          {/* Scan Controls */}
          <div className="flex w-full max-w-full flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/75 p-2.5 sm:p-3 lg:w-auto">
            {/* Sample size pills */}
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-900 p-1" role="group" aria-label="Sample game count">
              {sampleOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSelectedLimit(opt.value)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold transition disabled:opacity-50 ${
                    effectiveLimit === opt.value
                      ? 'bg-teal-400 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {sampleOptions.length === 0 && (
                <span className="px-2.5 py-1 text-xs text-slate-500">0 games</span>
              )}
            </div>

            {/* Depth selector */}
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-900 p-1" role="group" aria-label="Analysis depth">
              {DEPTH_OPTIONS.map((opt) => (
                <button
                  key={opt.depth}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSelectedDepth(opt.depth)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                    selectedDepth === opt.depth
                      ? 'bg-slate-700 text-teal-200 ring-1 ring-teal-500/40'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {opt.label} <span className="font-mono text-[10px] opacity-80">{opt.badge}</span>
                </button>
              ))}
            </div>

            {/* Engine variant selector */}
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-900 p-1" role="group" aria-label="Stockfish engine">
              {ENGINE_OPTIONS.map((variant) => {
                const meta = STOCKFISH_VARIANTS[variant];
                const active = selectedVariant === variant;
                return (
                  <button
                    key={variant}
                    type="button"
                    disabled={isScanning}
                    aria-pressed={active}
                    onClick={() => handleSelectVariant(variant)}
                    title={meta.description}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                      active
                        ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/50'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {meta.label}{' '}
                    <span className="font-mono text-[10px] opacity-75">{meta.sizeLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Run / Cancel Buttons */}
            {isScanning ? (
              <button
                type="button"
                onClick={onCancelAccuracyScan}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={effectiveLimit <= 0}
                onClick={() => onRunAccuracyScan(effectiveLimit, selectedDepth, selectedVariant)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-teal-500/20 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {accuracySummary ? 'Re-run' : 'Analyze Accuracy'}
              </button>
            )}
          </div>
        </div>

        {/* Accuracy Error */}
        {accuracyError && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            Accuracy scan failed: {accuracyError}
          </div>
        )}

        {/* Active Progress Panel */}
        {isScanning && accuracyProgress && (
          <div className="mt-5 rounded-2xl border border-teal-500/30 bg-slate-950/85 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-teal-300">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Scanning games ({accuracyProgress.completedGames}/{accuracyProgress.totalGames})
                </span>
                <span className="font-mono text-slate-300">
                  Moves: {accuracyProgress.completedMoves}/{accuracyProgress.totalMoves}
                </span>
                {accuracyProgress.cachedHits > 0 && (
                  <span className="rounded-full bg-teal-500/15 px-2 py-0.5 font-mono text-[11px] text-teal-300">
                    {accuracyProgress.cachedHits} cached
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 font-mono text-slate-400">
                <span>Elapsed {formatDurationMs(accuracyProgress.elapsedMs)}</span>
                <span>ETA {formatDurationMs(accuracyProgress.etaMs)}</span>
              </div>
            </div>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-teal-300 transition-all duration-300"
                style={{ width: `${Math.max(3, scanPercent)}%` }}
              />
            </div>

            {accuracyProgress.currentGameLabel && (
              <div className="mt-2 truncate font-mono text-[11px] text-slate-500">
                Current: {accuracyProgress.currentGameLabel}
              </div>
            )}
          </div>
        )}

        {accuracyProgress?.status === 'cancelled' && !isScanning && (
          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-2.5 text-xs text-slate-300">
            Accuracy scan cancelled. Any completed games are cached for your next run.
          </div>
        )}

        {/* 3 Phase Cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {phaseOrder.map((phase) => {
            const meta = PHASE_META[phase];
            const outcomeStat = details.byPhase.find((p) => p.phase === phase);
            const accStat = getPhaseAccuracy(phase);
            const hasStockfishPhase = accStat !== null && accStat.moves > 0 && accStat.accuracy !== null;

            return (
              <div
                key={phase}
                data-testid={`phase-card-${phase}`}
                className={`flex flex-col rounded-2xl border bg-slate-950/70 p-5 ${meta.accentBorder}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-100">{meta.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{meta.subtitle}</p>
                  </div>
                  <span className={`rounded-xl px-2 py-1 font-mono text-[11px] font-semibold ${meta.iconBg}`}>
                    {outcomeStat ? `${Math.round(outcomeStat.reachedPct)}% reach` : '—'}
                  </span>
                </div>

                <div className="my-5 flex items-center justify-center">
                  {hasStockfishPhase ? (
                    <AccuracyRing
                      size={112}
                      strokeWidth={9}
                      value={accStat.accuracy}
                      label={`${meta.title} Accuracy`}
                      subtitle={`${accStat.moves} moves analyzed`}
                    />
                  ) : (
                    <div className="flex h-[132px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-4 text-center">
                      <AccuracyRing size={64} strokeWidth={6} value={null} />
                      <span className="mt-2 text-xs font-medium text-slate-400">
                        {accuracySummary ? 'No moves in this phase' : 'Run scan for accuracy'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Games Decided */}
                <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-400">Games Decided</span>
                    <span className="font-mono font-semibold text-slate-200">
                      {outcomeStat ? `${outcomeStat.games} (${Math.round(outcomeStat.decidedPct)}%)` : '0'}
                    </span>
                  </div>
                  {outcomeStat ? (
                    <WldStackedBar
                      wins={outcomeStat.wins}
                      draws={outcomeStat.draws}
                      losses={outcomeStat.losses}
                      heightClass="h-2"
                      showLegend={true}
                      compact={true}
                    />
                  ) : (
                    <div className="h-2 w-full rounded-full bg-slate-800" />
                  )}
                </div>

                {/* Stockfish Phase Metrics */}
                {accStat && accStat.moves > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 px-2 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Avg CPL</div>
                      <div className="mt-0.5 font-mono text-xs font-bold text-slate-200">
                        {accStat.avgCpLoss.toFixed(0)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 px-2 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Mistakes</div>
                      <div className="mt-0.5 font-mono text-xs font-bold text-orange-300">
                        {accStat.mistakes}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 px-2 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Blunders</div>
                      <div className="mt-0.5 font-mono text-xs font-bold text-rose-300">
                        {accStat.blunders}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Completed Stockfish Summary */}
        {accuracySummary && (
          <div className="mt-6 space-y-5 rounded-2xl border border-teal-500/20 bg-slate-950/75 p-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-5">
                <AccuracyRing
                  size={104}
                  strokeWidth={9}
                  value={accuracySummary.overall.accuracy}
                  label="Overall Stockfish"
                  subtitle={`${
                    STOCKFISH_VARIANTS[accuracySummary.engineVariant ?? DEFAULT_ENGINE_VARIANT]
                      .label
                  } · Depth ${accuracySummary.depth}`}
                />
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-slate-100">
                    Batch Summary
                  </h3>
                  <p className="text-xs text-slate-400">
                    {accuracySummary.gamesAnalyzed} games analyzed ({accuracySummary.cachedGames} cached) in{' '}
                    {formatDurationMs(accuracySummary.elapsedMs)} · Stockfish 19{' '}
                    {
                      STOCKFISH_VARIANTS[accuracySummary.engineVariant ?? DEFAULT_ENGINE_VARIANT]
                        .label
                    }
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 font-mono text-xs">
                    <span className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
                      Avg CP Loss:{' '}
                      <strong className="text-teal-300">
                        {accuracySummary.overall.avgCpLoss.toFixed(1)}
                      </strong>
                    </span>
                    <span className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
                      Moves:{' '}
                      <strong className="text-slate-100">{accuracySummary.overall.moves}</strong>
                    </span>
                    <span className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
                      Best:{' '}
                      <strong className="text-teal-300">{accuracySummary.overall.best}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {accuracySummary.byTimeControl.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {accuracySummary.byTimeControl.map((tc) => (
                    <div
                      key={tc.timeClass}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-center"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {formatTimeClassLabel(tc.timeClass)}
                      </div>
                      <div className={`font-mono text-sm font-bold ${getAccuracyTextClass(tc.accuracy)}`}>
                        {tc.accuracy !== null ? `${tc.accuracy.toFixed(1)}%` : '—'}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">{tc.games}g</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Move Quality Distribution */}
            <div className="border-t border-slate-800/80 pt-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Move Quality Distribution
                </h4>
              </div>
              <MoveQualityBar counts={accuracySummary.moveQuality} />
            </div>

            {/* Per-Game Breakdown Table */}
            {accuracySummary.games.length > 0 && (
              <div className="border-t border-slate-800/80 pt-4">
                <button
                  type="button"
                  onClick={() => setShowGameBreakdown((prev) => !prev)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Per-Game Accuracy Breakdown ({accuracySummary.games.length})
                  </span>
                  {showGameBreakdown ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showGameBreakdown && (
                  <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-800">
                    <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-slate-900 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Opponent</th>
                          <th className="px-3 py-2.5">Result</th>
                          <th className="px-3 py-2.5">Opening</th>
                          <th className="px-3 py-2.5 text-right">Overall</th>
                          <th className="px-3 py-2.5 text-right">Opening</th>
                          <th className="px-3 py-2.5 text-right">Middle</th>
                          <th className="px-3 py-2.5 text-right">Endgame</th>
                          <th className="px-3 py-2.5 text-right">Chess.com</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/60">
                        {accuracySummary.games.map((g) => (
                          <tr
                            key={g.cacheKey}
                            className="transition hover:bg-slate-900/70"
                          >
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-400">
                              {formatShortDate(g.endTime)}
                            </td>
                            <td className="px-3 py-2.5">
                              <a
                                href={g.gameUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-slate-200 hover:text-teal-300"
                              >
                                {g.opponentUsername}
                                {g.opponentRating ? (
                                  <span className="font-mono text-[11px] font-normal text-slate-500">
                                    ({g.opponentRating})
                                  </span>
                                ) : null}
                              </a>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              {getOutcomeBadge(g.outcome)}
                            </td>
                            <td className="max-w-[180px] truncate px-3 py-2.5 text-slate-400" title={g.openingName}>
                              {g.openingName ?? '—'}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono font-bold ${getAccuracyTextClass(g.overall.accuracy)}`}>
                              {g.overall.accuracy !== null ? `${g.overall.accuracy.toFixed(1)}%` : '—'}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono ${getAccuracyTextClass(g.opening.accuracy)}`}>
                              {g.opening.accuracy !== null ? `${g.opening.accuracy.toFixed(1)}%` : '—'}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono ${getAccuracyTextClass(g.middlegame.accuracy)}`}>
                              {g.middlegame.accuracy !== null ? `${g.middlegame.accuracy.toFixed(1)}%` : '—'}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono ${getAccuracyTextClass(g.endgame.accuracy)}`}>
                              {g.endgame.accuracy !== null ? `${g.endgame.accuracy.toFixed(1)}%` : '—'}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono ${getAccuracyTextClass(g.chessComAccuracy)}`}>
                              {g.chessComAccuracy !== null ? `${g.chessComAccuracy.toFixed(1)}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Chess.com Official Accuracy Card */}
        {details.chessComAccuracy.gamesWithData > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-5 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-100">
                    Chess.com Official Accuracy
                  </h3>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                    Reviewed
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Based on {details.chessComAccuracy.gamesWithData} Chess.com-reviewed{' '}
                  {details.chessComAccuracy.gamesWithData === 1 ? 'game' : 'games'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <AccuracyRing
                  size={88}
                  strokeWidth={7}
                  value={details.chessComAccuracy.overall}
                  label="Overall"
                />
                <div className="grid flex-1 grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">As White</div>
                    <div className={`mt-0.5 font-mono text-lg font-bold ${getAccuracyTextClass(details.chessComAccuracy.asWhite)}`}>
                      {details.chessComAccuracy.asWhite !== null
                        ? `${details.chessComAccuracy.asWhite.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">As Black</div>
                    <div className={`mt-0.5 font-mono text-lg font-bold ${getAccuracyTextClass(details.chessComAccuracy.asBlack)}`}>
                      {details.chessComAccuracy.asBlack !== null
                        ? `${details.chessComAccuracy.asBlack.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {details.chessComAccuracy.byTimeControl.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {details.chessComAccuracy.byTimeControl.map((tc) => (
                    <span
                      key={tc.timeClass}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs text-slate-300"
                    >
                      {formatTimeClassLabel(tc.timeClass)}:
                      <strong className={`font-mono ${getAccuracyTextClass(tc.avg)}`}>
                        {tc.avg.toFixed(1)}%
                      </strong>
                      <span className="font-mono text-[10px] text-slate-500">({tc.games})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Accuracy Over Time
              </div>
              <TrendLineChart
                points={chessComTrendPoints}
                unit="%"
                strokeColor="#38bdf8"
                height={176}
                ariaLabel="Chess.com accuracy over time"
                emptyMessage="Need reviewed games with timestamps to plot accuracy trend"
              />
            </div>
          </div>
        )}
      </section>

      {/* 3. Performance & Results Grid */}
      <section className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Overall W/L/D + White vs Black */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-100">
                Overall Results & Color Split
              </h2>
              <p className="text-xs text-slate-400">
                Win, draw, and loss record across the analyzed batch
              </p>
            </div>
            <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-teal-300">
              {Math.round(details.overall.winRate)}% WR
            </span>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-2.5 flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                All Games ({details.overall.games})
              </span>
              <span className="font-mono text-sm font-bold text-slate-100">
                {details.overall.wins}W – {details.overall.draws}D – {details.overall.losses}L
              </span>
            </div>
            <WldStackedBar
              wins={details.overall.wins}
              draws={details.overall.draws}
              losses={details.overall.losses}
              heightClass="h-3.5"
              showLegend={true}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <span className="h-3 w-3 rounded-sm border border-slate-400 bg-slate-100" />
                  As White ({details.byColor.white.games})
                </span>
                <span className="font-mono text-xs font-bold text-emerald-300">
                  {Math.round(details.byColor.white.winRate)}%
                </span>
              </div>
              <WldStackedBar
                wins={details.byColor.white.wins}
                draws={details.byColor.white.draws}
                losses={details.byColor.white.losses}
                heightClass="h-2.5"
                showLegend={true}
                compact={true}
              />
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <span className="h-3 w-3 rounded-sm border border-slate-600 bg-slate-900" />
                  As Black ({details.byColor.black.games})
                </span>
                <span className="font-mono text-xs font-bold text-emerald-300">
                  {Math.round(details.byColor.black.winRate)}%
                </span>
              </div>
              <WldStackedBar
                wins={details.byColor.black.wins}
                draws={details.byColor.black.draws}
                losses={details.byColor.black.losses}
                heightClass="h-2.5"
                showLegend={true}
                compact={true}
              />
            </div>
          </div>
        </div>

        {/* By Time Control Breakdown */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
          <div className="mb-4">
            <h2 className="font-display text-lg font-bold text-slate-100">
              By Time Control
            </h2>
            <p className="text-xs text-slate-400">
              Games, average rating, win rate, and official accuracy
            </p>
          </div>

          {details.byTimeControl.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
              No time control breakdown available
            </div>
          ) : (
            <div className="space-y-3">
              {details.byTimeControl.map((tc) => (
                <div
                  key={tc.timeClass}
                  className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {getTimeClassIcon(tc.timeClass)}
                      <span className="text-sm font-semibold text-slate-100">
                        {formatTimeClassLabel(tc.timeClass)}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {tc.games}g
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      {tc.avgUserRating !== null && (
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-slate-300">
                          Avg {Math.round(tc.avgUserRating)}
                        </span>
                      )}
                      {tc.avgAccuracy !== null && (
                        <span className={`rounded-md bg-slate-900 px-2 py-0.5 font-semibold ${getAccuracyTextClass(tc.avgAccuracy)}`}>
                          {tc.avgAccuracy.toFixed(1)}% acc
                        </span>
                      )}
                      <span className="rounded-md bg-teal-500/15 px-2 py-0.5 font-bold text-teal-300">
                        {Math.round(tc.winRate)}% WR
                      </span>
                    </div>
                  </div>
                  <WldStackedBar
                    wins={tc.wins}
                    draws={tc.draws}
                    losses={tc.losses}
                    heightClass="h-2"
                    showLegend={true}
                    compact={true}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Rating Trend */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-100">
                <TrendingUp className="h-4 w-4 text-teal-300" />
                Rating Trend
              </h2>
              <p className="text-xs text-slate-400">
                Historical rating movement across analyzed games
              </p>
            </div>

            {availableRatingTrendSpeeds.length > 1 && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-950/80 p-1">
                <button
                  type="button"
                  onClick={() => setSelectedTrendSpeed('all')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    effectiveTrendSpeed === 'all'
                      ? 'bg-teal-400 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All
                </button>
                {availableRatingTrendSpeeds.map((tc) => (
                  <button
                    key={tc}
                    type="button"
                    onClick={() => setSelectedTrendSpeed(tc)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      effectiveTrendSpeed === tc
                        ? 'bg-teal-400 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {formatTimeClassLabel(tc)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <TrendLineChart
            points={filteredRatingPoints}
            unit=""
            strokeColor="#2dd4bf"
            height={186}
            ariaLabel="Rating trend chart"
            emptyMessage="No rating points recorded for this selection"
          />
        </div>

        {/* How Games End */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-100">
              <Target className="h-4 w-4 text-teal-300" />
              How Games End
            </h2>
            <p className="text-xs text-slate-400">
              Checkmate, resignation, timeout, and draw terminations
            </p>
          </div>

          {details.terminations.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
              No termination data available
            </div>
          ) : (
            <div className="space-y-3">
              {details.terminations.map((term) => {
                const widthPct = Math.max(6, (term.count / maxTerminationCount) * 100);
                const sharePct =
                  details.overall.games > 0
                    ? Math.round((term.count / details.overall.games) * 100)
                    : 0;
                const wPct = term.count > 0 ? (term.wins / term.count) * 100 : 0;
                const dPct = term.count > 0 ? (term.draws / term.count) * 100 : 0;
                const lPct = term.count > 0 ? (term.losses / term.count) * 100 : 0;

                return (
                  <div key={term.reason} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-200">{term.label}</span>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-emerald-300">{term.wins}W</span>
                        <span className="text-slate-400">{term.draws}D</span>
                        <span className="text-rose-300">{term.losses}L</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                          {term.count} ({sharePct}%)
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/90">
                      <div
                        className="flex h-full overflow-hidden rounded-full transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      >
                        {term.wins > 0 && (
                          <div className="h-full bg-emerald-400" style={{ width: `${wPct}%` }} />
                        )}
                        {term.draws > 0 && (
                          <div className="h-full bg-slate-500" style={{ width: `${dPct}%` }} />
                        )}
                        {term.losses > 0 && (
                          <div className="h-full bg-rose-400" style={{ width: `${lPct}%` }} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. Openings, Streaks & Patterns Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Top Openings */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-100">
                <BookOpen className="h-4 w-4 text-teal-300" />
                Top Openings
              </h2>
              <p className="text-xs text-slate-400">
                Most frequently played lines and win rates by color
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-950/80 p-1" role="tablist" aria-label="Opening color filter">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'white', label: 'As White' },
                  { id: 'black', label: 'As Black' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={openingFilter === tab.id}
                  onClick={() => setOpeningFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    openingFilter === tab.id
                      ? 'bg-teal-400 text-slate-950'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeOpenings.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
              No opening data found for this filter
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeOpenings.slice(0, 8).map((op) => (
                <div
                  key={`${openingFilter}-${op.key}`}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/65 p-3 transition hover:border-slate-700"
                >
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                        {op.eco || '—'}
                      </span>
                      {op.url ? (
                        <a
                          href={op.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-xs font-semibold text-slate-100 hover:text-teal-300"
                          title={op.name}
                        >
                          {op.name}
                        </a>
                      ) : (
                        <span className="truncate text-xs font-semibold text-slate-100" title={op.name}>
                          {op.name}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 font-mono text-xs">
                      <span className="text-slate-400">{op.games}g</span>
                      <span className="font-bold text-emerald-300">
                        {Math.round(op.winRate)}%
                      </span>
                    </div>
                  </div>

                  <WldStackedBar
                    wins={op.wins}
                    draws={op.draws}
                    losses={op.losses}
                    heightClass="h-1.5"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Highlights & Insights */}
        <div className="space-y-4 lg:col-span-5">
          {/* Best Win */}
          <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-slate-900 to-amber-950/15 p-5 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Trophy className="h-4 w-4" />
                Best Win
              </span>
              {details.bestWin && (
                <span className="rounded-full bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  {formatTimeClassLabel(details.bestWin.timeClass)}
                </span>
              )}
            </div>

            {details.bestWin ? (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <a
                    href={details.bestWin.gameUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-display text-lg font-bold text-slate-50 hover:text-amber-200"
                  >
                    vs {details.bestWin.opponentUsername}
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                  <span className="font-mono text-xl font-extrabold text-amber-300">
                    {details.bestWin.opponentRating}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span>{formatUnixDate(details.bestWin.endTime)}</span>
                  {details.bestWin.openingName && (
                    <span className="truncate text-slate-300">{details.bestWin.openingName}</span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No rated wins recorded in this batch.</p>
            )}
          </div>

          {/* Streaks & Game Length */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Award className="h-3.5 w-3.5 text-teal-300" />
                Streaks
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Current</span>
                  <span className="font-mono font-bold text-slate-100">
                    {details.streaks.currentStreakType
                      ? `${details.streaks.currentStreakCount}${details.streaks.currentStreakType[0].toUpperCase()}`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Best Win</span>
                  <span className="font-mono font-bold text-emerald-300">
                    {details.streaks.longestWinStreak}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Unbeaten</span>
                  <span className="font-mono font-bold text-teal-300">
                    {details.streaks.longestUnbeatenStreak}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5 text-sky-300" />
                Game Length
              </div>
              <div className="mt-2.5 space-y-2">
                <div>
                  <div className="font-display text-2xl font-extrabold text-slate-100">
                    {details.avgGameMoves !== null ? details.avgGameMoves.toFixed(1) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">Avg moves / game</div>
                </div>
                <div className="flex items-center justify-between border-t border-slate-800 pt-2 text-xs">
                  <span className="text-slate-400">Endgame reach</span>
                  <span className="font-mono font-bold text-amber-300">
                    {Math.round(details.endgameReachRate)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Brilliant Move Insights */}
          <div className="rounded-2xl border border-teal-500/20 bg-slate-900/75 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-300">
                <Sparkles className="h-3.5 w-3.5" />
                Brilliant Move Insights
              </span>
              <span className="rounded-md bg-teal-500/15 px-2 py-0.5 font-mono text-xs font-bold text-teal-300">
                {details.brilliantInsights.total} !!
              </span>
            </div>

            <div className="space-y-3">
              <WldStackedBar
                wins={details.brilliantInsights.winsInBrilliantGames}
                draws={details.brilliantInsights.drawsInBrilliantGames}
                losses={details.brilliantInsights.lossesInBrilliantGames}
                heightClass="h-2"
                showLegend={true}
                compact={true}
              />

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                    <Crosshair className="h-3 w-3" />
                    Forced Mates
                  </span>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-100">
                    {details.brilliantInsights.forcedMates}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">
                    Avg EP Lost
                  </span>
                  <div className="mt-0.5 font-mono text-sm font-bold text-teal-300">
                    {details.brilliantInsights.avgEpLost !== null
                      ? details.brilliantInsights.avgEpLost.toFixed(3)
                      : '—'}
                  </div>
                </div>
              </div>

              {details.brilliantInsights.byPiece.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {details.brilliantInsights.byPiece.map((item) => (
                    <span
                      key={item.piece}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-950/80 px-2.5 py-0.5 text-[11px] text-slate-200"
                    >
                      <span className="text-teal-300">{formatPieceGlyph(item.piece)}</span>
                      <span>{formatPieceName(item.piece)}</span>
                      <span className="font-mono font-bold text-slate-400">{item.count}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Activity by Day of Week */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Activity by Day of Week
              </span>
            </div>

            <div className="grid h-28 grid-cols-7 items-end gap-2 pt-3">
              {details.dayOfWeek.map((day) => {
                const heightPct =
                  day.games > 0 ? Math.max(14, (day.games / maxDayGames) * 100) : 6;
                return (
                  <div
                    key={day.dayIndex}
                    className="group flex h-full flex-col items-center justify-end gap-1"
                    title={`${day.label}: ${day.games} games (${Math.round(day.winRate)}% win rate)`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">
                      {day.games > 0 ? day.games : ''}
                    </span>
                    <div className="flex h-16 w-full items-end justify-center rounded-md bg-slate-950/70 p-0.5">
                      <div
                        className={`w-full rounded-sm transition-all duration-500 ${
                          day.games > 0
                            ? 'bg-gradient-to-t from-teal-600 to-teal-300 group-hover:from-teal-500 group-hover:to-teal-200'
                            : 'bg-slate-800'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] font-medium text-slate-400">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
