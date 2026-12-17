import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import type { BrilliantMove } from '../types/chess';
import { ChessMiniBoard } from './ChessMiniBoard';
import {
  formatAcceptedLine,
  formatEvalSummary,
  formatMoveNotation,
  formatPieceName,
  formatTimeClassLabel,
  formatUnixDate,
} from '../utils/formatters';

interface ParsedStep {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  from: string;
  to: string;
  fen: string;
}

interface GameReplayModalProps {
  move: BrilliantMove;
  allBrilliantsInGame: BrilliantMove[];
  onClose: () => void;
}

export const GameReplayModal: React.FC<GameReplayModalProps> = ({
  move,
  allBrilliantsInGame,
  onClose,
}) => {
  const { startFen, steps } = useMemo(() => {
    const chess = new Chess();
    try {
      chess.loadPgn(move.pgn);
    } catch {
      return { startFen: move.fenAfter, steps: [] as ParsedStep[] };
    }
    const history = chess.history({ verbose: true });
    const startFen = history[0]?.before ?? new Chess().fen();
    const parsed: ParsedStep[] = history.map((h, idx) => ({
      ply: idx + 1,
      moveNumber: Math.floor(idx / 2) + 1,
      color: h.color,
      san: h.san,
      from: h.from,
      to: h.to,
      fen: h.after,
    }));
    return { startFen, steps: parsed };
  }, [move.pgn, move.fenAfter]);

  const [currentPly, setCurrentPly] = useState<number>(() =>
    steps.length > 0 ? Math.min(move.ply, steps.length) : 0
  );
  const [orientation, setOrientation] = useState<'white' | 'black'>(
    move.userColor === 'w' ? 'white' : 'black'
  );

  useEffect(() => {
    setCurrentPly(steps.length > 0 ? Math.min(move.ply, steps.length) : 0);
    setOrientation(move.userColor === 'w' ? 'white' : 'black');
  }, [move, steps.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPly((p) => Math.min(steps.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCurrentPly(steps.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, steps.length]);

  const brilliantPlyMap = useMemo(() => {
    const map = new Map<number, BrilliantMove>();
    for (const b of allBrilliantsInGame) {
      map.set(b.ply, b);
    }
    return map;
  }, [allBrilliantsInGame]);

  const activeStep = currentPly > 0 ? steps[currentPly - 1] : null;
  const activeFen = activeStep ? activeStep.fen : startFen;
  const activeBrilliant = brilliantPlyMap.get(currentPly);

  const movePairs = useMemo(() => {
    const pairs: Array<{
      moveNumber: number;
      white?: ParsedStep;
      black?: ParsedStep;
    }> = [];
    for (let i = 0; i < steps.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: steps[i],
        black: steps[i + 1],
      });
    }
    return pairs;
  }, [steps]);

  const evalLabel = useMemo(() => {
    if (move.mateAfter !== null) {
      return move.mateAfter > 0 ? `M${move.mateAfter}` : `-M${Math.abs(move.mateAfter)}`;
    }
    if (move.scoreCpAfter !== null) {
      const pawns = move.scoreCpAfter / 100;
      return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
    }
    return '—';
  }, [move]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Game replay: ${formatMoveNotation(move.moveNumber, move.userColor, move.san)}!!`}
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2.5 py-0.5 font-mono text-sm font-bold text-teal-300 ring-1 ring-teal-400/40">
              {formatMoveNotation(move.moveNumber, move.userColor, move.san)}!!
            </span>
            <span className="text-sm font-medium text-slate-200">
              vs {move.opponentUsername}
              {move.opponentRating ? ` (${move.opponentRating})` : ''}
            </span>
            <span className="text-xs text-slate-400">
              • {formatTimeClassLabel(move.timeClass)} • {formatUnixDate(move.endTime)} •{' '}
              {move.resultLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close board replay"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-full max-w-[440px]">
              <ChessMiniBoard
                id={`replay-${move.id}`}
                fen={activeFen}
                orientation={orientation}
                fromSquare={activeStep?.from}
                toSquare={activeStep?.to}
                showBrilliantBadge={Boolean(activeBrilliant)}
                showNotation={true}
              />
            </div>

            {/* Playback controls */}
            <div className="flex w-full max-w-[440px] items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPly(0)}
                  disabled={currentPly === 0}
                  className="rounded-lg p-2 text-slate-300 transition hover:bg-slate-800 disabled:opacity-35"
                  aria-label="First move"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPly((p) => Math.max(0, p - 1))}
                  disabled={currentPly === 0}
                  className="rounded-lg p-2 text-slate-300 transition hover:bg-slate-800 disabled:opacity-35"
                  aria-label="Previous move"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPly((p) => Math.min(steps.length, p + 1))}
                  disabled={currentPly >= steps.length}
                  className="rounded-lg p-2 text-slate-300 transition hover:bg-slate-800 disabled:opacity-35"
                  aria-label="Next move"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPly(steps.length)}
                  disabled={currentPly >= steps.length}
                  className="rounded-lg p-2 text-slate-300 transition hover:bg-slate-800 disabled:opacity-35"
                  aria-label="Last move"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCurrentPly(move.ply)}
                className="rounded-lg bg-teal-500/15 px-2.5 py-1.5 text-xs font-semibold text-teal-300 transition hover:bg-teal-500/25"
              >
                Jump to !!
              </button>

              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
                aria-label="Flip board"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>

          {/* Right sidebar: Why brilliant? + move list */}
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-teal-500/25 bg-teal-950/20 p-3.5 text-xs">
              <div className="mb-2 flex items-center justify-between font-semibold uppercase tracking-wider text-teal-300">
                <span>Why brilliant?</span>
                {move.acceptedLineForcedMate && (
                  <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] text-teal-200">
                    Forced Mate
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-slate-300">
                <div>
                  <span className="text-slate-400">Sacrificed:</span>{' '}
                  <span className="font-semibold text-slate-100">
                    {formatPieceName(move.sacrificedPiece)} ({move.sacrificedSquare})
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Best Move:</span>{' '}
                  <span className="font-mono font-semibold text-slate-100">
                    {move.bestMoveSan}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">EP Lost:</span>{' '}
                  <span className="font-mono font-semibold text-teal-300">
                    {move.epLost.toFixed(3)} ({(move.epLost * 100).toFixed(2)}%)
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Eval:</span>{' '}
                  <span className="font-mono font-semibold text-teal-300">
                    {formatEvalSummary(move.evalBefore)} → {formatEvalSummary(move.evalAfter ?? { cp: move.scoreCpAfter, mate: move.mateAfter })}
                  </span>
                </div>
              </div>
              <div className="mt-2.5 border-t border-teal-500/20 pt-2 text-slate-300">
                <div className="mb-0.5 text-[11px] font-medium text-slate-400">
                  If sacrifice is accepted:
                </div>
                <div className="font-mono text-[11px] text-teal-200">
                  {move.acceptedLineSan && move.acceptedLineSan.length > 0
                    ? formatAcceptedLine(
                        move.acceptedLineSan,
                        move.moveNumber,
                        move.userColor
                      )
                    : evalLabel}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Moves (Use ← / → keys)
              </div>
              <div className="space-y-1 font-mono text-xs">
                {movePairs.map((pair) => (
                  <div key={pair.moveNumber} className="grid grid-cols-[34px_1fr_1fr] gap-1">
                    <span className="py-1 text-slate-500">{pair.moveNumber}.</span>
                    {[pair.white, pair.black].map((step, idx) => {
                      if (!step) return <span key={idx} />;
                      const isCurrent = step.ply === currentPly;
                      const isBrilliant = brilliantPlyMap.has(step.ply);
                      return (
                        <button
                          key={step.ply}
                          type="button"
                          onClick={() => setCurrentPly(step.ply)}
                          className={`flex items-center justify-between rounded px-2 py-1 text-left transition ${
                            isCurrent
                              ? 'bg-teal-500 font-bold text-slate-950'
                              : isBrilliant
                              ? 'bg-teal-500/20 font-semibold text-teal-300 ring-1 ring-teal-500/40 hover:bg-teal-500/30'
                              : 'text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <span>{step.san}</span>
                          {isBrilliant && (
                            <span
                              className={`ml-1 text-[10px] font-extrabold ${
                                isCurrent ? 'text-slate-950' : 'text-teal-300'
                              }`}
                            >
                              !!
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <a
              href={move.gameUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-teal-500/50 hover:bg-slate-800"
            >
              View on Chess.com
              <ExternalLink className="h-4 w-4 text-teal-400" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
