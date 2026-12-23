/**
 * Multi-scheme move classification comparison (Best, Excellent, Good, Inaccuracy,
 * Mistake, Blunder, Great (!), Miss, and heuristic Tricky (!?)).
 */
import type {
  ClassificationMoveInput,
  ClassificationSchemeId,
  LabClassificationComparison,
  LabMoveClass,
} from './types';

export const CLASS_GLYPH: Record<LabMoveClass, string> = {
  brilliant: '!!',
  great: '!',
  tricky: '!?',
  best: '★',
  excellent: '✓',
  good: '✓',
  book: '≡',
  forced: '→',
  inaccuracy: '?!',
  mistake: '?',
  miss: '✕',
  blunder: '??',
};

function epLossBands(
  epLoss: number,
  cuts: { best: number; exc: number; good: number; inacc: number; mist: number }
): LabMoveClass {
  if (epLoss <= cuts.best) return 'best';
  if (epLoss <= cuts.exc) return 'excellent';
  if (epLoss <= cuts.good) return 'good';
  if (epLoss <= cuts.inacc) return 'inaccuracy';
  if (epLoss <= cuts.mist) return 'mistake';
  return 'blunder';
}

function classifyChessComV2(i: ClassificationMoveInput): { cls: LabMoveClass; reason: string } {
  if (i.isForced) return { cls: 'forced', reason: 'Only legal move' };
  if (i.isBook) return { cls: 'book', reason: 'Opening book position' };

  const epLoss = Math.max(0, i.epBest - i.epPlayed);
  const gapToSecond = i.epSecond !== null ? Math.max(0, i.epBest - i.epSecond) : 0;

  // Great (!): only good move / outcome shift
  if (
    i.isTopMove &&
    !i.capturedFree &&
    !i.isRecapture &&
    gapToSecond >= 0.1 &&
    i.epPlayed >= 0.4 &&
    i.epSecond !== null &&
    i.epSecond < 0.92
  ) {
    return {
      cls: 'great',
      reason: `Top move with ${(gapToSecond * 100).toFixed(1)}% EP lead over 2nd best`,
    };
  }

  let base = i.isTopMove
    ? 'best'
    : epLossBands(epLoss, { best: 0.005, exc: 0.02, good: 0.05, inacc: 0.1, mist: 0.2 });

  // V2 rule: Blunder must drop material or allow mate
  if (base === 'blunder' && i.materialLossInLine < 1 && !(i.mateAfter !== null && i.mateAfter < 0)) {
    base = 'mistake';
  }

  // Miss: failed to capitalize on opponent's error
  if (
    !i.isTopMove &&
    i.prevOpponentEpLoss !== null &&
    i.prevOpponentEpLoss >= 0.1 &&
    epLoss >= 0.1 &&
    i.epBest >= 0.65 &&
    i.materialLossInLine <= 1
  ) {
    return {
      cls: 'miss',
      reason: `Opponent erred (${(i.prevOpponentEpLoss * 100).toFixed(0)}% EP), missed punish (-${(epLoss * 100).toFixed(1)}% EP)`,
    };
  }

  // Tricky (!?): Dec 2026 heuristic approximation — Good or Inaccuracy posing a sacrifice/tactical threat
  if (
    (base === 'good' || base === 'inaccuracy') &&
    !i.isRecapture &&
    (i.isSacrifice || i.createsMateThreat || i.givesCheck)
  ) {
    return {
      cls: 'tricky',
      reason: `${base} move creating a tactical problem (${i.isSacrifice ? 'sacrifice' : i.createsMateThreat ? 'mate threat' : 'check'})`,
    };
  }

  return { cls: base, reason: `EP loss ${(epLoss * 100).toFixed(1)}%` };
}

function classifyWintrChess(i: ClassificationMoveInput): { cls: LabMoveClass; reason: string } {
  if (i.isForced) return { cls: 'forced', reason: 'Only legal move' };
  if (i.isBook) return { cls: 'book', reason: 'Opening book' };

  const epLoss = Math.max(0, i.epBest - i.epPlayed);
  const gapToSecond = i.epSecond !== null ? Math.max(0, i.epBest - i.epSecond) : 0;

  if (
    i.isTopMove &&
    !i.capturedFree &&
    i.epPlayed >= 0.5 &&
    gapToSecond >= 0.1 &&
    !(i.mateAfter !== null && i.mateAfter > 0)
  ) {
    return { cls: 'great', reason: `Critical: ${(gapToSecond * 100).toFixed(1)}% EP gap to 2nd line` };
  }

  const cls = i.isTopMove
    ? 'best'
    : epLossBands(epLoss, { best: 0.01, exc: 0.045, good: 0.08, inacc: 0.12, mist: 0.22 });
  return { cls, reason: `WintrChess WPL ${(epLoss * 100).toFixed(1)}%` };
}

