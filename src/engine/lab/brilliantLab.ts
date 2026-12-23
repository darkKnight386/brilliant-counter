/**
 * Unified 10-algorithm Brilliant-move test suite.
 *
 * Collects Stockfish evidence once per position and evaluates every algorithm
 * side-by-side:
 *   1. ours-v3            (brilliant-counter v3.1.0 default)
 *   2. mute-exchange-v8   (pulled verbatim from Dash1971/open-brilly-finder)
 *   3. wintrchess         (WintrCat/wintrchess d145b209)
 *   4. wintrchess-lib     (WintrCat/wintrchess-lib 6b434a46)
 *   5. freechess-legacy   (WintrCat/freechess c5933267)
 *   6. whatsthisposition  (acunli/whatsthisposition 0e386a85)
 *   7. wazir              (shreyashchandra/Wazir a0fd308a)
 *   8. chess-analyzer-v2  (Krrish-Verma/Chess-Analyzer- 051efa6a)
 *   9. en-croissant       (franciscoBSalgueiro/en-croissant rules)
 *  10. chesskit           (GuillaumeSD/Chesskit "Splendid" rules)
 */
import { Chess } from 'chess.js';
import {
  BRILLIANT_CONFIG,
  DEFAULT_ENGINE_VARIANT,
  type PieceLetter,
  type StockfishVariant,
} from '../../config/brilliantConfig';
import { evaluateCandidateWithEngine } from '../brilliantEvaluator';
import { analyzePositionSacrifice } from '../sacrificeFilter';
import type { UciEngineAdapter } from '../uciEngine';
import {
  fenSideToMove,
  scoreToExpectedPoints,
  scoreToUserCentipawns,
  type UciScore,
} from '../uciParser';
import { chessAnalyzerExpectedPoints } from './accuracyLab';
import {
  allCapturesBackfire,
  detectSacrificeWhatsthisposition,
  getUnsafePiecesSee,
  getUnsafePiecesWintr,
  immediatePieceDropAfterCaptures,
  isSacrificeWazir,
  isTrappedSee,
  PIECE_VALUE,
  pvSettledMaterialDelta,
} from './boardSafety';
import type {
  BrilliantAlgoMeta,
  BrilliantAlgoResult,
  EngineLineEvidence,
  SharedMoveEvidence,
} from './types';

export const BRILLIANT_ALGORITHMS: BrilliantAlgoMeta[] = [
  {
    id: 'ours-v3',
    name: 'Brilliant Counter v3.1.0',
    shortName: 'Ours v3.1',
    sourceLabel: 'src/engine/ (default)',
    sourceUrl: 'https://github.com/darkKnight386/brilliant-counter',
    license: 'Current Repo',
    kind: 'production',
    summary: 'SEE ≥ 2 + depth-10/18 EP gate (≤0.02 loss, ≥0.45 after, <0.92 alt) + depth-14 real-sacrifice check.',
    isDefault: true,
  },
  {
    id: 'mute-exchange-v8',
    name: 'Mute Exchange v8 (GBDT)',
    shortName: 'Mute Exch v8',
    sourceLabel: 'Dash1971/open-brilly-finder (2b9ce539)',
    sourceUrl: 'https://github.com/Dash1971/open-brilly-finder/tree/main/studies/brilliant-exchange-2026-11-22',
    license: 'AGPL-3.0',
    kind: 'pulled-model',
    summary: '400-tree model trained on 33,037 real Chess.com Game Review moves (pulled verbatim).',
  },
  {
    id: 'whatsthisposition',
    name: 'WhatIsThisPosition',
    shortName: 'WhatIsThisPos',
    sourceLabel: 'acunli/whatsthisposition (0e386a85)',
    sourceUrl: 'https://github.com/acunli/whatsthisposition/blob/main/src/lib/review/classify.ts',
    license: 'GPL-3.0',
    kind: 'adapted-rules',
    summary: 'Rating-adjusted decisiveSlope (0.73× ≤2600), quiet-move alternative, declined-offer filter, allows mate-traps.',
  },
  {
    id: 'wintrchess',
    name: 'WintrChess',
    shortName: 'WintrChess',
    sourceLabel: 'WintrCat/wintrchess (d145b209)',
    sourceUrl: 'https://github.com/WintrCat/wintrchess/blob/master/shared/src/lib/reporter/classification/brilliant.ts',
    license: 'GPL-3.0',
    kind: 'adapted-rules',
    summary: 'k=0.0035, +700 cp gate, pieceSafety + dangerLevels (incl. mate-in-1) + trapped filter.',
  },
  {
    id: 'wintrchess-lib',
    name: 'wintrchess-lib',
    shortName: 'WintrLib',
    sourceLabel: 'WintrCat/wintrchess-lib (6b434a46)',
    sourceUrl: 'https://github.com/WintrCat/wintrchess-lib/blob/master/src/classify/lib/classifications/brilliant-move.ts',
    license: 'GPL-3.0',
    kind: 'adapted-rules',
    summary: 'k=0.00368208, min SEE loss ≥ 2, +700 cp gate, dangerLevels (-1 tol + mate-in-1), trapped filter.',
  },
  {
    id: 'freechess-legacy',
    name: 'Freechess Legacy',
    shortName: 'Freechess',
    sourceLabel: 'WintrCat/freechess (c5933267)',
    sourceUrl: 'https://github.com/WintrCat/freechess/blob/master/src/lib/classification.ts',
    license: 'GPL-3.0',
    kind: 'adapted-rules',
    summary: 'Legacy quadratic cp-loss BEST cutoff + hanging piece + no check/promo + <+700 alt.',
  },
  {
    id: 'wazir',
    name: 'Wazir',
    shortName: 'Wazir',
    sourceLabel: 'shreyashchandra/Wazir (a0fd308a)',
    sourceUrl: 'https://github.com/shreyashchandra/Wazir/blob/main/web/src/lib/classify.ts',
    license: 'See repo',
    kind: 'adapted-rules',
    summary: 'Simple hanging piece sacrifice + ≤2% win% loss + playedWin ≥ 45% + bestWin < 97%.',
  },
  {
    id: 'chess-analyzer-v2',
    name: 'Chess-Analyzer- V2',
    shortName: 'Analyzer V2',
    sourceLabel: 'Krrish-Verma/Chess-Analyzer- (051efa6a)',
    sourceUrl: 'https://github.com/Krrish-Verma/Chess-Analyzer-/blob/main/src/config/classification.ts',
    license: 'Open source',
    kind: 'adapted-rules',
    summary: 'Rating-scaled logistic EP, loss ≤ 0.02, sac ≥ 1.75 pawns, compEP ≥ 0.48, alt < 0.94.',
  },
  {
    id: 'en-croissant',
    name: 'En Croissant',
    shortName: 'En Croissant',
    sourceLabel: 'franciscoBSalgueiro/en-croissant',
    sourceUrl: 'https://github.com/franciscoBSalgueiro/en-croissant',
    license: 'GPL-3.0',
    kind: 'adapted-rules',
    summary: 'Clear #1 move (>10 win% ahead of PV2) + material sacrifice > 1 pawn.',
  },
  {
    id: 'chesskit',
    name: 'Chesskit ("Splendid")',
    shortName: 'Chesskit',
    sourceLabel: 'GuillaumeSD/Chesskit',
    sourceUrl: 'https://github.com/GuillaumeSD/Chesskit',
    license: 'MIT',
    kind: 'adapted-rules',
    summary: 'Loss ≤ 2 win%, PV material drop or sacrifice, not losing (≥45%), alt ≤ 97%.',
  },
];

