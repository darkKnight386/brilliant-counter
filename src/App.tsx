import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical, Search, Sparkles, UserRound } from 'lucide-react';
import {
  ChessComApiError,
  fetchPlayerGames,
  fetchPlayerProfile,
  fetchPlayerStats,
  normalizeUsername,
} from './api/chessCom';
import {
  clearActiveJob,
  loadActiveJob,
  loadCachedAccuraciesForUser,
  loadCachedGamesForUser,
  loadLastSummary,
  loadPlayerStats,
  saveLastSummary,
  savePlayerStats,
  type SavedJobSession,
} from './cache/brilliantCache';
import { AlgorithmLabPage } from './components/AlgorithmLabPage';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { PlayerDetailsPage } from './components/PlayerDetailsPage';
import { PlayerLookupCard } from './components/PlayerLookupCard';
import { ProgressPage } from './components/ProgressPage';
import { ResultsPage } from './components/ResultsPage';
import {
  DEFAULT_ENGINE_VARIANT,
  type StockfishVariant,
} from './config/brilliantConfig';
import {
  AnalysisRunner,
  type AnalysisProgressSnapshot,
  type AnalysisSummary,
} from './engine/analysisRunner';
import {
  buildPlayerAccuracySummary,
  PhaseAccuracyRunner,
  type PhaseAccuracyProgress,
} from './engine/phaseAccuracyRunner';
import { buildPlayerDetails } from './engine/playerStatsAnalyzer';
import { EngineLoadError } from './engine/uciEngine';
import type {
  AnalyzedGameRecord,
  BrilliantMove,
  GameCountOption,
  PlayerAccuracySummary,
  PlayerProfile,
  PlayerStats,
  TimeControlFilter,
} from './types/chess';
import { getStockfishPoolSize } from './workers/stockfishPool';

const ENGINE_VARIANT_STORAGE_KEY = 'brilliant-counter-engine-variant';

function loadSavedEngineVariant(): StockfishVariant {
  try {
    const val = window.localStorage.getItem(ENGINE_VARIANT_STORAGE_KEY);
    return val === 'full' ? 'full' : DEFAULT_ENGINE_VARIANT;
  } catch {
    return DEFAULT_ENGINE_VARIANT;
  }
}

function saveEngineVariant(variant: StockfishVariant): void {
  try {
    window.localStorage.setItem(ENGINE_VARIANT_STORAGE_KEY, variant);
  } catch {
    // ignore storage errors
  }
}

type RouteView = 'home' | 'analyze' | 'results' | 'details' | 'lab';

function parseHashRoute(): RouteView {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/analyze') return 'analyze';
  if (hash === '/results') return 'results';
  if (hash === '/details') return 'details';
  if (hash === '/lab') return 'lab';
  return 'home';
}