function classifyWintrChessLib(i: ClassificationMoveInput): { cls: LabMoveClass; reason: string } {
  if (i.isForced) return { cls: 'forced', reason: 'Only legal move' };
  if (i.isBook) return { cls: 'book', reason: 'Opening book' };

  const epLoss = Math.max(0, i.epBest - i.epPlayed);
  const gapToSecond = i.epSecond !== null ? Math.max(0, i.epBest - i.epSecond) : 0;

  if (i.isTopMove && !i.capturedFree && gapToSecond >= 0.085) {
    return { cls: 'great', reason: `Critical (lib): ${(gapToSecond * 100).toFixed(1)}% gap >= 8.5%` };
  }

  if (
    i.prevOpponentEpLoss !== null &&
    i.prevOpponentEpLoss >= 0.1 &&
    epLoss >= i.prevOpponentEpLoss * 0.7 &&
    epLoss < i.prevOpponentEpLoss * 1.4
  ) {
    return {
      cls: 'miss',
      reason: `Loss ${(epLoss * 100).toFixed(1)}% within 0.7–1.4× opp error (${(i.prevOpponentEpLoss * 100).toFixed(1)}%)`,
    };
  }

  const cls = i.isTopMove
    ? 'best'
    : epLossBands(epLoss, { best: 0.01, exc: 0.035, good: 0.07, inacc: 0.1, mist: 0.2 });
  return { cls, reason: `wintrchess-lib WPL ${(epLoss * 100).toFixed(1)}%` };
}

function classifyLichess(i: ClassificationMoveInput): { cls: LabMoveClass; reason: string } {
  if (i.isForced) return { cls: 'forced', reason: 'Only legal move' };
  if (i.isTopMove) return { cls: 'best', reason: 'Engine top move (never flagged by Lichess)' };
  const epLoss = Math.max(0, i.epBest - i.epPlayed);
  if (epLoss >= 0.15) return { cls: 'blunder', reason: `Win% loss ${(epLoss * 100).toFixed(1)}% >= 15%` };
  if (epLoss >= 0.1) return { cls: 'mistake', reason: `Win% loss ${(epLoss * 100).toFixed(1)}% >= 10%` };
  if (epLoss >= 0.05) return { cls: 'inaccuracy', reason: `Win% loss ${(epLoss * 100).toFixed(1)}% >= 5%` };
  return { cls: 'good', reason: `Not flagged (< 5% win% loss)` };
}

function classifyFreechessLegacy(i: ClassificationMoveInput): { cls: LabMoveClass; reason: string } {
  if (i.isForced) return { cls: 'forced', reason: 'Only legal move' };
  if (i.isBook) return { cls: 'book', reason: 'Opening book' };
  const prev = Math.abs(i.cpBefore);
  const loss = Math.max(0, i.cpBefore - i.cpAfter);
  const tBest = Math.max(0, 0.0001 * prev ** 2 + 0.0236 * prev - 3.7143);
  const tExc = Math.max(0, 0.0002 * prev ** 2 + 0.1231 * prev + 27.5455);
  const tGood = Math.max(0, 0.0002 * prev ** 2 + 0.2643 * prev + 60.5455);
  const tInacc = Math.max(0, 0.0002 * prev ** 2 + 0.3624 * prev + 108.0909);
  const tMist = Math.max(0, 0.0003 * prev ** 2 + 0.4027 * prev + 225.8182);

  let cls: LabMoveClass = 'blunder';
  if (loss <= tBest) cls = 'best';
  else if (loss <= tExc) cls = 'excellent';
  else if (loss <= tGood) cls = 'good';
  else if (loss <= tInacc) cls = 'inaccuracy';
  else if (loss <= tMist) cls = 'mistake';
  return { cls, reason: `cpLoss ${loss} vs cutoff (best≤${Math.round(tBest)}, inacc≤${Math.round(tInacc)})` };
}

export function classifyAcrossAllSchemes(
  input: ClassificationMoveInput
): LabClassificationComparison[] {
  const entries: Array<{
    scheme: ClassificationSchemeId;
    label: string;
    result: { cls: LabMoveClass; reason: string };
  }> = [
    { scheme: 'chesscom-v2', label: 'Chess.com V2 (+ Tricky !?)', result: classifyChessComV2(input) },
    { scheme: 'wintrchess', label: 'WintrChess', result: classifyWintrChess(input) },
    { scheme: 'wintrchess-lib', label: 'wintrchess-lib', result: classifyWintrChessLib(input) },
    { scheme: 'lichess', label: 'Lichess Official', result: classifyLichess(input) },
    { scheme: 'freechess-legacy', label: 'Freechess Legacy', result: classifyFreechessLegacy(input) },
  ];

  return entries.map((e) => ({
    scheme: e.scheme,
    label: e.label,
    moveClass: e.result.cls,
    glyph: CLASS_GLYPH[e.result.cls],
    reason: e.result.reason,
  }));
}
