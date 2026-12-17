import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChessComApiError,
  fetchPlayerGames,
  fetchPlayerProfile,
  normalizeUsername,
} from './api/chessCom';
import {
  clearActiveJob,
  loadActiveJob,
  loadLastSummary,
  saveLastSummary,
  type SavedJobSession,
} from './cache/brilliantCache';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { ProgressPage } from './components/ProgressPage';
import { ResultsPage } from './components/ResultsPage';
import {
  AnalysisRunner,
  type AnalysisProgressSnapshot,
  type AnalysisSummary,
} from './engine/analysisRunner';
import { EngineLoadError } from './engine/uciEngine';
import type {
  BrilliantMove,
  GameCountOption,
  PlayerProfile,
  TimeControlFilter,
} from './types/chess';
import { getStockfishPoolSize } from './workers/stockfishPool';

type RouteView = 'home' | 'analyze' | 'results';

function parseHashRoute(): RouteView {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/analyze') return 'analyze';
  if (hash === '/results') return 'results';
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
    return 'Stockfish engine failed to load in your browser. Please reload the page or check that WebAssembly is enabled.';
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [phase, setPhase] = useState<'fetching' | 'analyzing'>('fetching');
  const [fetchStatusText, setFetchStatusText] = useState('Connecting to Chess.com...');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [progress, setProgress] = useState<AnalysisProgressSnapshot>(INITIAL_PROGRESS);
  const [liveBrilliants, setLiveBrilliants] = useState<BrilliantMove[]>([]);
  const [summary, setSummary] = useState<AnalysisSummary | null>(null);
  const [savedResultsAvailable, setSavedResultsAvailable] = useState(false);

  const runnerRef = useRef<AnalysisRunner | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const bootedRef = useRef(false);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute();
      setRoute(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const executeAnalysisJob = useCallback(
    async (session: Omit<SavedJobSession, 'jobId' | 'updatedAt'>, startPaused: boolean) => {
      const runner = new AnalysisRunner();
      runnerRef.current = runner;

      setPhase('analyzing');
      setProfile(session.profile);
      setUsername(session.username);
      setLimit(session.limit);
      setTimeControl(session.timeControl);
      setLiveBrilliants([]);
      setProgress({
        ...INITIAL_PROGRESS,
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
        runnerRef.current = null;
        setRoute('results');
        setHashRoute('results');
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
    []
  );

  // Restore active scan on tab reopen or last summary on #/results refresh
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
        }

        if (activeJob && activeJob.games.length > 0) {
          await executeAnalysisJob(activeJob, activeJob.status === 'paused');
          return;
        }

        if (parseHashRoute() === 'results' && !lastSummary) {
          setRoute('home');
          setHashRoute('home');
        } else if (parseHashRoute() === 'analyze' && !activeJob) {
          setRoute('home');
          setHashRoute('home');
        }
      } catch {
        // ignore startup restore errors
      }
    })();
  }, [executeAnalysisJob]);

  const handleStartAnalysis = async (params: {
    username: string;
    limit: GameCountOption;
    timeControl: TimeControlFilter;
  }) => {
    setErrorMessage(null);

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
    setProfile(null);
    setLiveBrilliants([]);
    setPhase('fetching');
    setFetchStatusText(`Looking up "${normalized}" on Chess.com...`);
    setProgress({ ...INITIAL_PROGRESS, status: 'running' });
    setRoute('analyze');
    setHashRoute('analyze');

    const abortController = new AbortController();
    fetchAbortRef.current = abortController;

    try {
      const playerProfile = await fetchPlayerProfile(normalized, {
        signal: abortController.signal,
      });
      setProfile(playerProfile);
      setFetchStatusText('Fetching monthly game archives...');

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

      fetchAbortRef.current = null;
      await executeAnalysisJob(
        {
          username: gamesResult.username,
          profile: playerProfile,
          limit: params.limit,
          timeControl: params.timeControl,
          games: gamesResult.games,
          status: 'running',
          startedAt: Date.now(),
          elapsedMsBeforePause: 0,
        },
        false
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

      {route === 'home' && (
        <HomePage
          initialUsername={username}
          initialLimit={limit}
          initialTimeControl={timeControl}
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
        <HomePage
          initialUsername={username}
          initialLimit={limit}
          initialTimeControl={timeControl}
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
