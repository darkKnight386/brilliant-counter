import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, UserRound } from 'lucide-react';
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
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { PlayerDetailsPage } from './components/PlayerDetailsPage';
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

type RouteView = 'home' | 'analyze' | 'results' | 'details';

function parseHashRoute(): RouteView {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/analyze') return 'analyze';
  if (hash === '/results') return 'results';
  if (hash === '/details') return 'details';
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
        if ((initialRoute === 'results' || initialRoute === 'details') && !lastSummary) {
          setRoute('home');
          setHashRoute('home');
        } else if (initialRoute === 'analyze' && !activeJob) {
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

  const availableGames = useMemo<AnalyzedGameRecord[]>(() => {
    if (summary?.gameRecords && summary.gameRecords.length > 0) {
      return summary.gameRecords;
    }
    return hydratedRecords;
  }, [summary, hydratedRecords]);

  const playerDetails = useMemo(() => {
    if (!summary) return null;
    return buildPlayerDetails({
      username: summary.username,
      profile: summary.profile,
      stats: playerStats ?? summary.playerStats ?? null,
      games: availableGames,
      brilliants: summary.brilliants,
    });
  }, [summary, playerStats, availableGames]);

  const handleRunAccuracyScan = useCallback(
    async (gameLimit: number, depth: number, selectedVariant: StockfishVariant) => {
      if (!summary || availableGames.length === 0) return;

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
          username: summary.username,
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
    [summary, availableGames, handleEngineVariantChange]
  );

  const handleCancelAccuracyScan = useCallback(() => {
    accuracyRunnerRef.current?.cancel();
    accuracyRunnerRef.current = null;
    setAccuracyProgress((prev) => (prev ? { ...prev, status: 'cancelled' } : null));
  }, []);

  const showReportTabs = (route === 'results' || route === 'details') && Boolean(summary);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/75 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <button
            type="button"
            onClick={handleNewSearch}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-400 font-mono text-sm font-extrabold text-slate-950 shadow-sm shadow-teal-500/30">
              !!
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-100">
              Brilliant Counter
            </span>
          </button>

          {route !== 'home' && summary && (
            <button
              type="button"
              onClick={() => {
                setRoute('results');
                setHashRoute('results');
              }}
              className="text-xs font-semibold text-slate-400 transition hover:text-teal-300"
            >
              Last Results ({summary.username})
            </button>
          )}
        </div>
      </header>

      {/* Segmented Report Tabs */}
      {showReportTabs && summary && (
        <nav
          aria-label="Report sections"
          className="border-b border-slate-800/80 bg-slate-950/45 backdrop-blur"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5">
            <button
              type="button"
              onClick={() => {
                setRoute('results');
                setHashRoute('results');
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                route === 'results'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'results' ? 'page' : undefined}
            >
              <Sparkles className="h-4 w-4 text-teal-300" />
              <span>Brilliant Moves</span>
              <span className="rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-xs text-teal-300">
                {summary.brilliants.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute('details');
                setHashRoute('details');
                if (!accuracyRunnerRef.current) {
                  void hydrateDetailsData(summary);
                }
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                route === 'details'
                  ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-400/50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
              aria-current={route === 'details' ? 'page' : undefined}
            >
              <UserRound className="h-4 w-4 text-teal-300" />
              <span>Player Details</span>
              {accuracySummary?.overall.accuracy !== null &&
                accuracySummary?.overall.accuracy !== undefined && (
                  <span className="rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-xs text-teal-300">
                    {accuracySummary.overall.accuracy.toFixed(1)}%
                  </span>
                )}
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

      {route === 'details' && summary && playerDetails && (
        <PlayerDetailsPage
          details={playerDetails}
          statsLoading={statsLoading}
          statsError={statsError}
          onRefreshStats={() => void refreshPlayerStatsForUser(summary.username)}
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

      {(route === 'results' || route === 'details') && !summary && (
        <HomePage
          initialUsername={username}
          initialLimit={limit}
          initialTimeControl={timeControl}
          initialEngineVariant={engineVariant}
          onEngineVariantChange={handleEngineVariantChange}
          errorMessage={errorMessage}
          hasSavedResults={false}
          onViewSavedResults={() => {}}
          onStartAnalysis={handleStartAnalysis}
        />
      )}

      <Footer />
    </div>
  );
}

export default App;
