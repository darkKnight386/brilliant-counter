import React, { useId } from 'react';
import type { MoveQualityCounts } from '../types/chess';

export interface AccuracyRingProps {
  size?: number;
  strokeWidth?: number;
  value: number | null;
  label?: string;
  subtitle?: string;
}

function getAccuracyTone(value: number | null): {
  stroke: string;
  text: string;
  glow: string;
} {
  if (value === null || !Number.isFinite(value)) {
    return {
      stroke: '#334155',
      text: 'text-slate-400',
      glow: 'none',
    };
  }
  if (value >= 85) {
    return {
      stroke: '#2dd4bf',
      text: 'text-teal-300',
      glow: 'drop-shadow(0 0 8px rgba(45, 212, 191, 0.35))',
    };
  }
  if (value >= 70) {
    return {
      stroke: '#38bdf8',
      text: 'text-sky-300',
      glow: 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.3))',
    };
  }
  if (value >= 55) {
    return {
      stroke: '#fbbf24',
      text: 'text-amber-300',
      glow: 'drop-shadow(0 0 8px rgba(251, 191, 36, 0.25))',
    };
  }
  return {
    stroke: '#fb7185',
    text: 'text-rose-300',
    glow: 'drop-shadow(0 0 8px rgba(251, 113, 133, 0.25))',
  };
}

export const AccuracyRing: React.FC<AccuracyRingProps> = ({
  size = 104,
  strokeWidth = 8,
  value,
  label,
  subtitle,
}) => {
  const radius = Math.max(10, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const clamped =
    value === null || !Number.isFinite(value) ? null : Math.max(0, Math.min(100, value));
  const dashOffset =
    clamped === null ? circumference : circumference * (1 - clamped / 100);
  const tone = getAccuracyTone(clamped);
  const center = size / 2;
  const displayValue = clamped === null ? '—' : `${clamped.toFixed(1)}%`;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={
          label
            ? `${label} accuracy: ${clamped === null ? 'not analyzed' : displayValue}`
            : `Accuracy: ${clamped === null ? 'not analyzed' : displayValue}`
        }
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#1e293b"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={tone.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{
              filter: tone.glow,
              transition: 'stroke-dashoffset 500ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-mono font-bold tracking-tight ${
              size >= 110 ? 'text-xl' : size >= 88 ? 'text-base' : 'text-sm'
            } ${tone.text}`}
          >
            {displayValue}
          </span>
        </div>
      </div>
      {(label || subtitle) && (
        <div className="text-center">
          {label && <div className="text-xs font-semibold text-slate-200">{label}</div>}
          {subtitle && <div className="text-[11px] text-slate-500">{subtitle}</div>}
        </div>
      )}
    </div>
  );
};

export interface WldStackedBarProps {
  wins: number;
  draws: number;
  losses: number;
  heightClass?: string;
  showLegend?: boolean;
  compact?: boolean;
}

export const WldStackedBar: React.FC<WldStackedBarProps> = ({
  wins,
  draws,
  losses,
  heightClass = 'h-2.5',
  showLegend = false,
  compact = false,
}) => {
  const total = Math.max(0, wins) + Math.max(0, draws) + Math.max(0, losses);
  const wPct = total > 0 ? (wins / total) * 100 : 0;
  const dPct = total > 0 ? (draws / total) * 100 : 0;
  const lPct = total > 0 ? (losses / total) * 100 : 0;

  return (
    <div className="w-full space-y-1.5">
      <div
        className={`flex w-full overflow-hidden rounded-full bg-slate-800/90 ${heightClass}`}
        role="img"
        aria-label={
          total > 0
            ? `${wins} wins (${Math.round(wPct)}%), ${draws} draws (${Math.round(dPct)}%), ${losses} losses (${Math.round(lPct)}%)`
            : 'No games'
        }
      >
        {total > 0 && (
          <>
            {wins > 0 && (
              <div
                className="h-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${wPct}%` }}
                title={`Wins: ${wins} (${wPct.toFixed(1)}%)`}
              />
            )}
            {draws > 0 && (
              <div
                className="h-full bg-slate-500 transition-all duration-500"
                style={{ width: `${dPct}%` }}
                title={`Draws: ${draws} (${dPct.toFixed(1)}%)`}
              />
            )}
            {losses > 0 && (
              <div
                className="h-full bg-rose-400 transition-all duration-500"
                style={{ width: `${lPct}%` }}
                title={`Losses: ${losses} (${lPct.toFixed(1)}%)`}
              />
            )}
          </>
        )}
      </div>

      {showLegend && (
        <div
          className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono ${
            compact ? 'text-[10px]' : 'text-[11px]'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {wins}W{!compact && total > 0 ? ` (${Math.round(wPct)}%)` : ''}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
            {draws}D{!compact && total > 0 ? ` (${Math.round(dPct)}%)` : ''}
          </span>
          <span className="inline-flex items-center gap-1 text-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
            {losses}L{!compact && total > 0 ? ` (${Math.round(lPct)}%)` : ''}
          </span>
        </div>
      )}
    </div>
  );
};

