import React, { useEffect, useState } from 'react';
import { Pause, Play, Square, Sparkles } from 'lucide-react';
import {
  DEFAULT_ENGINE_VARIANT,
  STOCKFISH_VARIANTS,
  type StockfishVariant,
} from '../config/brilliantConfig';
import type { AnalysisProgressSnapshot } from '../engine/analysisRunner';
import type { BrilliantMove, PlayerProfile } from '../types/chess';
import {
  formatDurationMs,
  formatMoveNotation,
  formatTimeClassLabel,
  formatUnixDate,
} from '../utils/formatters';

interface ProgressPageProps {
  username: string;
  profile: PlayerProfile | null;
  engineVariant?: StockfishVariant;
  phase: 'fetching' | 'analyzing';
  fetchStatusText: string;
  progress: AnalysisProgressSnapshot;
  liveBrilliants: BrilliantMove[];
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export const ProgressPage: React.FC<ProgressPageProps> = ({
  username,
  profile,
  engineVariant = DEFAULT_ENGINE_VARIANT,
  phase,
  fetchStatusText,
  progress,
  liveBrilliants,
  onPause,
  onResume,
  onCancel,
}) => {
  const [popKey, setPopKey] = useState(0);

  useEffect(() => {
    if (progress.brilliantCount > 0) {
      setPopKey((k) => k + 1);
    }
  }, [progress.brilliantCount]);

  const pct =
    progress.totalGames > 0
      ? Math.min(100, Math.round((progress.completedGames / progress.totalGames) * 100))
      : 0;
  const isPaused = progress.status === 'paused';
  const initials = (profile?.username ?? username).slice(0, 2).toUpperCase();
  const variantMeta = STOCKFISH_VARIANTS[engineVariant];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-10">
      <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-6 shadow-2xl sm:p-8">
        {/* Player Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-4">
            {profile?.avatar ? (
              <img
                src={profile.avatar}
                alt={`${username} avatar`}
                className="h-14 w-14 rounded-2xl border border-slate-700 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-500/15 font-display text-lg font-bold text-teal-300">
                {initials}
              </div>
            )}

            <div>
              <div className="flex items-center gap-2">
                {profile?.title && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-300">
                    {profile.title}
                  </span>
                )}
                <h1 className="font-display text-2xl font-bold text-slate-50">
                  {profile?.username ?? username}
                </h1>
              </div>
              <p className="text-xs text-slate-400">
                {phase === 'fetching'
                  ? fetchStatusText
                  : isPaused
                  ? 'Analysis paused — safe to leave or close tab'
                  : `Running Stockfish 19 ${variantMeta.label} (${variantMeta.sizeLabel}) across ${
                      progress.workerCount
                    } worker${progress.workerCount === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              isPaused
                ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                : 'bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isPaused ? 'bg-amber-400' : 'animate-pulse bg-teal-400'
              }`}
            />
            {phase === 'fetching' ? 'Fetching Archives' : isPaused ? 'Paused' : 'Analyzing'}
          </span>
        </div>

        {/* Live Animated Brilliant Counter */}
        <div className="my-8 flex flex-col items-center justify-center text-center">
          <div className="relative inline-flex items-center justify-center">
            {popKey > 0 && (
              <span
                key={`ring-${popKey}`}
                className="animate-brilliant-ring pointer-events-none absolute inset-0 rounded-full border-2 border-teal-400/60"
              />
            )}
            <div
              key={`num-${popKey}`}
              className={`${
                popKey > 0 ? 'animate-brilliant-pop' : ''
              } flex items-baseline gap-2 font-display text-7xl font-extrabold tracking-tight text-teal-300 sm:text-8xl`}
            >
              <span>{progress.brilliantCount}</span>
              <span className="font-mono text-3xl text-teal-400 sm:text-4xl">!!</span>
            </div>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-400">
            Brilliant {progress.brilliantCount === 1 ? 'move' : 'moves'} found so far
          </p>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-200">
              {phase === 'fetching'
                ? fetchStatusText
                : `Game ${progress.completedGames} of ${progress.totalGames}`}
            </span>
            <span className="font-mono text-xs text-slate-400">
              {phase === 'analyzing' && (
                <>
                  {pct}% •{' '}
                  {isPaused
                    ? 'Paused'
                    : progress.etaMs !== null
                    ? `${formatDurationMs(progress.etaMs)} left`
                    : 'Estimating time left...'}
                </>
              )}
            </span>
          </div>

          <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-950 p-0.5 ring-1 ring-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                phase === 'fetching'
                  ? 'w-1/4 animate-pulse bg-teal-500/70'
                  : 'bg-gradient-to-r from-teal-500 to-cyan-400'
              }`}
              style={phase === 'analyzing' ? { width: `${pct}%` } : undefined}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {progress.cachedHits > 0
                ? `${progress.cachedHits} loaded from cache`
                : 'Scanning moves for tactical sacrifices'}
            </span>
            <span>Elapsed: {formatDurationMs(progress.elapsedMs)}</span>
          </div>
        </div>

        {/* Controls: Pause / Resume / Cancel */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 pt-6">
          {phase === 'analyzing' &&
            (isPaused ? (
              <button
                type="button"
                onClick={onResume}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-teal-300"
              >
                <Play className="h-4 w-4" />
                Resume
              </button>
            ) : (
              <button
                type="button"
                onClick={onPause}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            ))}

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-950/30 px-5 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-900/40"
          >
            <Square className="h-4 w-4" />
            Cancel
          </button>
        </div>

        {/* Live feed */}
        {liveBrilliants.length > 0 && (
          <div className="mt-7 border-t border-slate-800 pt-5">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <Sparkles className="h-3.5 w-3.5" />
              Latest Discoveries
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {liveBrilliants.slice(0, 6).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-teal-500/20 bg-slate-950/70 px-3.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-md bg-teal-400 px-1.5 py-0.5 font-mono font-extrabold text-slate-950">
                      !!
                    </span>
                    <span className="font-mono font-bold text-slate-100">
                      {formatMoveNotation(b.moveNumber, b.userColor, b.san)}
                    </span>
                    <span className="text-slate-400">vs {b.opponentUsername}</span>
                  </div>
                  <span className="text-slate-500">
                    {formatTimeClassLabel(b.timeClass)} • {formatUnixDate(b.endTime)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
