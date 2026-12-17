import type { PieceLetter } from '../config/brilliantConfig';
import type { TimeClass } from '../types/chess';

export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return 'Estimating...';
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

export function formatUnixDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

export function formatPieceName(piece: PieceLetter | null): string {
  switch (piece) {
    case 'q':
      return 'Queen';
    case 'r':
      return 'Rook';
    case 'b':
      return 'Bishop';
    case 'n':
      return 'Knight';
    case 'p':
      return 'Pawn';
    default:
      return 'None yet';
  }
}

export function formatPieceGlyph(piece: PieceLetter | null): string {
  switch (piece) {
    case 'q':
      return '♕';
    case 'r':
      return '♖';
    case 'b':
      return '♗';
    case 'n':
      return '♘';
    case 'p':
      return '♙';
    default:
      return '—';
  }
}

export function formatTimeClassLabel(tc: TimeClass): string {
  switch (tc) {
    case 'bullet':
      return 'Bullet';
    case 'blitz':
      return 'Blitz';
    case 'rapid':
      return 'Rapid';
    case 'daily':
      return 'Daily';
  }
}

export function formatMoveNotation(
  moveNumber: number,
  userColor: 'w' | 'b',
  san: string
): string {
  return userColor === 'w' ? `${moveNumber}. ${san}` : `${moveNumber}... ${san}`;
}
