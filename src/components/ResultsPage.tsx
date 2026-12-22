import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { STOCKFISH_VARIANTS } from '../config/brilliantConfig';
import type { AnalysisSummary } from '../engine/analysisRunner';
import type { BrilliantMove } from '../types/chess';
import {
  formatAcceptedLine,
  formatDurationMs,
  formatEvalSummary,
  formatMoveNotation,
  formatPieceGlyph,
  formatPieceName,
  formatTimeClassLabel,
  formatUnixDate,
} from '../utils/formatters';
import { downloadShareCardPng } from '../utils/shareCard';
import { ChartsSection } from './ChartsSection';
import { ChessMiniBoard } from './ChessMiniBoard';
import { GameReplayModal } from './GameReplayModal';

interface ResultsPageProps {
  summary: AnalysisSummary;
  onNewSearch: () => void;
}

export const ResultsPage: React.FC<ResultsPageProps> = ({ summary, onNewSearch }) => {
  const [selectedMove, setSelectedMove] = useState<BrilliantMove | null>(null);

  const brilliantsByGame = useMemo(() => {
    const map = new Map<string, BrilliantMove[]>();
    for (const b of summary.brilliants) {
      const list = map.get(b.gameUrl) ?? [];
      list.push(b);
      map.set(b.gameUrl, list);
    }
    return map;
  }, [summary.brilliants]);

  const initials = summary.username.slice(0, 2).toUpperCase();

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
      {/* Top Bar */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onNewSearch}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          New Analysis
        </button>

        <button
          type="button"
          onClick={() => downloadShareCardPng(summary)}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-teal-500/20 transition hover:bg-teal-300"
        >
          <Download className="h-4 w-4" />
          Share PNG Card
        </button>
      </div>

      {/* Hero Summary Card */}
      <section className="relative mb-8 overflow-hidden rounded-3xl border border-teal-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/35 p-6 shadow-2xl sm:p-10">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="mb-4 flex items-center gap-3">
              {summary.profile.avatar ? (
                <img
                  src={summary.profile.avatar}
                  alt={`${summary.username} avatar`}
                  className="h-12 w-12 rounded-xl border border-slate-700 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/15 font-display text-base font-bold text-teal-300">
                  {initials}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  {summary.profile.title && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {summary.profile.title}
                    </span>
                  )}
                  <span className="font-display text-xl font-bold text-slate-100">
                    {summary.username}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {summary.totalGames} {summary.timeControl === 'all' ? '' : `${summary.timeControl} `}
                  games analyzed ({summary.cachedGames} from cache) in{' '}
                  {formatDurationMs(summary.elapsedMs)}
                  {summary.engineVariant
                    ? ` · Stockfish 19 ${STOCKFISH_VARIANTS[summary.engineVariant].label}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span
                data-testid="total-brilliant-count"
                className="font-display text-7xl font-extrabold tracking-tight text-teal-300 sm:text-8xl"
              >
                {summary.brilliants.length}
              </span>
              <span className="rounded-xl bg-teal-400 px-3 py-1 font-mono text-2xl font-extrabold text-slate-950 shadow-md shadow-teal-500/30 sm:text-3xl">
                !!
              </span>
            </div>
            <p className="mt-1 text-base font-medium text-slate-300">
              Total Brilliant {summary.brilliants.length === 1 ? 'Move' : 'Moves'}
            </p>
          </div>

          {/* 3 Key Stats */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:w-[520px]">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Per 100 Games
              </div>
              <div className="mt-2 font-display text-3xl font-bold text-slate-50">
                {summary.brilliantsPer100Games.toFixed(1)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Across {summary.totalGames} games
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Most in 1 Game
              </div>
              <div className="mt-2 flex items-center gap-2 font-display text-3xl font-bold text-slate-50">
                {summary.mostInSingleGame}
                {summary.mostInSingleGame >= 2 && (
                  <Trophy className="h-5 w-5 text-amber-400" />
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">Single-game peak</div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Favorite Sacrifice
              </div>
              <div className="mt-2 flex items-center gap-2 font-display text-2xl font-bold text-slate-50">
                <span className="text-teal-300">
                  {formatPieceGlyph(summary.favoriteSacrificedPiece)}
                </span>
                <span>{formatPieceName(summary.favoriteSacrificedPiece)}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">Most sacrificed piece</div>
            </div>
          </div>
        </div>
      </section>

      {/* Charts */}
      <div className="mb-10">
        <ChartsSection byMonth={summary.byMonth} byTimeControl={summary.byTimeControl} />
      </div>

      {/* Gallery or Zero State */}
      <section>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-100">
              Brilliant Move Gallery
            </h2>
            <p className="text-sm text-slate-400">
              Click any board to open the game at that exact move and step through the game.
            </p>
          </div>
        </div>

        {summary.brilliants.length === 0 ? (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 px-6 py-14 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-300">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-100">
              No brilliant moves found in this batch
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
              Solid positional chess wins plenty of games without risky sacrifices! Try scanning
              the last 200 games or switching to all time controls to uncover older fireworks.
            </p>
            <button
              type="button"
              onClick={onNewSearch}
              className="mt-6 rounded-xl bg-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-teal-300"
            >
              Try More Games
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {summary.brilliants.map((move) => {
              const outcomeStyles =
                move.outcome === 'win'
                  ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                  : move.outcome === 'loss'
                  ? 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                  : 'bg-slate-700/40 text-slate-300 ring-slate-600/40';

              return (
                <article
                  key={move.id}
                  onClick={() => setSelectedMove(move)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMove(move);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="group flex cursor-pointer flex-col rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg transition hover:-translate-y-0.5 hover:border-teal-500/45 hover:shadow-teal-500/10 focus:outline-none focus:ring-2 focus:ring-teal-400"
                >
                  <ChessMiniBoard
                    id={`card-${move.id}`}
                    fen={move.fenAfter}
                    orientation={move.userColor === 'w' ? 'white' : 'black'}
                    fromSquare={move.from}
                    toSquare={move.to}
                    showBrilliantBadge={true}
                    showNotation={false}
                  />

                  <div className="mt-3.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-teal-500/15 px-2.5 py-1 font-mono text-sm font-bold text-teal-300 ring-1 ring-teal-500/30">
                      {formatMoveNotation(move.moveNumber, move.userColor, move.san)}!!
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${outcomeStyles}`}
                    >
                      {move.outcome.toUpperCase()} ({move.resultLabel})
                    </span>
                  </div>

                  <div className="mt-2.5 text-sm font-semibold text-slate-200">
                    vs {move.opponentUsername}
                    {move.opponentRating ? (
                      <span className="ml-1 font-normal text-slate-400">
                        ({move.opponentRating})
                      </span>
                    ) : null}
                  </div>

                  {/* Why brilliant? panel */}
                  <div className="mt-3 rounded-xl border border-teal-500/20 bg-slate-950/75 p-2.5 text-[11px]">
                    <div className="mb-1.5 flex items-center justify-between font-semibold uppercase tracking-wider text-teal-300">
                      <span>Why brilliant?</span>
                      {move.acceptedLineForcedMate && (
                        <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] text-teal-200">
                          Forced Mate
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-slate-300">
                      <div>
                        <span className="text-slate-500">Sacrifice:</span>{' '}
                        <span className="font-semibold text-slate-100">
                          {formatPieceName(move.sacrificedPiece)} ({move.sacrificedSquare})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Best:</span>{' '}
                        <span className="font-mono font-semibold text-slate-100">
                          {move.bestMoveSan}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">EP lost:</span>{' '}
                        <span className="font-mono font-semibold text-teal-300">
                          {move.epLost.toFixed(3)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Eval:</span>{' '}
                        <span className="font-mono text-slate-100">
                          {formatEvalSummary(move.evalBefore)} → {formatEvalSummary(move.evalAfter)}
                        </span>
                      </div>
                    </div>
                    {move.acceptedLineSan && move.acceptedLineSan.length > 0 && (
                      <div className="mt-1.5 border-t border-slate-800/80 pt-1.5 text-slate-400">
                        <span className="text-slate-500">If accepted:</span>{' '}
                        <span className="font-mono text-slate-200">
                          {formatAcceptedLine(
                            move.acceptedLineSan,
                            move.moveNumber,
                            move.userColor
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-xs text-slate-400">
                    <span>
                      {formatTimeClassLabel(move.timeClass)} • {formatUnixDate(move.endTime)}
                    </span>
                    <a
                      href={move.gameUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-semibold text-teal-400 hover:text-teal-300"
                    >
                      Chess.com
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedMove && (
        <GameReplayModal
          move={selectedMove}
          allBrilliantsInGame={brilliantsByGame.get(selectedMove.gameUrl) ?? [selectedMove]}
          onClose={() => setSelectedMove(null)}
        />
      )}
    </main>
  );
};
