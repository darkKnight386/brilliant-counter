import { Chess } from 'chess.js';
import {
  buildAccuracyCacheKey,
  getCachedGameAccuraciesBatch,
  putCachedGameAccuracy,
} from '../cache/brilliantCache';
import {
  DEFAULT_ENGINE_VARIANT,
  formatVariantVersion,
  type StockfishVariant,
} from '../config/brilliantConfig';
import { getStockfishPoolSize, StockfishPool } from '../workers/stockfishPool';
import {
  ACCURACY_VERSION,
  aggregateMoveQuality,
  aggregatePhaseStats,
  classifyMoveQuality,
  computeCpLoss,
} from './accuracyFormula';
import { analyzePgnPhases } from './gamePhase';
import type { EngineAnalysisResult, UciEngineAdapter } from './uciEngine';
import {
  fenSideToMove,
  scoreToExpectedPoints,
  scoreToUserCentipawns,
} from './uciParser';
import type {
  AnalyzedGameRecord,
  GamePhase,
  GamePhaseAccuracy,
  MoveQualityBucket,
  MoveQualityCounts,
  PhaseAccuracyStats,
  PlayerAccuracySummary,
  TimeClass,
  TimeControlAccuracyStat,
} from '../types/chess';

export interface PhaseAccuracyProgress {
  status: 'idle' | 'running' | 'completed' | 'cancelled';
  completedGames: number;
  totalGames: number;
  cachedHits: number;
  completedMoves: number;
  totalMoves: number;
  etaMs: number | null;
  elapsedMs: number;
  currentGameLabel: string | null;
}

export interface PhaseAccuracyRunnerDeps {
  depth?: number;
  engineVariant?: StockfishVariant;
  concurrency?: number;
  accuracyVersion?: string;
  evaluateGame?: (
    game: AnalyzedGameRecord,
    depth: number,
    signal?: AbortSignal,
    onMoveDone?: () => void
  ) => Promise<GamePhaseAccuracy>;
}

export interface RunPhaseAccuracyParams {
  username: string;
  games: AnalyzedGameRecord[];
  depth?: number;
  engineVariant?: StockfishVariant;
  onProgress?: (progress: PhaseAccuracyProgress) => void;
  onPartialSummary?: (summary: PlayerAccuracySummary) => void;
}

