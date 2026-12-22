import React, { useState } from 'react';
import { AlertCircle, BarChart3, Loader2, Search, UserRound } from 'lucide-react';
import type { TimeControlFilter } from '../types/chess';

interface PlayerLookupCardProps {
  initialUsername: string;
  initialTimeControl: TimeControlFilter;
  loading: boolean;
  statusText: string | null;
  errorMessage: string | null;
  onLookup: (params: {
    username: string;
    limit: 50 | 200;
    timeControl: TimeControlFilter;
  }) => void;
  onGoToScan: () => void;
}

const LOOKUP_LIMITS: Array<{ value: 50 | 200; label: string; hint: string }> = [
  { value: 50, label: 'Last 50', hint: 'Instant' },
  { value: 200, label: 'Last 200', hint: 'Broader stats' },
];

const TIME_CONTROL_OPTIONS: Array<{ value: TimeControlFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
];

export const PlayerLookupCard: React.FC<PlayerLookupCardProps> = ({
  initialUsername,
  initialTimeControl,
  loading,
  statusText,
  errorMessage,
  onLookup,
  onGoToScan,
}) => {
  const [username, setUsername] = useState(initialUsername);
  const [limit, setLimit] = useState<50 | 200>(50);
  const [timeControl, setTimeControl] = useState<TimeControlFilter>(initialTimeControl);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLookup({ username, limit, timeControl });
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:py-14">
      <div className="mb-8 text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1.5 text-xs font-semibold text-teal-300">
          <UserRound className="h-3.5 w-3.5" />
          Player Details & Phase Accuracy
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-50 sm:text-5xl">
          Player <span className="text-teal-300">Details</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
          Load any Chess.com profile directly to inspect ratings, openings, win/loss splits,
          streaks, and Opening / Middlegame / Endgame accuracy — no full brilliant scan required.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 shadow-2xl shadow-black/50 backdrop-blur sm:p-7"
      >
        <label
          htmlFor="details-username"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Chess.com Username
        </label>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
            <input
              id="details-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
              placeholder="e.g. hikaru"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/90 py-3.5 pl-12 pr-4 text-base font-medium text-slate-100 placeholder:text-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 disabled:opacity-60 sm:text-lg"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-teal-400 px-6 py-3.5 font-display text-base font-bold text-slate-950 shadow-lg shadow-teal-500/25 transition hover:bg-teal-300 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : (
              <>
                <BarChart3 className="h-4 w-4" />
                Load Details
              </>
            )}
          </button>
        </div>

        {loading && statusText && (
          <p className="mt-3 text-xs font-medium text-teal-300">{statusText}</p>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>{errorMessage}</div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-800/90 pt-5 sm:grid-cols-2">
          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Games
            </span>
            <div className="grid grid-cols-2 gap-2">
              {LOOKUP_LIMITS.map((opt) => {
                const active = limit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={loading}
                    onClick={() => setLimit(opt.value)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/15 text-teal-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Time Control
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TIME_CONTROL_OPTIONS.map((opt) => {
                const active = timeControl === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={loading}
                    onClick={() => setTimeControl(opt.value)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/15 text-teal-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-center border-t border-slate-800/80 pt-4">
          <button
            type="button"
            onClick={onGoToScan}
            className="text-xs font-semibold text-slate-400 underline underline-offset-4 transition hover:text-teal-300"
          >
            Or run a full Brilliant Move (!!) scan →
          </button>
        </div>
      </form>
    </main>
  );
};
