import type { AnalysisSummary } from '../engine/analysisRunner';
import { formatPieceName } from './formatters';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function renderShareCardCanvas(summary: AnalysisSummary): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, '#050a14');
  bg.addColorStop(0.55, '#0b1526');
  bg.addColorStop(1, '#071b24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);

  // Teal glow accent
  const glow = ctx.createRadialGradient(920, 190, 20, 920, 190, 420);
  glow.addColorStop(0, 'rgba(20, 184, 166, 0.28)');
  glow.addColorStop(1, 'rgba(20, 184, 166, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle card border
  drawRoundedRect(ctx, 36, 36, 1128, 558, 28);
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brand badge top-left
  drawRoundedRect(ctx, 80, 76, 62, 62, 16);
  ctx.fillStyle = '#14b8a6';
  ctx.fill();
  ctx.fillStyle = '#042f2e';
  ctx.font = '800 32px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!!', 111, 108);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.fillText('BRILLIANT COUNTER', 162, 95);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.fillText(`@${summary.username}`, 162, 132);

  // Big hero count
  ctx.fillStyle = '#2dd4bf';
  ctx.font = '800 176px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(String(summary.brilliants.length), 80, 355);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.fillText(
    summary.brilliants.length === 1 ? 'Brilliant Move Played' : 'Brilliant Moves Played',
    84,
    405
  );

  // Right-side stat pills
  const stats = [
    { label: 'GAMES ANALYZED', value: String(summary.totalGames) },
    { label: 'PER 100 GAMES', value: summary.brilliantsPer100Games.toFixed(1) },
    { label: 'MOST IN ONE GAME', value: String(summary.mostInSingleGame) },
    {
      label: 'FAVORITE SACRIFICE',
      value: formatPieceName(summary.favoriteSacrificedPiece),
    },
  ];

  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 640 + col * 244;
    const y = 185 + row * 124;

    drawRoundedRect(ctx, x, y, 224, 102, 18);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.fillText(stat.label, x + 20, y + 36);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 30px Inter, system-ui, sans-serif';
    ctx.fillText(stat.value, x + 20, y + 76);
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '500 18px Inter, system-ui, sans-serif';
  ctx.fillText(
    `Analyzed in browser with Stockfish 19 WASM  •  ${summary.timeControl.toUpperCase()} games`,
    80,
    546
  );

  return canvas;
}

export function downloadShareCardPng(summary: AnalysisSummary): void {
  const canvas = renderShareCardCanvas(summary);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `brilliant-counter-${summary.username}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