const LICHESS_SLOPE = 0.00368208;
const WINTR_SLOPE = 0.0035;

function epFromLine(line: EngineLineEvidence, slope = LICHESS_SLOPE): number {
  if (line.mate !== null) {
    return line.mate > 0 ? 1 : line.mate < 0 ? 0 : 0.5;
  }
  const cp = line.cp ?? 0;
  return 1 / (1 + Math.exp(-slope * cp));
}

function decisiveSlopeWtp(rating: number | null): number {
  if (!rating) return LICHESS_SLOPE;
  const f = rating <= 2600 ? 0.73 : rating >= 3000 ? 1 : 0.73 + ((rating - 2600) / 400) * 0.27;
  return LICHESS_SLOPE * f;
}

function lineToUserEvidence(
  score: UciScore,
  sideToMove: 'w' | 'b',
  userColor: 'w' | 'b',
  pv: string[],
  fallbackUci = ''
): EngineLineEvidence {
  const cp = scoreToUserCentipawns(score, sideToMove, userColor);
  const mate =
    score.type === 'mate'
      ? score.value === 0
        ? sideToMove === userColor
          ? -1
          : 1
        : score.value * (sideToMove === userColor ? 1 : -1)
      : null;
  return {
    score,
    cp,
    mate,
    pv,
    uci: pv[0] ?? fallbackUci,
  };
}

function toWhitePovLine(line: EngineLineEvidence, userColor: 'w' | 'b'): {
  cp?: number;
  mate?: number;
  moves: string[];
} {
  const sign = userColor === 'w' ? 1 : -1;
  if (line.mate !== null) {
    return { mate: line.mate * sign, moves: line.pv };
  }
  return { cp: (line.cp ?? 0) * sign, moves: line.pv };
}

function scoreCpApprox(line: EngineLineEvidence): number {
  if (line.mate !== null) {
    return line.mate > 0 ? 10000 - Math.min(99, Math.abs(line.mate)) : -10000 + Math.min(99, Math.abs(line.mate));
  }
  return line.cp ?? 0;
}

function isTopMove(ev: SharedMoveEvidence): boolean {
  return Boolean(ev.beforeLines[0] && ev.beforeLines[0].uci === ev.lan);
}

