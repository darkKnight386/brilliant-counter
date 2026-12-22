import {
  BRILLIANT_CONFIG,
  DEFAULT_ENGINE_VARIANT,
  formatVariantVersion,
  type PieceLetter,
  type StockfishVariant,
} from '../config/brilliantConfig';
import {
  buildGameCacheKey,
  clearActiveJob,
  getCachedGamesBatch,
  putCachedGame,
  saveActiveJob,
  type SavedJobSession,
} from '../cache/brilliantCache';
import { evaluateCandidateWithEngine, type EngineCandidateOutcome } from './brilliantEvaluator';
import { SacrificeWorkerClient } from '../workers/sacrificeRunner';
import { getStockfishPoolSize, StockfishPool } from '../workers/stockfishPool';
import type {
  AnalyzedGameRecord,
  BrilliantMove,
  FetchedGame,
  GameCountOption,
  PlayerProfile,
  PlayerStats,
  SacrificeCandidate,
  TimeClass,
  TimeControlFilter,
  UserColor,
} from '../types/chess';

export type RunnerStatus = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled';

export interface AnalysisProgressSnapshot {
  status: RunnerStatus;
  completedGames: number;
  totalGames: number;
  cachedHits: number;
  brilliantCount: number;
  candidatesChecked: number;
  etaMs: number | null;
  elapsedMs: number;
  workerCount: number;
  currentGameLabel: string | null;
}

export interface MonthStat {
  monthKey: string;
  games: number;
  brilliants: number;
}

export interface TimeControlStat {
  timeClass: TimeClass;
  games: number;
  brilliants: number;
}

export interface AnalysisSummary {
  username: string;
  profile: PlayerProfile;
  playerStats?: PlayerStats | null;
  engineVariant?: StockfishVariant;
  limit: GameCountOption;
  timeControl: TimeControlFilter;
  totalGames: number;
  cachedGames: number;
  newlyAnalyzedGames: number;
  totalCandidates: number;
  brilliants: BrilliantMove[];
  brilliantsPer100Games: number;
  mostInSingleGame: number;
  favoriteSacrificedPiece: PieceLetter | null;
  byMonth: MonthStat[];
  byTimeControl: TimeControlStat[];
  elapsedMs: number;
  gameRecords?: AnalyzedGameRecord[];
}

export interface AnalysisRunnerDeps {
  algorithmVersion?: string;
  engineVariant?: StockfishVariant;
  concurrency?: number;
  step1Analyze?: (pgn: string, userColor: UserColor) => Promise<SacrificeCandidate[]>;
  step2Evaluate?: (
    candidate: SacrificeCandidate,
    userRating: number | null,
    signal?: AbortSignal
  ) => Promise<EngineCandidateOutcome>;
  disposeWorkers?: () => void;
}

export interface RunAnalysisParams {
  username: string;
  profile: PlayerProfile;
  playerStats?: PlayerStats | null;
  engineVariant?: StockfishVariant;
  limit: GameCountOption;
  timeControl: TimeControlFilter;
  games: FetchedGame[];
  initialElapsedMs?: number;
  startedAt?: number;
  startPaused?: boolean;
  onProgress?: (snapshot: AnalysisProgressSnapshot) => void;
  onBrilliantFound?: (move: BrilliantMove) => void;
}

