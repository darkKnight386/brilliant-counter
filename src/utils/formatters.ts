import type { PieceLetter } from '../config/brilliantConfig';
import type { EngineEvalSummary, TimeClass } from '../types/chess';

export function formatEvalSummary(evalSummary: EngineEvalSummary | undefined): string {
  if (!evalSummary) return '—';
  if (evalSummary.mate !== null) {
    if (evalSummary.mate === 0) return '#';
    return evalSummary.mate > 0 ? `+M${evalSummary.mate}` : `-M${Math.abs(evalSummary.mate)}`;
  }
  if (evalSummary.cp !== null) {
    const pawns = evalSummary.cp / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  }
  return '—';
}

export function formatAcceptedLine(
  lineSan: string[],
  moveNumber: number,
  userColor: 'w' | 'b'
): string {
  if (!lineSan || lineSan.length === 0) return '—';
  const parts: string[] = [];
  // After Black's move N..., White's response begins move N+1.
  let curMove = userColor === 'b' ? moveNumber + 1 : moveNumber;
  // Accepted line starts with the opponent's capture after user's move
  let turn: 'w' | 'b' = userColor === 'w' ? 'b' : 'w';

  for (let i = 0; i < lineSan.length; i++) {
    const san = lineSan[i];
    if (turn === 'w') {
      parts.push(`${curMove}. ${san}`);
      turn = 'b';
    } else {
      if (i === 0) {
        parts.push(`${curMove}... ${san}`);
      } else {
        parts.push(san);
      }
      curMove++;
      turn = 'w';
    }
  }
  return parts.join(' ');
}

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