function evalOursV3(ev: SharedMoveEvidence): BrilliantAlgoResult {
  if (ev.oursOutcome) {
    return {
      id: 'ours-v3',
      isBrilliant: ev.oursOutcome.isBrilliant,
      scoreLabel: `EP loss ${(ev.oursOutcome.epLost * 100).toFixed(1)}%`,
      reason: ev.oursOutcome.reason,
      gates: [
        {
          label: 'Step 1 (SEE ≥ 2)',
          passed: ev.oursOutcome.rejectedAt !== 'step-1',
          detail: ev.oursOutcome.rejectedAt === 'step-1' ? 'Rejected before engine' : 'Passed',
        },
        {
          label: 'EP loss ≤ 2%',
          passed: ev.oursOutcome.epLost <= BRILLIANT_CONFIG.MAX_EP_LOSS,
          detail: `${(ev.oursOutcome.epLost * 100).toFixed(2)}%`,
        },
        {
          label: 'EP after ≥ 45%',
          passed: ev.oursOutcome.epPlayed >= BRILLIANT_CONFIG.MIN_EP_AFTER_MOVE,
          detail: `${(ev.oursOutcome.epPlayed * 100).toFixed(1)}%`,
        },
        {
          label: 'Alt EP < 92%',
          passed: ev.oursOutcome.epAlt < BRILLIANT_CONFIG.MAX_BEST_ALT_EP,
          detail: `${(ev.oursOutcome.epAlt * 100).toFixed(1)}%`,
        },
        {
          label: 'Real sac (d14)',
          passed: ev.oursOutcome.rejectedAt !== 'real-sacrifice' && ev.oursOutcome.rejectedAt !== 'step-1',
          detail: ev.oursOutcome.rejectedAt === 'real-sacrifice' ? 'Won back within 2 moves' : 'OK / N/A',
        },
      ],
    };
  }
  const epBest = ev.beforeLines[0] ? epFromLine(ev.beforeLines[0]) : 0.5;
  const epPlayed = epFromLine(ev.playedLine);
  const altLine = ev.beforeLines.find((l) => l.uci !== ev.lan);
  const epAlt = altLine ? epFromLine(altLine) : epPlayed;
  const epLost = Math.max(0, epBest - epPlayed);
  const ok = epLost <= 0.02 && epPlayed >= 0.45 && epAlt < 0.92;
  return {
    id: 'ours-v3',
    isBrilliant: ok,
    scoreLabel: `EP loss ${(epLost * 100).toFixed(1)}%`,
    reason: ok ? 'Passed EP gates (full d14 check not provided).' : `Failed EP gate (loss ${(epLost * 100).toFixed(1)}%, after ${(epPlayed * 100).toFixed(1)}%, alt ${(epAlt * 100).toFixed(1)}%).`,
    gates: [
      { label: 'EP loss ≤ 2%', passed: epLost <= 0.02, detail: `${(epLost * 100).toFixed(2)}%` },
      { label: 'EP after ≥ 45%', passed: epPlayed >= 0.45, detail: `${(epPlayed * 100).toFixed(1)}%` },
      { label: 'Alt EP < 92%', passed: epAlt < 0.92, detail: `${(epAlt * 100).toFixed(1)}%` },
    ],
  };
}

function evalMuteExchangeV8(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const res = ev.muteExchangeOutcome;
  if (!res) {
    return {
      id: 'mute-exchange-v8',
      isBrilliant: false,
      scoreLabel: 'N/A',
      reason: 'Model not loaded for this evaluation.',
      gates: [],
    };
  }
  if (res.error) {
    return {
      id: 'mute-exchange-v8',
      isBrilliant: false,
      scoreLabel: 'Error',
      reason: res.error,
      gates: [],
    };
  }
  const pct = (res.score * 100).toFixed(1);
  const cut = (res.cutoff * 100).toFixed(1);
  return {
    id: 'mute-exchange-v8',
    isBrilliant: res.brilliant,
    scoreLabel: res.candidate ? `${pct}% / ${cut}%` : 'Non-cand',
    reason: !res.candidate
      ? 'Did not pass Mute Exchange SEE ≥ 2 offer test.'
      : res.brilliant
        ? `Model probability ${pct}% ≥ cutoff ${cut}%.`
        : `Model probability ${pct}% < cutoff ${cut}%.`,
    gates: [
      { label: 'SEE ≥ 2 offer', passed: res.candidate, detail: res.candidate ? 'Passed' : 'Failed' },
      { label: `Score ≥ ${cut}%`, passed: res.brilliant, detail: res.candidate ? `${pct}%` : '—' },
    ],
  };
}

function evalWhatsthisposition(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const slope = decisiveSlopeWtp(ev.userRating);
  const topPlayed = isTopMove(ev);
  const epBefore = ev.beforeLines[0] ? epFromLine(ev.beforeLines[0], LICHESS_SLOPE) : 0.5;
  const openEp = epFromLine(ev.playedLine, slope);
  const open = openEp >= 0.45 && !ev.isCheckBefore && ev.promotion !== 'q';

  const sac = detectSacrificeWhatsthisposition(ev.fenBefore, ev.lan, ev.fenPrevious);
  const second = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const quiet = ev.quietLine ?? (second && !detectSacrificeWhatsthisposition(ev.fenBefore, second.uci, ev.fenPrevious).length ? second : second);

  const margin = quiet ? epBefore - epFromLine(quiet, LICHESS_SLOPE) : 1;
  const needed = !quiet || margin >= 0.01;
  const decidedWithout = quiet ? epFromLine(quiet, slope) >= 0.93 : openEp >= 0.93;
  const ok = open && topPlayed && sac.length > 0 && needed && !decidedWithout;

  return {
    id: 'whatsthisposition',
    isBrilliant: ok,
    scoreLabel: `slope×${(slope / LICHESS_SLOPE).toFixed(2)}`,
    reason: ok
      ? `Sound top sacrifice (${sac.map((p) => p.square).join(', ')}); margin ${(margin * 100).toFixed(1)}% vs quiet alt.`
      : !topPlayed
        ? 'Not engine #1 move.'
        : !open
          ? `Gate failed (rating-EP ${(openEp * 100).toFixed(1)}%, check=${ev.isCheckBefore}, promo=${ev.promotion ?? 'no'}).`
          : sac.length === 0
            ? 'No fresh non-trapped, non-backfiring sacrifice detected.'
            : decidedWithout
              ? 'Quiet alternative already decided (≥ 93% rating-EP).'
              : `Quiet alternative too close (${(margin * 100).toFixed(1)}% < 1.0%).`,
    gates: [
      { label: 'Top move', passed: topPlayed, detail: ev.beforeLines[0]?.uci ?? '—' },
      { label: 'Open (≥45% rEP)', passed: open, detail: `${(openEp * 100).toFixed(1)}%` },
      { label: 'Sacrifice', passed: sac.length > 0, detail: sac.length > 0 ? sac.map((p) => `${p.type}@${p.square}`).join(',') : 'None' },
      { label: 'Quiet margin ≥ 1%', passed: needed, detail: quiet ? `${(margin * 100).toFixed(1)}%` : 'No alt' },
      { label: 'Alt not decided', passed: !decidedWithout, detail: quiet ? `${(epFromLine(quiet, slope) * 100).toFixed(1)}%` : '—' },
    ],
  };
}