export interface TrendPoint {
  label: string;
  value: number;
  meta?: string;
}

export interface TrendLineChartProps {
  points: TrendPoint[];
  unit?: string;
  strokeColor?: string;
  height?: number;
  ariaLabel?: string;
  emptyMessage?: string;
  formatValue?: (value: number) => string;
}

export const TrendLineChart: React.FC<TrendLineChartProps> = ({
  points,
  unit = '',
  strokeColor = '#2dd4bf',
  height = 172,
  ariaLabel = 'Trend chart',
  emptyMessage = 'Not enough data yet',
  formatValue,
}) => {
  const rawGradientId = useId();
  const gradientId = `trend-grad-${rawGradientId.replace(/:/g, '')}`;

  if (points.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-4 text-center text-xs text-slate-500"
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  const fmt = (v: number) => {
    if (formatValue) return formatValue(v);
    if (unit === '%') return `${v.toFixed(1)}%`;
    return `${Math.round(v)}${unit}`;
  };

  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padRange =
    rawMax === rawMin ? Math.max(unit === '%' ? 5 : 15, Math.abs(rawMax) * 0.05) : (rawMax - rawMin) * 0.14;
  const minVal = unit === '%' ? Math.max(0, rawMin - padRange) : rawMin - padRange;
  const maxVal = unit === '%' ? Math.min(100, rawMax + padRange) : rawMax + padRange;
  const range = Math.max(1e-6, maxVal - minVal);

  const svgWidth = 560;
  const svgHeight = height;
  const padLeft = 44;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 26;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (index / (points.length - 1)) * plotW;
    const y = padTop + (1 - (point.value - minVal) / range) * plotH;
    return { x, y, point };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const first = points[0].value;
  const last = points[points.length - 1].value;
  const delta = last - first;
  const deltaFormatted =
    unit === '%'
      ? `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%`
      : `${delta >= 0 ? '+' : ''}${Math.round(delta)}${unit}`;

  const gridLevels = [0, 0.5, 1];
  const midIdx = Math.floor((points.length - 1) / 2);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3 font-mono text-slate-400">
          <span>
            Min <strong className="text-slate-200">{fmt(rawMin)}</strong>
          </span>
          <span>
            Max <strong className="text-slate-200">{fmt(rawMax)}</strong>
          </span>
        </div>
        {points.length >= 2 && (
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ${
              delta > 0
                ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                : delta < 0
                ? 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                : 'bg-slate-800 text-slate-300 ring-slate-700'
            }`}
          >
            {deltaFormatted}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed grid lines */}
        {gridLevels.map((lvl) => {
          const y = padTop + (1 - lvl) * plotH;
          const v = minVal + lvl * range;
          return (
            <g key={lvl}>
              <line
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                stroke="#1e293b"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {unit === '%' ? `${Math.round(v)}%` : Math.round(v)}
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

        {/* Trend line */}
        {coords.length >= 2 && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points */}
        {coords.map(({ x, y, point }, idx) => {
          const showVisibleDot =
            coords.length <= 24 || idx === 0 || idx === coords.length - 1;
          return (
            <g key={`${point.label}-${idx}`}>
              <circle
                cx={x}
                cy={y}
                r={showVisibleDot ? 3.5 : 2}
                fill={showVisibleDot ? '#0f172a' : 'transparent'}
                stroke={showVisibleDot ? strokeColor : 'transparent'}
                strokeWidth="2"
              >
                <title>
                  {`${point.label}: ${fmt(point.value)}${point.meta ? ` (${point.meta})` : ''}`}
                </title>
              </circle>
            </g>
          );
        })}

        {/* X-axis labels */}
        <text
          x={padLeft}
          y={svgHeight - 6}
          textAnchor="start"
          className="fill-slate-500 font-mono text-[10px]"
        >
          {points[0].label}
        </text>
        {points.length >= 3 && (
          <text
            x={padLeft + plotW / 2}
            y={svgHeight - 6}
            textAnchor="middle"
            className="fill-slate-500 font-mono text-[10px]"
          >
            {points[midIdx].label}
          </text>
        )}
        {points.length >= 2 && (
          <text
            x={svgWidth - padRight}
            y={svgHeight - 6}
            textAnchor="end"
            className="fill-slate-500 font-mono text-[10px]"
          >
            {points[points.length - 1].label}
          </text>
        )}
      </svg>
    </div>
  );
};

export interface RatingLineChartProps extends TrendLineChartProps {}

export const RatingLineChart: React.FC<RatingLineChartProps> = (props) => (
  <TrendLineChart {...props} />
);

export interface MoveQualityBarProps {
  counts: MoveQualityCounts;
  showLegend?: boolean;
}

const QUALITY_META: Array<{
  key: keyof MoveQualityCounts;
  label: string;
  barClass: string;
  dotClass: string;
  textClass: string;
}> = [
  {
    key: 'best',
    label: 'Best',
    barClass: 'bg-teal-400',
    dotClass: 'bg-teal-400',
    textClass: 'text-teal-300',
  },
  {
    key: 'excellent',
    label: 'Excellent',
    barClass: 'bg-sky-400',
    dotClass: 'bg-sky-400',
    textClass: 'text-sky-300',
  },
  {
    key: 'good',
    label: 'Good',
    barClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-300',
  },
  {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    barClass: 'bg-amber-400',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
  },
  {
    key: 'mistake',
    label: 'Mistake',
    barClass: 'bg-orange-400',
    dotClass: 'bg-orange-400',
    textClass: 'text-orange-300',
  },
  {
    key: 'blunder',
    label: 'Blunder',
    barClass: 'bg-rose-500',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-300',
  },
];

export const MoveQualityBar: React.FC<MoveQualityBarProps> = ({
  counts,
  showLegend = true,
}) => {
  const total =
    counts.best +
    counts.excellent +
    counts.good +
    counts.inaccuracy +
    counts.mistake +
    counts.blunder;

  return (
    <div className="space-y-3" data-testid="move-quality-bar">
      <div
        className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-800/90"
        role="img"
        aria-label={
          total > 0
            ? QUALITY_META.map((m) => `${m.label}: ${counts[m.key]}`).join(', ')
            : 'No analyzed moves'
        }
      >
        {total > 0 &&
          QUALITY_META.map((item) => {
            const count = counts[item.key];
            if (count <= 0) return null;
            const pct = (count / total) * 100;
            return (
              <div
                key={item.key}
                className={`h-full transition-all duration-500 ${item.barClass}`}
                style={{ width: `${pct}%` }}
                title={`${item.label}: ${count} (${pct.toFixed(1)}%)`}
              />
            );
          })}
      </div>

      {showLegend && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {QUALITY_META.map((item) => {
            const count = counts[item.key];
            const pct = total > 0 ? ((count / total) * 100).toFixed(0) : '0';
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`} />
                  <span className="truncate text-[11px] font-medium text-slate-300">
                    {item.label}
                  </span>
                </div>
                <div className="shrink-0 text-right font-mono text-[11px]">
                  <span className={`font-bold ${item.textClass}`}>{count}</span>
                  <span className="ml-1 text-slate-500">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