interface MoveSample {
  epBest: number;
  epPlayed: number;
  cpLoss: number;
  quality: MoveQualityBucket;
}

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function createEmptyMoveQuality(): MoveQualityCounts {
  return {
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

function aggregateWeightedPhase(phases: PhaseAccuracyStats[]): PhaseAccuracyStats {
  let totalMoves = 0;
  let epLossSum = 0;
  let cpLossSum = 0;
  let accuracyWeightSum = 0;
  let accuracyWeightedSum = 0;
  let best = 0;
  let inaccuracies = 0;
  let mistakes = 0;
  let blunders = 0;

  for (const phase of phases) {
    if (phase.moves > 0) {
      totalMoves += phase.moves;
      epLossSum += phase.avgEpLoss * phase.moves;
      cpLossSum += phase.avgCpLoss * phase.moves;
      if (phase.accuracy !== null) {
        accuracyWeightedSum += phase.accuracy * phase.moves;
        accuracyWeightSum += phase.moves;
      }
    }
    best += phase.best;
    inaccuracies += phase.inaccuracies;
    mistakes += phase.mistakes;
    blunders += phase.blunders;
  }

  return {
    moves: totalMoves,
    accuracy: accuracyWeightSum > 0 ? accuracyWeightedSum / accuracyWeightSum : null,
    avgEpLoss: totalMoves > 0 ? epLossSum / totalMoves : 0,
    avgCpLoss: totalMoves > 0 ? cpLossSum / totalMoves : 0,
    best,
    inaccuracies,
    mistakes,
    blunders,
  };
}

export function buildPlayerAccuracySummary(
  username: string,
  depth: number,
  records: GamePhaseAccuracy[],
  cachedGames: number,
  elapsedMs: number,
  engineVariant: StockfishVariant = DEFAULT_ENGINE_VARIANT
): PlayerAccuracySummary {
  const overall = aggregateWeightedPhase(records.map((r) => r.overall));
  const opening = aggregateWeightedPhase(records.map((r) => r.opening));
  const middlegame = aggregateWeightedPhase(records.map((r) => r.middlegame));
  const endgame = aggregateWeightedPhase(records.map((r) => r.endgame));
  const moveQuality = aggregateMoveQuality(records.map((r) => r.moveQuality));

  const tcBuckets = new Map<
    TimeClass,
    { games: number; moves: number; cpLossSum: number; accWeight: number; accSum: number }
  >();

  for (const tc of TIME_CLASSES) {
    tcBuckets.set(tc, { games: 0, moves: 0, cpLossSum: 0, accWeight: 0, accSum: 0 });
  }

  for (const rec of records) {
    const bucket = tcBuckets.get(rec.timeClass);
    if (!bucket) continue;
    bucket.games++;
    if (rec.overall.moves > 0) {
      bucket.moves += rec.overall.moves;
      bucket.cpLossSum += rec.overall.avgCpLoss * rec.overall.moves;
      if (rec.overall.accuracy !== null) {
        bucket.accSum += rec.overall.accuracy * rec.overall.moves;
        bucket.accWeight += rec.overall.moves;
      }
    }
  }

  const byTimeControl: TimeControlAccuracyStat[] = [];
  for (const tc of TIME_CLASSES) {
    const bucket = tcBuckets.get(tc)!;
    if (bucket.games > 0) {
      byTimeControl.push({
        timeClass: tc,
        games: bucket.games,
        accuracy: bucket.accWeight > 0 ? bucket.accSum / bucket.accWeight : null,
        avgCpLoss: bucket.moves > 0 ? bucket.cpLossSum / bucket.moves : 0,
      });
    }
  }

  const games = [...records].sort((a, b) => b.endTime - a.endTime);

  return {
    username,
    engineVariant,
    depth,
    gamesAnalyzed: records.length,
    cachedGames,
    overall,
    opening,
    middlegame,
    endgame,
    moveQuality,
    byTimeControl,
    games,
    elapsedMs,
  };
}

async function analyzePositionWithRetry(
  engine: UciEngineAdapter,
  fen: string,
  depth: number,
  signal?: AbortSignal
): Promise<EngineAnalysisResult | null> {
  throwIfAborted(signal);
  const first = await engine.analyzePosition(fen, depth, 1, signal);
  if (first.lines.length > 0 && first.lines[0]?.score) {
    return first;
  }

  throwIfAborted(signal);
  if (engine.newGame) {
    await engine.newGame(signal);
  }
  const second = await engine.analyzePosition(fen, depth, 1, signal);
  if (second.lines.length > 0 && second.lines[0]?.score) {
    return second;
  }

  return null;
}

export async function evaluateGamePhaseAccuracyWithEngine(
  game: AnalyzedGameRecord,
  depth: number,
  engine: UciEngineAdapter,
  accuracyVersion: string = ACCURACY_VERSION,
  signal?: AbortSignal,
  onMoveDone?: () => void,
  engineVariant: StockfishVariant = DEFAULT_ENGINE_VARIANT
): Promise<GamePhaseAccuracy> {
  throwIfAborted(signal);

  const normalizedUser = game.username.trim().toLowerCase();
  const phaseInfo = analyzePgnPhases(game.pgn);

  const chess = new Chess();
  let loaded = false;
  try {
    chess.loadPgn(game.pgn);
    loaded = true;
  } catch {
    loaded = false;
  }

  const history = loaded ? chess.history({ verbose: true }) : [];

  if (engine.newGame) {
    await engine.newGame(signal);
  }

  const overallSamples: MoveSample[] = [];
  const phaseSamples: Record<GamePhase, MoveSample[]> = {
    opening: [],
    middlegame: [],
    endgame: [],
  };
  const moveQuality = createEmptyMoveQuality();

  // Track full game history on a replay board so threefold repetition is detected accurately
  const replay = new Chess();

  for (let i = 0; i < history.length; i++) {
    const move = history[i];
    replay.move({ from: move.from, to: move.to, promotion: move.promotion });

    if (move.color !== game.userColor) {
      continue;
    }

    throwIfAborted(signal);

    const bestAnalysis = await analyzePositionWithRetry(engine, move.before, depth, signal);
    if (!bestAnalysis || !bestAnalysis.lines[0]?.score) {
      onMoveDone?.();
      continue;
    }

    const bestLine = bestAnalysis.lines[0];
    const sideBefore = fenSideToMove(move.before);
    const epBest = scoreToExpectedPoints(bestLine.score, sideBefore, game.userColor);
    const bestCp = scoreToUserCentipawns(bestLine.score, sideBefore, game.userColor);
    const engineBestLan = bestLine.pv[0] || bestAnalysis.bestMove;

    let epPlayed: number;
    let playedCp: number | null;
    let isFastPath = false;

    if (engineBestLan && move.lan === engineBestLan) {
      // Smart fast-path: user played the engine's top move, skip the second search
      epPlayed = epBest;
      playedCp = bestCp;
      isFastPath = true;
    } else if (replay.isCheckmate()) {
      epPlayed = 1;
      playedCp = null;
    } else if (replay.isStalemate() || replay.isDraw()) {
      epPlayed = 0.5;
      playedCp = 0;
    } else {
      const afterAnalysis = await analyzePositionWithRetry(engine, move.after, depth, signal);
      if (!afterAnalysis || !afterAnalysis.lines[0]?.score) {
        onMoveDone?.();
        continue;
      }
      const afterLine = afterAnalysis.lines[0];
      const sideAfter = fenSideToMove(move.after);
      epPlayed = scoreToExpectedPoints(afterLine.score, sideAfter, game.userColor);
      playedCp = scoreToUserCentipawns(afterLine.score, sideAfter, game.userColor);
    }

    const epLost = isFastPath ? 0 : Math.max(0, epBest - epPlayed);
    const quality = classifyMoveQuality(epLost);
    const cpLoss = isFastPath ? 0 : computeCpLoss(bestCp, playedCp, epBest, epPlayed);

    const sample: MoveSample = { epBest, epPlayed, cpLoss, quality };
    overallSamples.push(sample);

    const phase: GamePhase = phaseInfo.phasesByPly[i] ?? phaseInfo.terminationPhase;
    phaseSamples[phase].push(sample);
    moveQuality[quality]++;

    onMoveDone?.();
  }

  return {
    cacheKey: buildAccuracyCacheKey(game.gameUrl, normalizedUser, depth, accuracyVersion),
    gameUrl: game.gameUrl,
    username: normalizedUser,
    accuracyVersion,
    engineVariant,
    depth,
    endTime: game.endTime,
    timeClass: game.timeClass,
    userColor: game.userColor,
    opponentUsername: game.opponentUsername,
    opponentRating: game.opponentRating,
    userRating: game.userRating,
    outcome: game.outcome,
    resultLabel: game.resultLabel,
    openingName: game.openingName,
    chessComAccuracy: game.userAccuracy ?? null,
    overall: aggregatePhaseStats(overallSamples),
    opening: aggregatePhaseStats(phaseSamples.opening),
    middlegame: aggregatePhaseStats(phaseSamples.middlegame),
    endgame: aggregatePhaseStats(phaseSamples.endgame),
    moveQuality,
    analyzedAt: Date.now(),
  };
}

export class PhaseAccuracyRunner {
  private readonly defaultDepth: number;
  private readonly defaultVariant: StockfishVariant;
  private readonly explicitConcurrency?: number;
  private readonly baseAccuracyVersion: string;
  private readonly customEvaluateGame?: PhaseAccuracyRunnerDeps['evaluateGame'];

  private stockfishPool: StockfishPool | null = null;
  private abortController: AbortController | null = null;
  private status: PhaseAccuracyProgress['status'] = 'idle';

  constructor(deps: PhaseAccuracyRunnerDeps = {}) {
    this.defaultDepth = deps.depth ?? 10;
    this.defaultVariant = deps.engineVariant ?? DEFAULT_ENGINE_VARIANT;
    this.explicitConcurrency = deps.concurrency;
    this.baseAccuracyVersion = deps.accuracyVersion ?? ACCURACY_VERSION;
    this.customEvaluateGame = deps.evaluateGame;
  }

  private getPool(variant: StockfishVariant, concurrency: number): StockfishPool {
    if (!this.stockfishPool || this.stockfishPool.variant !== variant) {
      this.stockfishPool?.dispose();
      this.stockfishPool = new StockfishPool(concurrency, variant);
    }
    return this.stockfishPool;
  }

  private disposePool(): void {
    this.stockfishPool?.dispose();
    this.stockfishPool = null;
  }

  cancel(): void {
    if (this.status === 'running') {
      this.status = 'cancelled';
    }
    this.abortController?.abort();
    this.disposePool();
  }

  async run(params: RunPhaseAccuracyParams): Promise<PlayerAccuracySummary> {
    const depth = params.depth ?? this.defaultDepth;
    const engineVariant = params.engineVariant ?? this.defaultVariant;
    const accuracyVersion = formatVariantVersion(this.baseAccuracyVersion, engineVariant);
    const concurrency = Math.max(
      1,
      this.explicitConcurrency ?? getStockfishPoolSize(engineVariant)
    );
    const normalizedUser = params.username.trim().toLowerCase();
    const startedAt = Date.now();

    this.status = 'running';
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    const cachedMap = await getCachedGameAccuraciesBatch(
      params.games.map((g) => g.gameUrl),
      normalizedUser,
      depth,
      accuracyVersion
    );

    const completedRecords = new Map<string, GamePhaseAccuracy>();
    const pendingGames: AnalyzedGameRecord[] = [];

    for (const game of params.games) {
      const cached = cachedMap.get(game.gameUrl);
      if (cached) {
        completedRecords.set(game.gameUrl, cached);
      } else {
        pendingGames.push(game);
      }
    }

    const totalGames = params.games.length;
    const cachedHits = completedRecords.size;
    const totalMoves = pendingGames.reduce((sum, g) => sum + Math.ceil(g.moveCount ?? 30), 0);
    let completedMoves = 0;

    const emitProgress = (currentGameLabel: string | null) => {
      const elapsedMs = Date.now() - startedAt;
      const remainingMoves = Math.max(0, totalMoves - completedMoves);
      let etaMs: number | null = null;
      if (completedRecords.size >= totalGames) {
        etaMs = 0;
      } else if (completedMoves > 0 && remainingMoves > 0) {
        etaMs = Math.max(0, Math.round((elapsedMs / completedMoves) * remainingMoves));
      } else if (completedRecords.size > cachedHits) {
        const newlyDone = completedRecords.size - cachedHits;
        const remainingGames = Math.max(0, totalGames - completedRecords.size);
        etaMs = Math.max(0, Math.round((elapsedMs / newlyDone) * remainingGames));
      }

      params.onProgress?.({
        status: this.status,
        completedGames: completedRecords.size,
        totalGames,
        cachedHits,
        completedMoves,
        totalMoves,
        etaMs,
        elapsedMs,
        currentGameLabel,
      });
    };

    const emitPartialSummary = () => {
      params.onPartialSummary?.(
        buildPlayerAccuracySummary(
          params.username,
          depth,
          Array.from(completedRecords.values()),
          cachedHits,
          Date.now() - startedAt,
          engineVariant
        )
      );
    };

    emitProgress(null);
    if (cachedHits > 0) {
      emitPartialSummary();
    }

    const evaluateGame =
      this.customEvaluateGame ??
      ((
        game: AnalyzedGameRecord,
        targetDepth: number,
        sig?: AbortSignal,
        onMoveDone?: () => void
      ) =>
        this.getPool(engineVariant, concurrency).runTask(
          (engine) =>
            evaluateGamePhaseAccuracyWithEngine(
              game,
              targetDepth,
              engine,
              accuracyVersion,
              sig,
              onMoveDone,
              engineVariant
            ),
          sig
        ));

    const queue = [...pendingGames];
    const workerCount = Math.max(1, Math.min(concurrency, Math.max(1, queue.length)));

    const runWorkerLoop = async () => {
      while (queue.length > 0) {
        throwIfAborted(signal);
        const game = queue.shift();
        if (!game) break;

        const label = `vs ${game.opponentUsername}`;
        emitProgress(label);

        const record = await evaluateGame(game, depth, signal, () => {
          completedMoves++;
          emitProgress(label);
        });

        throwIfAborted(signal);

        await putCachedGameAccuracy(record);
        completedRecords.set(game.gameUrl, record);

        emitProgress(label);
        emitPartialSummary();
      }
    };

    try {
      if (pendingGames.length > 0) {
        await Promise.all(Array.from({ length: workerCount }, () => runWorkerLoop()));
      }

      if ((this.status as PhaseAccuracyProgress['status']) === 'cancelled' || signal.aborted) {
        this.status = 'cancelled';
        throw new DOMException('Cancelled', 'AbortError');
      }

      const finalElapsedMs = Date.now() - startedAt;
      this.status = 'completed';
      emitProgress(null);

      return buildPlayerAccuracySummary(
        params.username,
        depth,
        Array.from(completedRecords.values()),
        cachedHits,
        finalElapsedMs,
        engineVariant
      );
    } catch (err) {
      if (
        (this.status as PhaseAccuracyProgress['status']) === 'cancelled' ||
        isAbortError(err) ||
        signal.aborted
      ) {
        this.status = 'cancelled';
        emitProgress(null);
      }
      throw err;
    } finally {
      this.disposePool();
    }
  }
}