function evalWintrChess(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const second = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const secondCp = second ? scoreCpApprox(second) : scoreCpApprox(ev.playedLine);
  const afterCp = scoreCpApprox(ev.playedLine);
  const winAfter = epFromLine(ev.playedLine, WINTR_SLOPE);

  const notTooWinning = second ? !(second.mate === null && secondCp >= 700) : !(ev.playedLine.mate === null && afterCp >= 700);
  const important = notTooWinning && afterCp >= 0 && ev.promotion !== 'q' && !ev.isCheckBefore;
  const capturedVal = ev.captured ? PIECE_VALUE[ev.captured] : 0;
  const prevUnsafe = getUnsafePiecesWintr(ev.fenBefore, ev.userColor, 0);
  const unsafe = getUnsafePiecesWintr(ev.fenAfter, ev.userColor, capturedVal);
  const notRetreated = ev.isCheckAfter || unsafe.length >= prevUnsafe.length;

  const dangerProtected =
    unsafe.length > 0 &&
    unsafe.every((u) => allCapturesBackfire(ev.fenAfter, u, { includeMateInOne: true }));

  const trappedAfter = unsafe.filter((u) => isTrappedSee(ev.fenAfter, u.square, ev.userColor));
  const trappedBefore = prevUnsafe.filter((u) => isTrappedSee(ev.fenBefore, u.square, ev.userColor));
  const movedWasTrapped = trappedBefore.some((u) => u.square === ev.from);
  const notTrapped =
    !movedWasTrapped &&
    trappedAfter.length < unsafe.length &&
    trappedAfter.length >= trappedBefore.length;

  const topOrBestBand = isTopMove(ev) || epFromLine(ev.beforeLines[0] ?? ev.playedLine, WINTR_SLOPE) - winAfter < 0.01;
  const ok = topOrBestBand && important && !ev.promotion && unsafe.length > 0 && notRetreated && !dangerProtected && notTrapped;

  return {
    id: 'wintrchess',
    isBrilliant: ok,
    scoreLabel: `after ${ev.playedLine.mate !== null ? `#${ev.playedLine.mate}` : `${afterCp}cp`}`,
    reason: ok
      ? `WintrChess brilliant (${unsafe.map((p) => `${p.type}@${p.square}`).join(', ')}).`
      : !topOrBestBand
        ? 'Not top/best move (<1% WPL).'
        : !important
          ? 'Failed criticalMove gate (check, queen promo, <0cp, or alt≥+700).'
          : unsafe.length === 0
            ? 'No unsafe piece > captured value.'
            : !notRetreated
              ? 'Reduced number of unsafe pieces (moved to safety).'
              : dangerProtected
                ? 'Blocked by dangerLevels (counter-threat or mate-in-1).'
                : 'Blocked by trapped-piece check.',
    gates: [
      { label: 'Best (<1% WPL)', passed: topOrBestBand, detail: topOrBestBand ? 'Yes' : 'No' },
      { label: 'Important gate', passed: important, detail: notTooWinning ? `cp=${afterCp}` : `alt=${secondCp}cp` },
      { label: 'Unsafe pieces', passed: unsafe.length > 0, detail: `${unsafe.length}` },
      { label: 'No danger levels', passed: !dangerProtected, detail: dangerProtected ? 'Protected' : 'Clear' },
      { label: 'Not trapped', passed: notTrapped, detail: notTrapped ? 'Clear' : 'Trapped' },
    ],
  };
}

