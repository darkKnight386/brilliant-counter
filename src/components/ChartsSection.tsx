import React from 'react';
import type { MonthStat, TimeControlStat } from '../engine/analysisRunner';
import { formatMonthLabel, formatTimeClassLabel } from '../utils/formatters';

interface ChartsSectionProps {
  byMonth: MonthStat[];
  byTimeControl: TimeControlStat[];
}

export const ChartsSection: React.FC<ChartsSectionProps> = ({ byMonth, byTimeControl }) => {
  const maxMonthBrilliants = Math.max(1, ...byMonth.map((m) => m.brilliants));
  const maxTcBrilliants = Math.max(1, ...byTimeControl.map((t) => t.brilliants));

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Brilliants by Month */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-100">
              Brilliants by Month
            </h2>
            <p className="text-xs text-slate-400">
              Chronological breakdown across analyzed archives
            </p>
          </div>
          <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-teal-300">
            {byMonth.length} {byMonth.length === 1 ? 'month' : 'months'}
          </span>
        </div>

        {byMonth.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-sm text-slate-500">
            No monthly data yet
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div
              className="flex h-48 items-end gap-3 pt-6"
              style={{ minWidth: `${Math.max(100, byMonth.length * 46)}px` }}
            >
              {byMonth.map((m) => {
                const heightPct = m.brilliants > 0 ? Math.max(12, (m.brilliants / maxMonthBrilliants) * 100) : 4;
                return (
                  <div
                    key={m.monthKey}
                    className="group flex flex-1 flex-col items-center gap-1.5"
                    title={`${formatMonthLabel(m.monthKey)}: ${m.brilliants} brilliant(s) in ${m.games} game(s)`}
                  >
                    <span className="font-mono text-xs font-bold text-teal-300">
                      {m.brilliants}
                    </span>
                    <div className="flex h-32 w-full max-w-10 items-end justify-center rounded-lg bg-slate-950/60 p-1">
                      <div
                        className={`w-full rounded-md transition-all duration-500 ${
                          m.brilliants > 0
                            ? 'bg-gradient-to-t from-teal-600 to-teal-400 shadow-sm shadow-teal-500/30 group-hover:from-teal-500 group-hover:to-teal-300'
                            : 'bg-slate-800'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="whitespace-nowrap text-[11px] font-medium text-slate-400">
                      {formatMonthLabel(m.monthKey)}
                    </span>
                    <span className="text-[10px] text-slate-500">{m.games}g</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Brilliants by Time Control */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-100">
              Brilliants by Time Control
            </h2>
            <p className="text-xs text-slate-400">
              Count and rate per 100 games by speed
            </p>
          </div>
        </div>

        {byTimeControl.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-sm text-slate-500">
            No time control breakdown available
          </div>
        ) : (
          <div className="space-y-4">
            {byTimeControl.map((tc) => {
              const widthPct =
                tc.brilliants > 0 ? Math.max(8, (tc.brilliants / maxTcBrilliants) * 100) : 2;
              const rate = tc.games > 0 ? ((tc.brilliants / tc.games) * 100).toFixed(1) : '0.0';
              return (
                <div key={tc.timeClass} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-200">
                        {formatTimeClassLabel(tc.timeClass)}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({tc.games} {tc.games === 1 ? 'game' : 'games'})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="text-slate-400">{rate}/100g</span>
                      <span className="rounded-md bg-teal-500/15 px-2 py-0.5 font-bold text-teal-300">
                        {tc.brilliants} !!
                      </span>
                    </div>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-950/80 p-0.5">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        tc.brilliants > 0
                          ? 'bg-gradient-to-r from-teal-600 to-teal-400'
                          : 'bg-slate-800'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