export function formatMonthKey(endTimeSeconds: number): string {
  const date = new Date(endTimeSeconds * 1000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function buildSummary(
  params: Pick<
    RunAnalysisParams,
    'username' | 'profile' | 'playerStats' | 'engineVariant' | 'limit' | 'timeControl'
  >,
  records: AnalyzedGameRecord[],
  cachedGames: number,
  elapsedMs: number
): AnalysisSummary {
  const brilliants: BrilliantMove[] = [];
  const monthMap = new Map<string, MonthStat>();
  const tcMap = new Map<TimeClass, TimeControlStat>();
  const pieceCounts = new Map<PieceLetter, number>();
  let totalCandidates = 0;
  let mostInSingleGame = 0;

  for (const tc of ['bullet', 'blitz', 'rapid', 'daily'] as TimeClass[]) {
    tcMap.set(tc, { timeClass: tc, games: 0, brilliants: 0 });
  }

  for (const rec of records) {
    totalCandidates += rec.candidateCount;
    if (rec.brilliants.length > mostInSingleGame) {
      mostInSingleGame = rec.brilliants.length;
    }

    const mKey = formatMonthKey(rec.endTime);
    const mStat = monthMap.get(mKey) ?? { monthKey: mKey, games: 0, brilliants: 0 };
    mStat.games++;
    mStat.brilliants += rec.brilliants.length;
    monthMap.set(mKey, mStat);

    const tStat = tcMap.get(rec.timeClass) ?? {
      timeClass: rec.timeClass,
      games: 0,
      brilliants: 0,
    };
    tStat.games++;
    tStat.brilliants += rec.brilliants.length;
    tcMap.set(rec.timeClass, tStat);

    for (const b of rec.brilliants) {
      brilliants.push(b);
      pieceCounts.set(b.sacrificedPiece, (pieceCounts.get(b.sacrificedPiece) ?? 0) + 1);
    }
  }

  // Sort brilliants newest game first, then by ply ascending
  brilliants.sort((a, b) => (b.endTime !== a.endTime ? b.endTime - a.endTime : a.ply - b.ply));

  let favoriteSacrificedPiece: PieceLetter | null = null;
  let maxPieceCount = 0;
  for (const [piece, count] of pieceCounts.entries()) {
    if (count > maxPieceCount) {
      maxPieceCount = count;
      favoriteSacrificedPiece = piece;
    }
  }

  const byMonth = Array.from(monthMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
  const byTimeControl = Array.from(tcMap.values()).filter((s) => s.games > 0);
  const totalGames = records.length;
  const brilliantsPer100Games = totalGames > 0 ? (brilliants.length / totalGames) * 100 : 0;

  return {
    username: params.username,
    profile: params.profile,
    playerStats: params.playerStats ?? null,
    engineVariant: params.engineVariant ?? DEFAULT_ENGINE_VARIANT,
    limit: params.limit,
    timeControl: params.timeControl,
    totalGames,
    cachedGames,
    newlyAnalyzedGames: Math.max(0, totalGames - cachedGames),
    totalCandidates,
    brilliants,
    brilliantsPer100Games,
    mostInSingleGame,
    favoriteSacrificedPiece,
    byMonth,
    byTimeControl,
    elapsedMs,
    gameRecords: records,
  };
}

export class AnalysisRunner {
  private readonly algorithmVersion: string;
  private readonly engineVariant: StockfishVariant;
  private readonly concurrency: number;
  private readonly customStep1?: AnalysisRunnerDeps['step1Analyze'];
  private readonly customStep2?: AnalysisRunnerDeps['step2Evaluate'];
  private readonly customDispose?: () => void;

  private sacrificeClient: SacrificeWorkerClient | null = null;
  private stockfishPool: StockfishPool | null = null;

  private status: RunnerStatus = 'idle';
  private runAbort: AbortController | null = null;
  private resumeResolver: (() => void) | null = null;
  private activeSessionMeta: SavedJobSession | null = null;
  private elapsedBeforePause = 0;
  private activeSegmentStart = 0;

  constructor(deps: AnalysisRunnerDeps = {}) {
    this.engineVariant = deps.engineVariant ?? DEFAULT_ENGINE_VARIANT;
    const baseVersion = deps.algorithmVersion ?? BRILLIANT_CONFIG.ALGORITHM_VERSION;
    this.algorithmVersion = formatVariantVersion(baseVersion, this.engineVariant);
    this.concurrency = deps.concurrency ?? getStockfishPoolSize(this.engineVariant);
    this.customStep1 = deps.step1Analyze;
    this.customStep2 = deps.step2Evaluate;
    this.customDispose = deps.disposeWorkers;
  }

  getStatus(): RunnerStatus {
    return this.status;
  }

  private getStep1Fn(): (pgn: string, userColor: UserColor) => Promise<SacrificeCandidate[]> {
    if (this.customStep1) return this.customStep1;
    if (!this.sacrificeClient) {
      this.sacrificeClient = new SacrificeWorkerClient();
    }
    const client = this.sacrificeClient;
    return (pgn, userColor) => client.analyzeGame(pgn, userColor);
  }

  private getStep2Fn(): (
    candidate: SacrificeCandidate,
    userRating: number | null,
    signal?: AbortSignal
  ) => Promise<EngineCandidateOutcome> {
    if (this.customStep2) return this.customStep2;
    if (!this.stockfishPool) {
      this.stockfishPool = new StockfishPool(this.concurrency, this.engineVariant);
    }
    const pool = this.stockfishPool;
    return (candidate, userRating, signal) =>
      pool.runTask(
        (engine) => evaluateCandidateWithEngine(candidate, userRating, engine, signal),
        signal
      );
  }

  private disposeInternalWorkers(): void {
    this.sacrificeClient?.dispose();
    this.sacrificeClient = null;
    this.stockfishPool?.dispose();
    this.stockfishPool = null;
    this.customDispose?.();
  }

  private currentElapsedMs(): number {
    if (this.status === 'running' && this.activeSegmentStart > 0) {
      return this.elapsedBeforePause + (Date.now() - this.activeSegmentStart);
    }
    return this.elapsedBeforePause;
  }

  async pause(): Promise<void> {
    if (this.status !== 'running') return;
    this.elapsedBeforePause = this.currentElapsedMs();
    this.activeSegmentStart = 0;
    this.status = 'paused';
    this.runAbort?.abort();
    if (this.activeSessionMeta) {
      this.activeSessionMeta = {
        ...this.activeSessionMeta,
        status: 'paused',
        elapsedMsBeforePause: this.elapsedBeforePause,
        updatedAt: Date.now(),
      };
      await saveActiveJob(this.activeSessionMeta);
    }
  }

  async resume(): Promise<void> {
    if (this.status !== 'paused') return;
    this.status = 'running';
    this.activeSegmentStart = Date.now();
    this.runAbort = new AbortController();
    if (this.activeSessionMeta) {
      this.activeSessionMeta = {
        ...this.activeSessionMeta,
        status: 'running',
        updatedAt: Date.now(),
      };
      await saveActiveJob(this.activeSessionMeta);
    }
    const resolve = this.resumeResolver;
    this.resumeResolver = null;
    resolve?.();
  }

  async cancel(): Promise<void> {
    if (this.status === 'idle' || this.status === 'completed' || this.status === 'cancelled') {
      return;
    }
    this.status = 'cancelled';
    this.runAbort?.abort();
    const resolve = this.resumeResolver;
    this.resumeResolver = null;
    resolve?.();
    this.disposeInternalWorkers();
    await clearActiveJob();
  }

  private async waitIfPaused(): Promise<void> {
    while (this.status === 'paused') {
      await new Promise<void>((resolve) => {
        this.resumeResolver = resolve;
      });
    }
    if (this.status === 'cancelled') {
      throw new DOMException('Cancelled', 'AbortError');
    }
  }

  async run(params: RunAnalysisParams): Promise<AnalysisSummary> {
    const normalizedUser = params.username.trim().toLowerCase();
    const startedAt = params.startedAt ?? Date.now();
    this.elapsedBeforePause = params.initialElapsedMs ?? 0;
    this.status = params.startPaused ? 'paused' : 'running';
    this.activeSegmentStart = params.startPaused ? 0 : Date.now();
    this.runAbort = new AbortController();

    this.activeSessionMeta = {
      jobId: 'active-scan',
      username: normalizedUser,
      profile: params.profile,
      limit: params.limit,
      timeControl: params.timeControl,
      engineVariant: this.engineVariant,
      games: params.games,
      status: params.startPaused ? 'paused' : 'running',
      startedAt,
      elapsedMsBeforePause: this.elapsedBeforePause,
      updatedAt: Date.now(),
    };
    await saveActiveJob(this.activeSessionMeta);

    const step1 = this.getStep1Fn();
    const step2 = this.getStep2Fn();

    const cachedMap = await getCachedGamesBatch(
      params.games.map((g) => g.url),
      normalizedUser,
      this.algorithmVersion
    );

    const completedRecords = new Map<string, AnalyzedGameRecord>();
    const pendingGames: FetchedGame[] = [];
    let brilliantCount = 0;
    let candidatesChecked = 0;

    for (const g of params.games) {
      const cached = cachedMap.get(g.url);
      if (cached) {
        const merged: AnalyzedGameRecord = {
          ...cached,
          userAccuracy: cached.userAccuracy ?? g.userAccuracy,
          opponentAccuracy: cached.opponentAccuracy ?? g.opponentAccuracy,
          userResultReason: cached.userResultReason ?? g.userResultReason,
          opponentResultReason: cached.opponentResultReason ?? g.opponentResultReason,
          eco: cached.eco ?? g.eco,
          openingName: cached.openingName ?? g.openingName,
          openingUrl: cached.openingUrl ?? g.openingUrl,
          moveCount: cached.moveCount ?? g.moveCount,
          terminationPhase: cached.terminationPhase ?? g.terminationPhase,
        };
        completedRecords.set(g.url, merged);
        candidatesChecked += cached.candidateCount;
        for (const b of cached.brilliants) {
          brilliantCount++;
          params.onBrilliantFound?.(b);
        }
      } else {
        pendingGames.push(g);
      }
    }

    const totalGames = params.games.length;
    const cachedHits = completedRecords.size;
    let newlyFinishedCount = 0;

    const emitProgress = (currentGameLabel: string | null = null) => {
      const elapsedMs = this.currentElapsedMs();
      const remaining = pendingGames.length - newlyFinishedCount;
      let etaMs: number | null = null;
      if (newlyFinishedCount > 0 && remaining > 0) {
        etaMs = Math.max(0, Math.round((elapsedMs / newlyFinishedCount) * remaining));
      } else if (remaining === 0) {
        etaMs = 0;
      }

      params.onProgress?.({
        status: this.status,
        completedGames: completedRecords.size,
        totalGames,
        cachedHits,
        brilliantCount,
        candidatesChecked,
        etaMs,
        elapsedMs,
        workerCount: this.concurrency,
        currentGameLabel,
      });
    };

    emitProgress(null);

    const queue = [...pendingGames];
    const workerLoops = Math.max(1, Math.min(this.concurrency, Math.max(1, queue.length)));

    const processOneGame = async (game: FetchedGame): Promise<void> => {
      await this.waitIfPaused();
      const signal = this.runAbort?.signal;
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const candidates = await step1(game.pgn, game.userColor);
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const gameBrilliants: BrilliantMove[] = [];
      candidatesChecked += candidates.length;

      if (candidates.length > 0) {
        const outcomes = await Promise.all(
          candidates.map(async (candidate) => {
            const outcome = await step2(candidate, game.userRating, signal);
            return { candidate, outcome };
          })
        );

        for (const { candidate, outcome } of outcomes) {
          if (outcome.isBrilliant) {
            const brilliant: BrilliantMove = {
              id: `${game.url}#${candidate.ply}`,
              gameUrl: game.url,
              endTime: game.endTime,
              monthKey: formatMonthKey(game.endTime),
              timeClass: game.timeClass,
              opponentUsername: game.opponentUsername,
              opponentRating: game.opponentRating,
              userRating: game.userRating,
              userColor: game.userColor,
              outcome: game.outcome,
              resultLabel: game.resultLabel,
              pgn: game.pgn,
              ply: candidate.ply,
              moveNumber: candidate.moveNumber,
              san: candidate.san,
              lan: candidate.lan,
              from: candidate.from,
              to: candidate.to,
              piece: candidate.piece,
              sacrificedPiece: outcome.verifiedSacrificePiece.piece,
              sacrificedSquare: outcome.verifiedSacrificePiece.square,
              fenBefore: candidate.fenBefore,
              fenAfter: candidate.fenAfter,
              netSacrifice: outcome.verifiedSacrificePiece.netSacrifice,
              epBest: outcome.epBest,
              epPlayed: outcome.epPlayed,
              epBestAlternative: outcome.epBestAlternative,
              epLost: outcome.epLost,
              scoreCpAfter: outcome.scoreCpAfter,
              mateAfter: outcome.mateAfter,
              bestMoveSan: outcome.bestMoveSan,
              bestMoveLan: outcome.bestMoveLan,
              evalBefore: outcome.evalBefore,
              evalAfter: outcome.evalAfter,
              acceptedLineSan: outcome.acceptedLineSan,
              acceptedLineForcedMate: outcome.acceptedLineForcedMate,
            };
            gameBrilliants.push(brilliant);
            brilliantCount++;
            params.onBrilliantFound?.(brilliant);
          }
        }
      }

      const record: AnalyzedGameRecord = {
        cacheKey: buildGameCacheKey(game.url, normalizedUser, this.algorithmVersion),
        gameUrl: game.url,
        username: normalizedUser,
        algorithmVersion: this.algorithmVersion,
        endTime: game.endTime,
        timeClass: game.timeClass,
        userColor: game.userColor,
        userRating: game.userRating,
        opponentUsername: game.opponentUsername,
        opponentRating: game.opponentRating,
        outcome: game.outcome,
        resultLabel: game.resultLabel,
        pgn: game.pgn,
        candidateCount: candidates.length,
        brilliants: gameBrilliants,
        analyzedAt: Date.now(),
        userAccuracy: game.userAccuracy,
        opponentAccuracy: game.opponentAccuracy,
        userResultReason: game.userResultReason,
        opponentResultReason: game.opponentResultReason,
        eco: game.eco,
        openingName: game.openingName,
        openingUrl: game.openingUrl,
        moveCount: game.moveCount,
        terminationPhase: game.terminationPhase,
      };

      await putCachedGame(record);
      completedRecords.set(game.url, record);
      newlyFinishedCount++;

      if (this.activeSessionMeta && this.status === 'running') {
        this.activeSessionMeta = {
          ...this.activeSessionMeta,
          elapsedMsBeforePause: this.currentElapsedMs(),
          updatedAt: Date.now(),
        };
        await saveActiveJob(this.activeSessionMeta);
      }

      emitProgress(`vs ${game.opponentUsername}`);
    };

    const runWorkerLoop = async () => {
      while (queue.length > 0) {
        await this.waitIfPaused();
        const nextGame = queue.shift();
        if (!nextGame) break;

        try {
          await processOneGame(nextGame);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            if (this.status === 'paused') {
              // Put unfinished game back to the front of queue and wait until resumed
              queue.unshift(nextGame);
              emitProgress(null);
              continue;
            }
            throw err;
          }
          throw err;
        }
      }
    };

    try {
      if (pendingGames.length > 0) {
        await Promise.all(Array.from({ length: workerLoops }, () => runWorkerLoop()));
      }

      if ((this.status as RunnerStatus) === 'cancelled') {
        throw new DOMException('Cancelled', 'AbortError');
      }

      const finalElapsed = this.currentElapsedMs();
      this.status = 'completed';
      emitProgress(null);
      await clearActiveJob();
      this.disposeInternalWorkers();

      const orderedRecords = params.games
        .map((g) => completedRecords.get(g.url))
        .filter((r): r is AnalyzedGameRecord => Boolean(r));

      return buildSummary(
        { ...params, engineVariant: this.engineVariant },
        orderedRecords,
        cachedHits,
        finalElapsed
      );
    } catch (err) {
      if ((this.status as RunnerStatus) === 'cancelled') {
        this.disposeInternalWorkers();
      }
      throw err;
    }
  }
}