function evalWintrChessLib(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const winningWp = 1 / (1 + Math.exp(-LICHESS_SLOPE * 700));
  const second = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const afterWp = epFromLine(ev.playedLine, LICHESS_SLOPE);
  const secondWp = second ? epFromLine(second, LICHESS_SLOPE) : 0;
  const afterCp = scoreCpApprox(ev.playedLine);

  const important =
    !ev.isCheckBefore &&
    ev.promotion !== 'q' &&
    afterWp < winningWp &&
    (!second || secondWp < winningWp);

  const capturedVal = ev.captured ? PIECE_VALUE[ev.captured] : 0;
  const prevHanging = getUnsafePiecesSee(ev.fenBefore, ev.userColor, 1);
  const hanging = getUnsafePiecesSee(ev.fenAfter, ev.userColor, 1 + capturedVal);
  const sumPrev = prevHanging.reduce((s, p) => s + p.seeLoss, 0);
  const sumAfter = hanging.reduce((s, p) => s + Math.max(0, p.seeLoss - capturedVal), 0);
  const notSafety = sumAfter >= sumPrev;

  const dangerProtected =
    hanging.length > 0 &&
    hanging.every((u) =>
      allCapturesBackfire(ev.fenAfter, u, { includeMateInOne: true, toleranceMinusOne: true })
    );

  const movedTrapped = isTrappedSee(ev.fenBefore, ev.from as never, ev.userColor);
  const allTrapped =
    hanging.length > 0 && hanging.every((u) => isTrappedSee(ev.fenAfter, u.square, ev.userColor));

  const bestWp = ev.beforeLines[0] ? epFromLine(ev.beforeLines[0], LICHESS_SLOPE) : afterWp;
  const isBest = isTopMove(ev) || bestWp - afterWp < 0.01;
  const ok =
    isBest &&
    important &&
    afterCp >= 0 &&
    hanging.length > 0 &&
    notSafety &&
    !dangerProtected &&
    !movedTrapped &&
    !allTrapped;

  return {
    id: 'wintrchess-lib',
    isBrilliant: ok,
    scoreLabel: `see≥2 (${sumAfter})`,
    reason: ok
      ? `Passed wintrchess-lib gates (${hanging.map((p) => p.square).join(', ')}).`
      : !isBest
        ? 'Not top/best move (<1% WPL).'
        : !important
          ? 'Failed isMoveImportant (check, queen promo, or ≥+700 wp).'
          : afterCp < 0
            ? 'Position worse than 0.00 after move.'
            : hanging.length === 0
              ? 'No piece hanging with SEE ≥ 2.'
              : !notSafety
                ? `Less hanging material than before (${sumAfter} < ${sumPrev}).`
                : dangerProtected
                  ? 'Blocked by danger levels (incl. -1 tolerance / mate-in-1).'
                  : 'Blocked by trapped-piece filter.',
    gates: [
      { label: 'Best (<1% WPL)', passed: isBest, detail: isBest ? 'Yes' : 'No' },
      { label: 'Important (<+700)', passed: important, detail: `wp=${(afterWp * 100).toFixed(1)}%` },
      { label: 'SEE ≥ 2 hanging', passed: hanging.length > 0, detail: `${hanging.length} (Σ=${sumAfter})` },
      { label: 'No danger levels', passed: !dangerProtected, detail: dangerProtected ? 'Blocked' : 'Clear' },
      { label: 'Not trapped', passed: !movedTrapped && !allTrapped, detail: movedTrapped ? 'Origin trapped' : 'OK' },
    ],
  };
}

function evalFreechessLegacy(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const bestCp = ev.beforeLines[0] ? scoreCpApprox(ev.beforeLines[0]) : 0;
  const playedCp = scoreCpApprox(ev.playedLine);
  const prevAbs = Math.abs(bestCp);
  const tBest = Math.max(0, 0.0001 * prevAbs ** 2 + 0.0236 * prevAbs - 3.7143);
  const isBest = isTopMove(ev) || Math.max(0, bestCp - playedCp) <= tBest;

  const second = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const winningAnyways = Boolean(
    second &&
      ((second.mate === null && scoreCpApprox(second) >= 700) ||
        (second.mate !== null && ev.beforeLines[0]?.mate !== null))
  );

  const capturedVal = ev.captured ? PIECE_VALUE[ev.captured] : 0;
  const hanging = getUnsafePiecesWintr(ev.fenAfter, ev.userColor, capturedVal);
  const dangerBlocked =
    hanging.length > 0 &&
    hanging.every((u) => allCapturesBackfire(ev.fenAfter, u, { includeMateInOne: u.value < 5 }));

  const ok =
    isBest &&
    playedCp >= 0 &&
    !ev.promotion &&
    !ev.isCheckBefore &&
    !winningAnyways &&
    hanging.length > 0 &&
    !dangerBlocked;

  return {
    id: 'freechess-legacy',
    isBrilliant: ok,
    scoreLabel: `tBest=${Math.round(tBest)}cp`,
    reason: ok
      ? `Passed legacy quadratic BEST + hanging piece (${hanging[0].square}).`
      : !isBest
        ? `cpLoss ${Math.max(0, bestCp - playedCp)} > tBest ${Math.round(tBest)}.`
        : playedCp < 0
          ? 'Eval < 0 cp after move.'
          : winningAnyways
            ? 'Already winning anyways (alt ≥ +700 or both mates).'
            : ev.isCheckBefore || ev.promotion
              ? 'Check escape or promotion excluded.'
              : hanging.length === 0
                ? 'No hanging non-pawn piece > captured.'
                : 'Counter-threat / mate-in-1 guard.',
    gates: [
      { label: 'Quad BEST', passed: isBest, detail: `tBest=${Math.round(tBest)}cp` },
      { label: 'Not winning anyways', passed: !winningAnyways, detail: winningAnyways ? 'Yes' : 'No' },
      { label: 'Eval ≥ 0', passed: playedCp >= 0, detail: `${playedCp}cp` },
      { label: 'Hanging piece', passed: hanging.length > 0 && !dangerBlocked, detail: `${hanging.length}` },
    ],
  };
}