function setHashRoute(route: RouteView): void {
  const target = route === 'home' ? '#/' : `#/${route}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

const INITIAL_PROGRESS: AnalysisProgressSnapshot = {
  status: 'running',
  completedGames: 0,
  totalGames: 0,
  cachedHits: 0,
  brilliantCount: 0,
  candidatesChecked: 0,
  etaMs: null,
  elapsedMs: 0,
  workerCount: getStockfishPoolSize(),
  currentGameLabel: null,
};

function mapErrorToFriendlyMessage(err: unknown): string {
  if (err instanceof ChessComApiError) {
    return err.message;
  }
  if (err instanceof EngineLoadError) {
    return err.message || 'Stockfish engine failed to load in your browser. Please reload the page or try Stockfish Lite.';
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Something went wrong while analyzing your games. Please try again.';
}

export function App() {
  const [route, setRoute] = useState<RouteView>(() => parseHashRoute());
  const [username, setUsername] = useState('');
  const [limit, setLimit] = useState<GameCountOption>(50);
  const [timeControl, setTimeControl] = useState<TimeControlFilter>('all');
  const [engineVariant, setEngineVariant] = useState<StockfishVariant>(() =>
    loadSavedEngineVariant()
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleEngineVariantChange = useCallback((variant: StockfishVariant) => {
    setEngineVariant(variant);
    saveEngineVariant(variant);
  }, []);

  const [phase, setPhase] = useState<'fetching' | 'analyzing'>('fetching');
  const [fetchStatusText, setFetchStatusText] = useState('Connecting to Chess.com...');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [progress, setProgress] = useState<AnalysisProgressSnapshot>(INITIAL_PROGRESS);
  const [liveBrilliants, setLiveBrilliants] = useState<BrilliantMove[]>([]);
  const [summary, setSummary] = useState<AnalysisSummary | null>(null);
  const [savedResultsAvailable, setSavedResultsAvailable] = useState(false);

  const [playerStats, setPlayerStats] = useState<PlayerStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [hydratedRecords, setHydratedRecords] = useState<AnalyzedGameRecord[]>([]);

  const [accuracySummary, setAccuracySummary] = useState<PlayerAccuracySummary | null>(null);
  const [accuracyProgress, setAccuracyProgress] = useState<PhaseAccuracyProgress | null>(null);
  const [accuracyError, setAccuracyError] = useState<string | null>(null);

  const [lookupProfile, setLookupProfile] = useState<PlayerProfile | null>(null);
  const [lookupGames, setLookupGames] = useState<AnalyzedGameRecord[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const runnerRef = useRef<AnalysisRunner | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const accuracyRunnerRef = useRef<PhaseAccuracyRunner | null>(null);
  const bootedRef = useRef(false);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute();
      setRoute(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshPlayerStatsForUser = useCallback(async (targetUser: string) => {
    const normalized = targetUser.trim().toLowerCase();
    if (!normalized) return;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const stats = await fetchPlayerStats(normalized);
      setPlayerStats(stats);
      await savePlayerStats(normalized, stats).catch(() => {});
    } catch (err) {
      setStatsError(mapErrorToFriendlyMessage(err));
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const hydrateDetailsData = useCallback(
    async (targetSummary: AnalysisSummary) => {
      const normalized = targetSummary.username.trim().toLowerCase();

      if (targetSummary.playerStats) {
        setPlayerStats(targetSummary.playerStats);
        setStatsError(null);
      } else {
        const cachedStats = await loadPlayerStats(normalized).catch(() => null);
        if (cachedStats) {
          setPlayerStats(cachedStats);
        } else {
          void refreshPlayerStatsForUser(normalized);
        }
      }

      if (targetSummary.gameRecords && targetSummary.gameRecords.length > 0) {
        setHydratedRecords(targetSummary.gameRecords);
      } else {
        const cachedRecords = await loadCachedGamesForUser(normalized).catch(() => []);
        setHydratedRecords(cachedRecords);
      }

      const cachedAccuracies = await loadCachedAccuraciesForUser(normalized).catch(() => []);
      if (cachedAccuracies.length > 0) {
        const latest = cachedAccuracies[0];
        const latestDepth = latest.depth;
        const latestVariant = latest.engineVariant ?? DEFAULT_ENGINE_VARIANT;
        const matching = cachedAccuracies.filter(
          (a) =>
            a.depth === latestDepth &&
            (a.engineVariant ?? DEFAULT_ENGINE_VARIANT) === latestVariant
        );
        setAccuracySummary(
          buildPlayerAccuracySummary(
            normalized,
            latestDepth,
            matching,
            matching.length,
            0,
            latestVariant
          )
        );
      } else {
        setAccuracySummary(null);
      }
    },
    [refreshPlayerStatsForUser]
  );

  const executeAnalysisJob = useCallback(
    async (
      session: Omit<SavedJobSession, 'jobId' | 'updatedAt'>,
      startPaused: boolean,
      initialStats?: PlayerStats | null
    ) => {
      accuracyRunnerRef.current?.cancel();
      accuracyRunnerRef.current = null;
      setAccuracySummary(null);
      setAccuracyProgress(null);
      setAccuracyError(null);

      const jobVariant = session.engineVariant ?? DEFAULT_ENGINE_VARIANT;
      const runner = new AnalysisRunner({ engineVariant: jobVariant });
      runnerRef.current = runner;

      setPhase('analyzing');
      setProfile(session.profile);
      setUsername(session.username);
      setLimit(session.limit);
      setTimeControl(session.timeControl);
      setEngineVariant(jobVariant);
      setLiveBrilliants([]);
      setProgress({
        ...INITIAL_PROGRESS,
        workerCount: getStockfishPoolSize(jobVariant),
        status: startPaused ? 'paused' : 'running',
        totalGames: session.games.length,
        elapsedMs: session.elapsedMsBeforePause,
      });
      setRoute('analyze');
      setHashRoute('analyze');

      try {
        const result = await runner.run({
          username: session.username,
          profile: session.profile,
          playerStats: initialStats ?? null,
          engineVariant: jobVariant,
          limit: session.limit,
          timeControl: session.timeControl,
          games: session.games,
          initialElapsedMs: session.elapsedMsBeforePause,
          startedAt: session.startedAt,
          startPaused,
          onProgress: (snap) => setProgress(snap),
          onBrilliantFound: (move) => {
            setLiveBrilliants((prev) => [move, ...prev]);
          },
        });

        await saveLastSummary(result);
        setSavedResultsAvailable(true);
        setSummary(result);
        setHydratedRecords(result.gameRecords ?? []);
        if (result.playerStats) {
          setPlayerStats(result.playerStats);
        }
        runnerRef.current = null;
        setRoute('results');
        setHashRoute('results');
        void hydrateDetailsData(result);
      } catch (err) {
        runnerRef.current = null;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        await clearActiveJob().catch(() => {});
        setErrorMessage(mapErrorToFriendlyMessage(err));
        setRoute('home');
        setHashRoute('home');
      }
    },
    [hydrateDetailsData]
  );

  // Restore active scan on tab reopen or last summary on #/results / #/details refresh
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    (async () => {
      try {
        const [activeJob, lastSummary] = await Promise.all([
          loadActiveJob().catch(() => null),
          loadLastSummary().catch(() => null),
        ]);

        if (lastSummary) {
          setSummary(lastSummary);
          setSavedResultsAvailable(true);
          void hydrateDetailsData(lastSummary);
        }

        if (activeJob && activeJob.games.length > 0) {
          const cachedStats = await loadPlayerStats(activeJob.username).catch(() => null);
          if (cachedStats) setPlayerStats(cachedStats);
          await executeAnalysisJob(activeJob, activeJob.status === 'paused', cachedStats);
          return;
        }

        const initialRoute = parseHashRoute();
        if (initialRoute === 'analyze' && !activeJob) {
          setRoute('home');
          setHashRoute('home');
        }
      } catch {
        // ignore startup restore errors
      }
    })();
  }, [executeAnalysisJob, hydrateDetailsData]);

  const handleStartAnalysis = async (params: {
    username: string;
    limit: GameCountOption;
    timeControl: TimeControlFilter;
    engineVariant: StockfishVariant;
  }) => {
    setErrorMessage(null);
    setLookupProfile(null);
    setLookupGames([]);
    setLookupError(null);
    accuracyRunnerRef.current?.cancel();
    accuracyRunnerRef.current = null;
    setAccuracySummary(null);
    setAccuracyProgress(null);
    setAccuracyError(null);
    setPlayerStats(null);
    setStatsError(null);
    setHydratedRecords([]);

    let normalized: string;
    try {
      normalized = normalizeUsername(params.username);
    } catch (err) {
      setErrorMessage(mapErrorToFriendlyMessage(err));
      return;
    }

    setUsername(normalized);
    setLimit(params.limit);
    setTimeControl(params.timeControl);
    handleEngineVariantChange(params.engineVariant);
    setProfile(null);
    setLiveBrilliants([]);
    setPhase('fetching');
    setFetchStatusText(`Looking up "${normalized}" on Chess.com...`);
    setProgress({
      ...INITIAL_PROGRESS,
      workerCount: getStockfishPoolSize(params.engineVariant),
      status: 'running',
    });
    setRoute('analyze');
    setHashRoute('analyze');

    const abortController = new AbortController();
    fetchAbortRef.current = abortController;

    try {
      const playerProfile = await fetchPlayerProfile(normalized, {
        signal: abortController.signal,
      });
      setProfile(playerProfile);
      setFetchStatusText('Fetching player stats & monthly game archives...');

      const statsPromise = fetchPlayerStats(normalized, { signal: abortController.signal })
        .then(async (stats) => {
          setPlayerStats(stats);
          await savePlayerStats(normalized, stats).catch(() => {});
          return stats;
        })
        .catch(() => null);

      const gamesResult = await fetchPlayerGames(normalized, {
        limit: params.limit,
        timeControl: params.timeControl,
        signal: abortController.signal,
        onStatus: ({ monthsChecked, totalMonths, collected }) => {
          setFetchStatusText(
            `Scanning archive ${monthsChecked} of ${totalMonths} (${collected} matching games found)...`
          );
        },
      });

      const fetchedStats = await statsPromise;
      fetchAbortRef.current = null;
      await executeAnalysisJob(
        {
          username: gamesResult.username,
          profile: playerProfile,
          limit: params.limit,
          timeControl: params.timeControl,
          engineVariant: params.engineVariant,
          games: gamesResult.games,
          status: 'running',
          startedAt: Date.now(),
          elapsedMsBeforePause: 0,
        },
        false,
        fetchedStats
      );
    } catch (err) {
      fetchAbortRef.current = null;
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMessage(mapErrorToFriendlyMessage(err));
      setRoute('home');
      setHashRoute('home');
    }
  };

  const handlePause = () => {
    void runnerRef.current?.pause();
  };

  const handleResume = () => {
    void runnerRef.current?.resume();
  };

  const handleCancel = async () => {
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    if (runnerRef.current) {
      await runnerRef.current.cancel();
      runnerRef.current = null;
    } else {
      await clearActiveJob().catch(() => {});
    }
    setRoute('home');
    setHashRoute('home');
  };

  const handleNewSearch = () => {
    setErrorMessage(null);
    setRoute('home');
    setHashRoute('home');
  };

  const handleQuickLookupDetails = useCallback(
    async (params: { username: string; limit: 50 | 200; timeControl: TimeControlFilter }) => {
      setLookupError(null);
      let normalized: string;
      try {
        normalized = normalizeUsername(params.username);
      } catch (err) {
        setLookupError(mapErrorToFriendlyMessage(err));
        return;
      }

      accuracyRunnerRef.current?.cancel();
      accuracyRunnerRef.current = null;
      setAccuracySummary(null);
      setAccuracyProgress(null);
      setAccuracyError(null);
      setLookupLoading(true);
      setLookupStatus(`Looking up "${normalized}" on Chess.com...`);

      try {
        const fetchedProfile = await fetchPlayerProfile(normalized);
        setLookupStatus('Fetching ratings & recent games...');

        const statsPromise = fetchPlayerStats(normalized)
          .then(async (stats) => {
            setPlayerStats(stats);
            await savePlayerStats(normalized, stats).catch(() => {});
            return stats;
          })
          .catch(() => null);

        const gamesResult = await fetchPlayerGames(normalized, {
          limit: params.limit,
          timeControl: params.timeControl,
          onStatus: ({ monthsChecked, totalMonths, collected }) => {
            setLookupStatus(
              `Scanning archive ${monthsChecked} of ${totalMonths} (${collected} games found)...`
            );
          },
        });

        await statsPromise;
        const convertedRecords: AnalyzedGameRecord[] = gamesResult.games.map((g) => ({
          cacheKey: `lookup::${gamesResult.username}::${g.url}`,
          gameUrl: g.url,
          username: gamesResult.username,
          algorithmVersion: 'lookup',
          endTime: g.endTime,
          timeClass: g.timeClass,
          userColor: g.userColor,
          userRating: g.userRating,
          opponentUsername: g.opponentUsername,
          opponentRating: g.opponentRating,
          outcome: g.outcome,
          resultLabel: g.resultLabel,
          pgn: g.pgn,
          candidateCount: 0,
          brilliants: [],
          analyzedAt: Date.now(),
          userAccuracy: g.userAccuracy,
          opponentAccuracy: g.opponentAccuracy,
          userResultReason: g.userResultReason,
          opponentResultReason: g.opponentResultReason,
          eco: g.eco,
          openingName: g.openingName,
          openingUrl: g.openingUrl,
          moveCount: g.moveCount,
          terminationPhase: g.terminationPhase,
        }));

        setUsername(gamesResult.username);
        setLookupProfile(fetchedProfile);
        setLookupGames(convertedRecords);
        setRoute('details');
        setHashRoute('details');

        const cachedAccuracies = await loadCachedAccuraciesForUser(gamesResult.username).catch(
          () => []
        );
        if (cachedAccuracies.length > 0) {
          const latest = cachedAccuracies[0];
          const latestVariant = latest.engineVariant ?? DEFAULT_ENGINE_VARIANT;
          const matching = cachedAccuracies.filter(
            (a) =>
              a.depth === latest.depth &&
              (a.engineVariant ?? DEFAULT_ENGINE_VARIANT) === latestVariant
          );
          setAccuracySummary(
            buildPlayerAccuracySummary(
              gamesResult.username,
              latest.depth,
              matching,
              matching.length,
              0,
              latestVariant
            )
          );
        }
      } catch (err) {
        setLookupError(mapErrorToFriendlyMessage(err));
      } finally {
        setLookupLoading(false);
        setLookupStatus(null);
      }
    },
    []
  );

  const activeDetailsProfile = lookupProfile ?? summary?.profile ?? null;
  const activeDetailsUsername = lookupProfile?.username ?? summary?.username ?? '';
  const activeBrilliants = useMemo(() => {
    if (lookupProfile && (!summary || summary.username !== lookupProfile.username)) {
      return [];
    }
    return summary?.brilliants ?? [];
  }, [lookupProfile, summary]);

  const availableGames = useMemo<AnalyzedGameRecord[]>(() => {
    if (lookupProfile && lookupGames.length > 0) {
      return lookupGames;
    }
    if (summary?.gameRecords && summary.gameRecords.length > 0) {
      return summary.gameRecords;
    }
    return hydratedRecords;
  }, [lookupProfile, lookupGames, summary, hydratedRecords]);

  const playerDetails = useMemo(() => {
    if (!activeDetailsProfile || !activeDetailsUsername) return null;
    return buildPlayerDetails({
      username: activeDetailsUsername,
      profile: activeDetailsProfile,
      stats: playerStats ?? summary?.playerStats ?? null,
      games: availableGames,
      brilliants: activeBrilliants,
    });
  }, [activeDetailsProfile, activeDetailsUsername, playerStats, summary, availableGames, activeBrilliants]);

  const handleRunAccuracyScan = useCallback(
    async (gameLimit: number, depth: number, selectedVariant: StockfishVariant) => {
      if (!activeDetailsUsername || availableGames.length === 0) return;

      handleEngineVariantChange(selectedVariant);
      accuracyRunnerRef.current?.cancel();
      const runner = new PhaseAccuracyRunner({ depth, engineVariant: selectedVariant });
      accuracyRunnerRef.current = runner;
      setAccuracyError(null);

      const targetGames = [...availableGames]
        .sort((a, b) => b.endTime - a.endTime)
        .slice(0, Math.max(1, gameLimit));

      try {
        const result = await runner.run({
          username: activeDetailsUsername,
          games: targetGames,
          depth,
          engineVariant: selectedVariant,
          onProgress: (p) => setAccuracyProgress(p),
          onPartialSummary: (partial) => setAccuracySummary(partial),
        });
        setAccuracySummary(result);
        accuracyRunnerRef.current = null;
      } catch (err) {
        accuracyRunnerRef.current = null;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setAccuracyError(mapErrorToFriendlyMessage(err));
      }
    },
    [activeDetailsUsername, availableGames, handleEngineVariantChange]
  );

  const handleCancelAccuracyScan = useCallback(() => {
    accuracyRunnerRef.current?.cancel();
    accuracyRunnerRef.current = null;
    setAccuracyProgress((prev) => (prev ? { ...prev, status: 'cancelled' } : null));
  }, []);

  const showMainTabs = route !== 'analyze';
  const activeUsernameBadge = activeDetailsUsername || summary?.username || '';

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={handleNewSearch}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-400 font-mono text-sm font-extrabold text-slate-950 shadow-sm shadow-teal-500/30">
              !!
            </span>
            <span className="font-display text-base font-bold tracking-tight text-slate-100 sm:text-lg">
              Brilliant Counter
            </span>
          </button>

          {activeUsernameBadge && (
            <button
              type="button"
              onClick={() => {
                setRoute('details');
                setHashRoute('details');
              }}
              className="min-w-0 truncate rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1 font-mono text-xs font-semibold text-teal-300 transition hover:border-teal-500/50"
              title={`View ${activeUsernameBadge} details`}
            >
              @{activeUsernameBadge}
            </button>
          )}
        </div>
      </header>

      {/* Always-visible Sticky Tabs (mobile + desktop) */}
      {showMainTabs && (
        <nav
          aria-label="App navigation tabs"
          className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-4 gap-1 px-2 py-2 sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2.5">
            <button
              type="button"
              onClick={() => {
                setRoute('home');
                setHashRoute('home');
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-4 sm:text-sm ${
                route === 'home'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'home' ? 'page' : undefined}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-teal-300 sm:h-4 sm:w-4" />
              <span className="sm:hidden">Scan</span>
              <span className="hidden sm:inline">Analyze</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute('results');
                setHashRoute('results');
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-4 sm:text-sm ${
                route === 'results'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'results' ? 'page' : undefined}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300 sm:h-4 sm:w-4" />
              <span className="sm:hidden">Brilliants</span>
              <span className="hidden sm:inline">Brilliant Moves</span>
              {summary && (
                <span className="hidden rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-xs text-teal-300 sm:inline">
                  {summary.brilliants.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute('details');
                setHashRoute('details');
                if (summary && !lookupProfile && !accuracyRunnerRef.current) {
                  void hydrateDetailsData(summary);
                }
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-4 sm:text-sm ${
                route === 'details'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'details' ? 'page' : undefined}
            >
              <UserRound className="h-3.5 w-3.5 shrink-0 text-teal-300 sm:h-4 sm:w-4" />
              <span className="sm:hidden">Details</span>
              <span className="hidden sm:inline">Player Details</span>
              {accuracySummary?.overall.accuracy !== null &&
                accuracySummary?.overall.accuracy !== undefined && (
                  <span className="hidden rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-xs text-teal-300 sm:inline">
                    {accuracySummary.overall.accuracy.toFixed(0)}%
                  </span>
                )}
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute('lab');
                setHashRoute('lab');
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-4 sm:text-sm ${
                route === 'lab'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'lab' ? 'page' : undefined}
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-teal-300 sm:h-4 sm:w-4" />
              <span className="sm:hidden">Lab</span>
              <span className="hidden sm:inline">Algorithm Lab</span>
            </button>
          </div>
        </nav>
      )}

      {route === 'home' && (
        <HomePage
          initialUsername={username}
          initialLimit={limit}
          initialTimeControl={timeControl}
          initialEngineVariant={engineVariant}
          onEngineVariantChange={handleEngineVariantChange}
          errorMessage={errorMessage}
          hasSavedResults={savedResultsAvailable && Boolean(summary)}
          onViewSavedResults={() => {
            setRoute('results');
            setHashRoute('results');
          }}
          onStartAnalysis={handleStartAnalysis}
        />
      )}

      {route === 'analyze' && (
        <ProgressPage
          username={username}
          profile={profile}
          engineVariant={engineVariant}
          phase={phase}
          fetchStatusText={fetchStatusText}
          progress={progress}
          liveBrilliants={liveBrilliants}
          onPause={handlePause}
          onResume={handleResume}
          onCancel={handleCancel}
        />
      )}

      {route === 'results' && summary && (
        <ResultsPage summary={summary} onNewSearch={handleNewSearch} />
      )}

      {route === 'results' && !summary && (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
          <div className="w-full rounded-3xl border border-slate-800 bg-slate-900/75 p-8 shadow-xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-300">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-100">
              No Brilliant Scan Yet
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
              Run a brilliant-move scan on any Chess.com player to populate this gallery, or switch
              to the Player Details tab for instant ratings and openings.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setRoute('home');
                  setHashRoute('home');
                }}
                className="rounded-xl bg-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-teal-300"
              >
                Go to Scan
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoute('details');
                  setHashRoute('details');
                }}
                className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                Open Player Details
              </button>
            </div>
          </div>
        </main>
      )}

      {route === 'details' && playerDetails && (
        <PlayerDetailsPage
          details={playerDetails}
          statsLoading={statsLoading}
          statsError={statsError}
          onRefreshStats={() => void refreshPlayerStatsForUser(activeDetailsUsername)}
          engineVariant={engineVariant}
          onEngineVariantChange={handleEngineVariantChange}
          accuracySummary={accuracySummary}
          accuracyProgress={accuracyProgress}
          accuracyError={accuracyError}
          totalAvailableGames={availableGames.length}
          onRunAccuracyScan={handleRunAccuracyScan}
          onCancelAccuracyScan={handleCancelAccuracyScan}
          onNewSearch={handleNewSearch}
        />
      )}

      {route === 'details' && !playerDetails && (
        <PlayerLookupCard
          initialUsername={username}
          initialTimeControl={timeControl}
          loading={lookupLoading}
          statusText={lookupStatus}
          errorMessage={lookupError}
          onLookup={(p) => void handleQuickLookupDetails(p)}
          onGoToScan={() => {
            setRoute('home');
            setHashRoute('home');
          }}
        />
      )}

      {route === 'lab' && (
        <AlgorithmLabPage
          engineVariant={engineVariant}
          onEngineVariantChange={handleEngineVariantChange}
        />
      )}

      <Footer />
    </div>
  );
}

export default App;
