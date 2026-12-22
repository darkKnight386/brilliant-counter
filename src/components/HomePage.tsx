import React, { useState } from 'react';
import { AlertCircle, Cpu, Database, Search, Sparkles, Zap } from 'lucide-react';
import {
  DEFAULT_ENGINE_VARIANT,
  STOCKFISH_VARIANTS,
  type StockfishVariant,
} from '../config/brilliantConfig';
import type { GameCountOption, TimeControlFilter } from '../types/chess';

interface HomePageProps {
  initialUsername: string;
  initialLimit: GameCountOption;
  initialTimeControl: TimeControlFilter;
  initialEngineVariant?: StockfishVariant;
  onEngineVariantChange?: (variant: StockfishVariant) => void;
  errorMessage: string | null;
  hasSavedResults: boolean;
  onViewSavedResults: () => void;
  onStartAnalysis: (params: {
    username: string;
    limit: GameCountOption;
    timeControl: TimeControlFilter;
    engineVariant: StockfishVariant;
  }) => void;
}

const GAME_LIMIT_OPTIONS: Array<{ value: GameCountOption; label: string; hint: string }> = [
  { value: 50, label: 'Last 50', hint: 'Fast scan' },
  { value: 200, label: 'Last 200', hint: 'Deep look' },
  { value: 'all', label: 'All Games', hint: 'Full archive' },
];

const TIME_CONTROL_OPTIONS: Array<{ value: TimeControlFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
];

const ENGINE_OPTIONS: StockfishVariant[] = ['lite', 'full'];

export const HomePage: React.FC<HomePageProps> = ({
  initialUsername,
  initialLimit,
  initialTimeControl,
  initialEngineVariant = DEFAULT_ENGINE_VARIANT,
  onEngineVariantChange,
  errorMessage,
  hasSavedResults,
  onViewSavedResults,
  onStartAnalysis,
}) => {
  const [username, setUsername] = useState(initialUsername);
  const [limit, setLimit] = useState<GameCountOption>(initialLimit);
  const [timeControl, setTimeControl] = useState<TimeControlFilter>(initialTimeControl);
  const [engineVariant, setEngineVariant] = useState<StockfishVariant>(initialEngineVariant);

  const handleEngineChange = (variant: StockfishVariant) => {
    setEngineVariant(variant);
    onEngineVariantChange?.(variant);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartAnalysis({ username, limit, timeControl, engineVariant });
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:py-16">
      {/* Hero */}
      <div className="mb-10 text-center">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1.5 text-xs font-semibold text-teal-300">
          <Sparkles className="h-3.5 w-3.5" />
          100% In-Browser Stockfish 19 WASM Analysis
        </div>

        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-50 sm:text-6xl">
          Brilliant{' '}
          <span className="bg-gradient-to-r from-teal-300 to-cyan-400 bg-clip-text text-transparent">
            Counter
          </span>
          <span className="ml-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-400 font-mono text-2xl font-extrabold text-slate-950 shadow-lg shadow-teal-500/30 align-middle sm:h-12 sm:w-12 sm:text-3xl">
            !!
          </span>
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-base text-slate-400 sm:text-lg">
          Enter any Chess.com username to uncover every brilliant piece sacrifice across your games
          — verified locally on your device with no sign-in or server limits.
        </p>
      </div>

      {/* Search & Options Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 shadow-2xl shadow-black/50 backdrop-blur sm:p-8"
      >
        <label
          htmlFor="chesscom-username"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Chess.com Username
        </label>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
            <input
              id="chesscom-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. hikaru"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/90 py-4 pl-12 pr-4 text-lg font-medium text-slate-100 placeholder:text-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-400 px-8 py-4 font-display text-lg font-bold text-slate-950 shadow-lg shadow-teal-500/25 transition hover:bg-teal-300 active:scale-[0.99]"
          >
            <Zap className="h-5 w-5" />
            Analyze
          </button>
        </div>

        {/* Error Message */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Filters */}
        <div className="mt-6 grid grid-cols-1 gap-5 border-t border-slate-800/90 pt-6 md:grid-cols-2">
          <div>
            <span className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Games to Analyze
            </span>
            <div className="grid grid-cols-3 gap-2">
              {GAME_LIMIT_OPTIONS.map((opt) => {
                const active = limit === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setLimit(opt.value)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/15 text-teal-200 shadow-sm shadow-teal-500/15'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="text-sm font-bold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Time Control
            </span>
            <div className="flex flex-wrap gap-2">
              {TIME_CONTROL_OPTIONS.map((opt) => {
                const active = timeControl === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTimeControl(opt.value)}
                    className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/15 text-teal-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-2">
            <span className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Stockfish Engine
            </span>
            <div
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              role="group"
              aria-label="Stockfish engine"
            >
              {ENGINE_OPTIONS.map((variant) => {
                const meta = STOCKFISH_VARIANTS[variant];
                const active = engineVariant === variant;
                return (
                  <button
                    key={variant}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleEngineChange(variant)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/15 text-teal-200 shadow-sm shadow-teal-500/15'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold">
                        Stockfish 19 {meta.label}
                      </div>
                      <div className="text-[11px] text-slate-400">{meta.description}</div>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                        active
                          ? 'bg-teal-400/20 text-teal-200'
                          : 'bg-slate-900 text-slate-400'
                      }`}
                    >
                      {meta.sizeLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {hasSavedResults && (
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onViewSavedResults}
              className="text-xs font-semibold text-teal-400 underline underline-offset-4 hover:text-teal-300"
            >
              View last completed results →
            </button>
          </div>
        )}
      </form>

      {/* Feature / How-it-works pills */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="mb-2 inline-flex rounded-lg bg-teal-500/15 p-2 text-teal-300">
            <Sparkles className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-100">True Piece Sacrifices</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Uses static exchange evaluation to spot sacrifices — including pieces left hanging
            elsewhere — while filtering out equal trades and opening book theory.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="mb-2 inline-flex rounded-lg bg-teal-500/15 p-2 text-teal-300">
            <Cpu className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-100">Multi-Worker Stockfish</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Fast depth-10 screening followed by depth-16 MultiPV confirmation across parallel Web
            Workers directly in your browser.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="mb-2 inline-flex rounded-lg bg-teal-500/15 p-2 text-teal-300">
            <Database className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-100">Smart Local Cache</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Every analyzed game is saved in IndexedDB so returning scans skip already-checked games
            and interrupted tabs resume automatically.
          </p>
        </div>
      </div>
    </main>
  );
};