function evalWazir(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const bestWin = (ev.beforeLines[0] ? epFromLine(ev.beforeLines[0]) : 0.5) * 100;
  const playedWin = epFromLine(ev.playedLine) * 100;
  const winLoss = Math.max(0, bestWin - playedWin);
  const nearBest = isTopMove(ev) || winLoss <= 2;
  const sac = isSacrificeWazir(ev.fenBefore, ev.lan);
  const ok = nearBest && sac && playedWin >= 45 && bestWin < 97;

  return {
    id: 'wazir',
    isBrilliant: ok,
    scoreLabel: `loss ${winLoss.toFixed(1)}%`,
    reason: ok
      ? `Wazir sacrifice (playedWin ${playedWin.toFixed(1)}%, bestWin ${bestWin.toFixed(1)}%).`
      : !nearBest
        ? `winLoss ${winLoss.toFixed(1)}% > 2%.`
        : !sac
          ? 'isSacrifice returned false.'
          : playedWin < 45
            ? `playedWin ${playedWin.toFixed(1)}% < 45%.`
            : `bestWin ${bestWin.toFixed(1)}% ≥ 97%.`,
    gates: [
      { label: 'Near best (≤2%)', passed: nearBest, detail: `${winLoss.toFixed(1)}%` },
      { label: 'isSacrifice', passed: sac, detail: sac ? 'Yes' : 'No' },
      { label: 'playedWin ≥ 45%', passed: playedWin >= 45, detail: `${playedWin.toFixed(1)}%` },
      { label: 'bestWin < 97%', passed: bestWin < 97, detail: `${bestWin.toFixed(1)}%` },
    ],
  };
}

function evalChessAnalyzerV2(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const epLine = (line: EngineLineEvidence) =>
    line.mate !== null ? (line.mate > 0 ? 0.999 : 0.001) : chessAnalyzerExpectedPoints(line.cp ?? 0, ev.userRating);
  const epBest = ev.beforeLines[0] ? epLine(ev.beforeLines[0]) : 0.5;
  const epPlayed = epLine(ev.playedLine);
  const alt = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const epAlt = alt ? epLine(alt) : epPlayed;
  const loss = Math.max(0, epBest - epPlayed);
  const sacDrop = immediatePieceDropAfterCaptures(ev.fenBefore, ev.lan, ev.captured);
  const ok = loss <= 0.02 && sacDrop >= 1.75 && epPlayed >= 0.48 && epAlt < 0.94;

  return {
    id: 'chess-analyzer-v2',
    isBrilliant: ok,
    scoreLabel: `rEP ${(epPlayed * 100).toFixed(1)}%`,
    reason: ok
      ? `Rating-scaled V2 brilliant (drop ${sacDrop}p, rEP ${(epPlayed * 100).toFixed(1)}%).`
      : loss > 0.02
        ? `Rating-EP loss ${(loss * 100).toFixed(1)}% > 2%.`
        : sacDrop < 1.75
          ? `Material offer ${sacDrop} < 1.75 pawns.`
          : epPlayed < 0.48
            ? `compEP ${(epPlayed * 100).toFixed(1)}% < 48%.`
            : `Alternative already overwhelming (${(epAlt * 100).toFixed(1)}% ≥ 94%).`,
    gates: [
      { label: 'Loss ≤ 0.02', passed: loss <= 0.02, detail: `${(loss * 100).toFixed(2)}%` },
      { label: 'Sac ≥ 1.75p', passed: sacDrop >= 1.75, detail: `${sacDrop}p` },
      { label: 'compEP ≥ 0.48', passed: epPlayed >= 0.48, detail: `${(epPlayed * 100).toFixed(1)}%` },
      { label: 'Alt < 0.94', passed: epAlt < 0.94, detail: `${(epAlt * 100).toFixed(1)}%` },
    ],
  };
}

function evalEnCroissant(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const best = ev.beforeLines[0] ? epFromLine(ev.beforeLines[0]) : 0.5;
  const second = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const gap = second ? best - epFromLine(second) : 0;
  const dropBoard = immediatePieceDropAfterCaptures(ev.fenBefore, ev.lan, ev.captured);
  const pvDrop = pvSettledMaterialDelta(ev.fenBefore, ev.playedLine.pv, ev.userColor);
  const isSac = dropBoard > 1 || pvDrop <= -2;
  const top = isTopMove(ev);
  const ok = top && gap > 0.1 && isSac;

  return {
    id: 'en-croissant',
    isBrilliant: ok,
    scoreLabel: `gap ${(gap * 100).toFixed(1)}%`,
    reason: ok
      ? `Clear #1 (+${(gap * 100).toFixed(1)}% over PV2) with sacrifice.`
      : !top
        ? 'Not engine #1 move.'
        : gap <= 0.1
          ? `Gap to PV2 ${(gap * 100).toFixed(1)}% ≤ 10%.`
          : `No >1 pawn sacrifice (offer=${dropBoard}p, pv=${pvDrop}p).`,
    gates: [
      { label: 'Engine #1', passed: top, detail: top ? 'Yes' : 'No' },
      { label: 'PV2 gap > 10%', passed: gap > 0.1, detail: `${(gap * 100).toFixed(1)}%` },
      { label: 'Sac > 1 pawn', passed: isSac, detail: `offer=${dropBoard}, pv=${pvDrop}` },
    ],
  };
}

function evalChesskit(ev: SharedMoveEvidence): BrilliantAlgoResult {
  const best = ev.beforeLines[0] ? epFromLine(ev.beforeLines[0]) : 0.5;
  const played = epFromLine(ev.playedLine);
  const alt = ev.beforeLines.find((l) => l.uci !== ev.lan) ?? null;
  const altEp = alt ? epFromLine(alt) : played;
  const loss = Math.max(0, best - played);
  const pvDrop = pvSettledMaterialDelta(ev.fenBefore, ev.playedLine.pv, ev.userColor);
  const offer = immediatePieceDropAfterCaptures(ev.fenBefore, ev.lan, ev.captured);
  const isSac = pvDrop <= -2 || offer >= 2;
  const ok = loss <= 0.02 && isSac && played >= 0.45 && altEp <= 0.97;

  return {
    id: 'chesskit',
    isBrilliant: ok,
    scoreLabel: `pvΔ=${pvDrop}p`,
    reason: ok
      ? `Chesskit "Splendid" (loss ${(loss * 100).toFixed(1)}%, sac confirmed).`
      : loss > 0.02
        ? `win% loss ${(loss * 100).toFixed(1)}% > 2%.`
        : !isSac
          ? `No piece sacrifice (pvΔ=${pvDrop}p, offer=${offer}p).`
          : played < 0.45
            ? `Losing after move (${(played * 100).toFixed(1)}% < 45%).`
            : `Alternative already > 97%.`,
    gates: [
      { label: 'Loss ≤ 2%', passed: loss <= 0.02, detail: `${(loss * 100).toFixed(2)}%` },
      { label: 'Piece sac', passed: isSac, detail: `pvΔ=${pvDrop}, offer=${offer}` },
      { label: 'Not losing (≥45%)', passed: played >= 0.45, detail: `${(played * 100).toFixed(1)}%` },
      { label: 'Alt ≤ 97%', passed: altEp <= 0.97, detail: `${(altEp * 100).toFixed(1)}%` },
    ],
  };
}

export function evaluateAllBrilliantAlgorithms(ev: SharedMoveEvidence): BrilliantAlgoResult[] {
  return [
    evalOursV3(ev),
    evalMuteExchangeV8(ev),
    evalWhatsthisposition(ev),
    evalWintrChess(ev),
    evalWintrChessLib(ev),
    evalFreechessLegacy(ev),
    evalWazir(ev),
    evalChessAnalyzerV2(ev),
    evalEnCroissant(ev),
    evalChesskit(ev),
  ];
}

/**
 * Lazy-loads the pulled Dash1971/open-brilly-finder Mute Exchange v8 GBDT model
 * so the 480 KB model JSON stays out of the main app bundle.
 */
export async function runMuteExchangeV8(
  ev: Pick<SharedMoveEvidence, 'fenPrevious' | 'fenBefore' | 'fenAfter' | 'userColor' | 'lan' | 'beforeLines' | 'afterTopLine'>
): Promise<NonNullable<SharedMoveEvidence['muteExchangeOutcome']>> {
  try {
    const mod = await import('./upstream/open-brilly-finder/noSweatBrilliantExchange');
    const positions = ev.fenPrevious
      ? [ev.fenPrevious, ev.fenBefore, ev.fenAfter]
      : [ev.fenBefore, ev.fenAfter];
    const beforeLines = ev.beforeLines.map((l) => toWhitePovLine(l, ev.userColor));
    const afterLines = ev.afterTopLine ? [toWhitePovLine(ev.afterTopLine, ev.userColor)] : [];
    if (beforeLines.length === 0 || afterLines.length === 0) {
      return { candidate: false, score: 0, brilliant: false, cutoff: mod.exchangeModel.cutoff, error: 'Missing engine lines.' };
    }
    const decision = mod.evaluateBrilliantExchange(positions, beforeLines, afterLines, ev.lan);
    return {
      candidate: decision.candidate,
      score: decision.score,
      brilliant: decision.brilliant,
      cutoff: mod.exchangeModel.cutoff,
    };
  } catch (err) {
    return {
      candidate: false,
      score: 0,
      brilliant: false,
      cutoff: 0.82,
      error: err instanceof Error ? err.message : 'Failed to evaluate Mute Exchange v8.',
    };
  }
}

export interface CollectEvidenceParams {
  fenPrevious?: string;
  fenBefore: string;
  san: string;
  userRating: number | null;
  depth?: number;
  engineVariant?: StockfishVariant;
  engine: UciEngineAdapter;
  signal?: AbortSignal;
  includeOursFullCheck?: boolean;
}

/**
 * Runs Stockfish ONCE per position (plus optional depth-14 follow-up for ours-v3
 * and optional quiet-move search for whatsthisposition when PV2 is also a sacrifice),
 * then computes SharedMoveEvidence ready for all 10 detectors.
 */
export async function collectSharedMoveEvidence(
  params: CollectEvidenceParams
): Promise<SharedMoveEvidence> {
  const {
    fenPrevious,
    fenBefore,
    san,
    userRating,
    depth = 14,
    engineVariant = DEFAULT_ENGINE_VARIANT,
    engine,
    signal,
    includeOursFullCheck = true,
  } = params;

  const chess = new Chess(fenBefore);
  const legalMovesCount = chess.moves().length;
  const isCheckBefore = chess.inCheck();
  const move = chess.move(san);
  if (!move) {
    throw new Error(`Illegal move "${san}" for FEN: ${fenBefore}`);
  }

  const userColor = move.color;
  const fenAfter = chess.fen();
  const isCheckAfter = chess.inCheck();
  const isCheckmateAfter = chess.isCheckmate();

  // 1) MultiPV 2 on fenBefore
  const beforeRes = await engine.analyzePosition(fenBefore, depth, 2, signal);
  const sideBefore = fenSideToMove(fenBefore);
  const beforeLines: EngineLineEvidence[] = beforeRes.lines
    .filter((l) => l.score)
    .map((l) => lineToUserEvidence(l.score, sideBefore, userColor, l.pv, beforeRes.bestMove ?? ''));

  // 2) Played move eval at identical depth
  const matched = beforeLines.find((l) => l.uci === move.lan);
  let playedLine: EngineLineEvidence;
  if (matched) {
    playedLine = matched;
  } else {
    const playedRes = await engine.analyzePosition(fenBefore, depth, 1, signal, {
      searchMoves: [move.lan],
    });
    const pLine = playedRes.lines[0];
    if (!pLine?.score) {
      throw new Error(`Engine returned no score for ${san}`);
    }
    playedLine = lineToUserEvidence(pLine.score, sideBefore, userColor, pLine.pv, move.lan);
  }

  // 3) Top reply on fenAfter (for Mute Exchange v8 + reply context)
  let afterTopLine: EngineLineEvidence | null = null;
  if (!isCheckmateAfter && !chess.isDraw()) {
    const afterRes = await engine.analyzePosition(fenAfter, Math.max(8, depth - 2), 1, signal);
    const aLine = afterRes.lines[0];
    if (aLine?.score) {
      afterTopLine = lineToUserEvidence(aLine.score, fenSideToMove(fenAfter), userColor, aLine.pv, afterRes.bestMove ?? '');
    }
  } else if (isCheckmateAfter) {
    afterTopLine = {
      score: { type: 'mate', value: 0 },
      cp: null,
      mate: 1,
      pv: [],
      uci: '',
    };
  }

  // 4) Quiet-move search when PV2 is also a sacrifice (for whatsthisposition)
  let quietLine: EngineLineEvidence | null = null;
  const pv2 = beforeLines.find((l) => l.uci !== move.lan);
  if (pv2 && detectSacrificeWhatsthisposition(fenBefore, pv2.uci, fenPrevious).length > 0) {
    const quietMoves = new Chess(fenBefore)
      .moves({ verbose: true })
      .filter((m) => m.lan !== move.lan && !detectSacrificeWhatsthisposition(fenBefore, m.lan, fenPrevious).length)
      .map((m) => m.lan);
    if (quietMoves.length > 0) {
      const qRes = await engine.analyzePosition(fenBefore, Math.max(8, depth - 2), 1, signal, {
        searchMoves: quietMoves,
      });
      if (qRes.lines[0]?.score) {
        quietLine = lineToUserEvidence(qRes.lines[0].score, sideBefore, userColor, qRes.lines[0].pv, qRes.bestMove ?? '');
      }
    }
  }

  // 5) Full ours-v3 outcome (reuses production pipeline so comparison is 100% authentic)
  let oursOutcome: SharedMoveEvidence['oursOutcome'];
  if (includeOursFullCheck) {
    const cand = analyzePositionSacrifice({
      fenBefore,
      san: move.san,
      ply: 20,
      moveNumber: Number(fenBefore.split(' ')[5]) || 1,
      userColor,
    });
    if (!cand) {
      const epBest = beforeLines[0] ? scoreToExpectedPoints(beforeLines[0].score, sideBefore, userColor) : 0.5;
      const epPlayed = scoreToExpectedPoints(playedLine.score, sideBefore, userColor);
      const alt = beforeLines.find((l) => l.uci !== move.lan);
      const epAlt = alt ? scoreToExpectedPoints(alt.score, sideBefore, userColor) : epPlayed;
      oursOutcome = {
        isBrilliant: false,
        rejectedAt: 'step-1',
        reason: 'Rejected at Step 1 (sacrifice filter: net SEE < 2, book, check, or trapped).',
        epLost: Math.max(0, epBest - epPlayed),
        epPlayed,
        epAlt,
      };
    } else {
      const res = await evaluateCandidateWithEngine(cand, userRating, engine, signal);
      oursOutcome = {
        isBrilliant: res.isBrilliant,
        rejectedAt: res.rejectedAt,
        reason: res.isBrilliant
          ? `Passed all v3.1.0 gates (accepted line: ${res.acceptedLineSan.slice(0, 5).join(' ') || 'forced'}).`
          : `Rejected at ${res.rejectedAt} (epLost=${(res.epLost * 100).toFixed(1)}%, epPlayed=${(res.epPlayed * 100).toFixed(1)}%).`,
        epLost: res.epLost,
        epPlayed: res.epPlayed,
        epAlt: res.epBestAlternative,
      };
    }
  }

  // 6) Lazy-loaded Mute Exchange v8 (pulled GBDT model)
  const muteExchangeOutcome = await runMuteExchangeV8({
    fenPrevious,
    fenBefore,
    fenAfter,
    userColor,
    lan: move.lan,
    beforeLines,
    afterTopLine,
  });

  return {
    fenPrevious,
    fenBefore,
    fenAfter,
    san: move.san,
    lan: move.lan,
    from: move.from,
    to: move.to,
    piece: move.piece as PieceLetter,
    captured: move.captured as PieceLetter | undefined,
    promotion: move.promotion as PieceLetter | undefined,
    isCheckBefore,
    isCheckAfter,
    isCheckmateAfter,
    userColor,
    userRating,
    legalMovesCount,
    depth,
    engineVariant,
    beforeLines,
    playedLine,
    afterTopLine,
    quietLine,
    oursOutcome,
    muteExchangeOutcome,
  };
}
