// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { PlayerDetailsPage } from '../PlayerDetailsPage';
import type {
  PlayerAccuracySummary,
  PlayerDetailsSnapshot,
} from '../../types/chess';
import type { PhaseAccuracyProgress } from '../../engine/phaseAccuracyRunner';

const sampleDetails: PlayerDetailsSnapshot = {
  username: 'hikaru',
  profile: {
    username: 'hikaru',
    url: 'https://www.chess.com/member/hikaru',
    title: 'GM',
    name: 'Hikaru Nakamura',
    countryCode: 'US',
    league: 'Legend',
    followers: 1250000,
    joined: 1388534400,
    lastOnline: 1797465600,
    verified: true,
    isStreamer: true,
  },
  stats: {
    rapid: {
      current: 2810,
      currentDate: 1797465600,
      best: 2905,
      bestDate: 1750000000,
      wins: 140,
      losses: 20,
      draws: 40,
    },
    blitz: {
      current: 3280,
      currentDate: 1797465600,
      best: 3340,
      bestDate: 1760000000,
      wins: 4500,
      losses: 600,
      draws: 500,
    },
    bullet: {
      current: 3310,
      currentDate: 1797465600,
      best: 3420,
      bestDate: 1770000000,
      wins: 3000,
      losses: 500,
      draws: 250,
    },
    puzzlesBest: 3650,
    puzzleRushBest: 68,
    fetchedAt: 1797465600000,
  },
  overall: {
    games: 24,
    wins: 16,
    losses: 5,
    draws: 3,
    winRate: 66.7,
  },
  byColor: {
    white: { games: 12, wins: 9, losses: 2, draws: 1, winRate: 75 },
    black: { games: 12, wins: 7, losses: 3, draws: 2, winRate: 58.3 },
  },
  byTimeControl: [
    {
      timeClass: 'blitz',
      games: 18,
      wins: 12,
      losses: 4,
      draws: 2,
      winRate: 66.7,
      avgUserRating: 3260,
      avgAccuracy: 88.4,
      accuracyGames: 10,
    },
    {
      timeClass: 'rapid',
      games: 6,
      wins: 4,
      losses: 1,
      draws: 1,
      winRate: 66.7,
      avgUserRating: 2805,
      avgAccuracy: 91.2,
      accuracyGames: 4,
    },
  ],
  byPhase: [
    {
      phase: 'opening',
      games: 2,
      wins: 2,
      losses: 0,
      draws: 0,
      winRate: 100,
      reachedGames: 24,
      reachedPct: 100,
      decidedPct: 8.3,
    },
    {
      phase: 'middlegame',
      games: 14,
      wins: 9,
      losses: 4,
      draws: 1,
      winRate: 64.3,
      reachedGames: 22,
      reachedPct: 91.7,
      decidedPct: 58.3,
    },
    {
      phase: 'endgame',
      games: 8,
      wins: 5,
      losses: 1,
      draws: 2,
      winRate: 62.5,
      reachedGames: 8,
      reachedPct: 33.3,
      decidedPct: 33.3,
    },
  ],
  avgGameMoves: 38.5,
  gamesWithPhaseData: 24,
  endgameReachRate: 33.3,
  chessComAccuracy: {
    gamesWithData: 14,
    overall: 89.2,
    asWhite: 91.0,
    asBlack: 87.4,
    byTimeControl: [
      { timeClass: 'blitz', games: 10, avg: 88.4 },
      { timeClass: 'rapid', games: 4, avg: 91.2 },
    ],
    trend: [
      {
        endTime: 1796000000,
        accuracy: 85.0,
        timeClass: 'blitz',
        outcome: 'win',
        opponentUsername: 'OppA',
      },
      {
        endTime: 1797465600,
        accuracy: 92.4,
        timeClass: 'rapid',
        outcome: 'win',
        opponentUsername: 'OppB',
      },
    ],
  },
  ratingTrend: [
    {
      endTime: 1796000000,
      rating: 3220,
      timeClass: 'blitz',
      outcome: 'win',
      opponentUsername: 'OppA',
    },
    {
      endTime: 1797465600,
      rating: 3280,
      timeClass: 'blitz',
      outcome: 'win',
      opponentUsername: 'OppB',
    },
    {
      endTime: 1797000000,
      rating: 2810,
      timeClass: 'rapid',
      outcome: 'win',
      opponentUsername: 'OppC',
    },
  ],
  terminations: [
    { reason: 'resigned', label: 'Resignation', count: 14, wins: 10, losses: 4, draws: 0 },
    { reason: 'checkmated', label: 'Checkmate', count: 7, wins: 6, losses: 1, draws: 0 },
    { reason: 'agreed', label: 'Draw by Agreement', count: 3, wins: 0, losses: 0, draws: 3 },
  ],
  openings: [
    {
      key: 'B90:Sicilian Najdorf',
      eco: 'B90',
      name: 'Sicilian Defense: Najdorf Variation',
      games: 8,
      wins: 6,
      losses: 1,
      draws: 1,
      winRate: 75,
      asWhite: 5,
      asBlack: 3,
    },
  ],
  openingsAsWhite: [
    {
      key: 'C65:Ruy Lopez',
      eco: 'C65',
      name: 'Ruy Lopez: Berlin Defense',
      games: 5,
      wins: 4,
      losses: 0,
      draws: 1,
      winRate: 80,
      asWhite: 5,
      asBlack: 0,
    },
  ],
  openingsAsBlack: [
    {
      key: 'E60:Kings Indian',
      eco: 'E60',
      name: "King's Indian Defense",
      games: 6,
      wins: 3,
      losses: 2,
      draws: 1,
      winRate: 50,
      asWhite: 0,
      asBlack: 6,
    },
  ],
  dayOfWeek: [
    { dayIndex: 0, label: 'Sun', games: 2, wins: 1, losses: 1, draws: 0, winRate: 50 },
    { dayIndex: 1, label: 'Mon', games: 4, wins: 3, losses: 1, draws: 0, winRate: 75 },
    { dayIndex: 2, label: 'Tue', games: 3, wins: 2, losses: 0, draws: 1, winRate: 66.7 },
    { dayIndex: 3, label: 'Wed', games: 5, wins: 4, losses: 1, draws: 0, winRate: 80 },
    { dayIndex: 4, label: 'Thu', games: 3, wins: 2, losses: 1, draws: 0, winRate: 66.7 },
    { dayIndex: 5, label: 'Fri', games: 4, wins: 3, losses: 1, draws: 0, winRate: 75 },
    { dayIndex: 6, label: 'Sat', games: 3, wins: 1, losses: 0, draws: 2, winRate: 33.3 },
  ],
  streaks: {
    currentStreakType: 'win',
    currentStreakCount: 4,
    longestWinStreak: 7,
    longestUnbeatenStreak: 11,
  },
  bestWin: {
    gameUrl: 'https://www.chess.com/game/live/111',
    opponentUsername: 'MagnusCarlsen',
    opponentRating: 3350,
    userRating: 3270,
    timeClass: 'blitz',
    endTime: 1797465600,
    openingName: 'Sicilian Defense: Najdorf Variation',
  },
  brilliantInsights: {
    total: 3,
    winsInBrilliantGames: 3,
    lossesInBrilliantGames: 0,
    drawsInBrilliantGames: 0,
    forcedMates: 1,
    avgEpLost: 0.012,
    byPiece: [
      { piece: 'n', count: 2 },
      { piece: 'q', count: 1 },
    ],
  },
};

const sampleAccuracySummary: PlayerAccuracySummary = {
  username: 'hikaru',
  depth: 12,
  gamesAnalyzed: 2,
  cachedGames: 1,
  overall: {
    moves: 60,
    accuracy: 88.6,
    avgEpLoss: 0.028,
    avgCpLoss: 19.4,
    best: 34,
    inaccuracies: 4,
    mistakes: 2,
    blunders: 1,
  },
  opening: {
    moves: 18,
    accuracy: 93.2,
    avgEpLoss: 0.014,
    avgCpLoss: 9.8,
    best: 12,
    inaccuracies: 1,
    mistakes: 0,
    blunders: 0,
  },
  middlegame: {
    moves: 28,
    accuracy: 85.4,
    avgEpLoss: 0.036,
    avgCpLoss: 24.5,
    best: 15,
    inaccuracies: 2,
    mistakes: 1,
    blunders: 1,
  },
  endgame: {
    moves: 14,
    accuracy: 89.1,
    avgEpLoss: 0.029,
    avgCpLoss: 20.1,
    best: 7,
    inaccuracies: 1,
    mistakes: 1,
    blunders: 0,
  },
  moveQuality: {
    best: 34,
    excellent: 12,
    good: 7,
    inaccuracy: 4,
    mistake: 2,
    blunder: 1,
  },
  byTimeControl: [{ timeClass: 'blitz', games: 2, accuracy: 88.6, avgCpLoss: 19.4 }],
  games: [
    {
      cacheKey: 'k1',
      gameUrl: 'https://www.chess.com/game/live/111',
      username: 'hikaru',
      accuracyVersion: 'v1',
      depth: 12,
      endTime: 1797465600,
      timeClass: 'blitz',
      userColor: 'w',
      opponentUsername: 'MagnusCarlsen',
      opponentRating: 3350,
      userRating: 3270,
      outcome: 'win',
      resultLabel: '1-0',
      openingName: 'Sicilian Defense: Najdorf Variation',
      chessComAccuracy: 91.5,
      overall: {
        moves: 32,
        accuracy: 90.2,
        avgEpLoss: 0.022,
        avgCpLoss: 15.0,
        best: 19,
        inaccuracies: 2,
        mistakes: 1,
        blunders: 0,
      },
      opening: {
        moves: 9,
        accuracy: 95.0,
        avgEpLoss: 0.01,
        avgCpLoss: 7.0,
        best: 7,
        inaccuracies: 0,
        mistakes: 0,
        blunders: 0,
      },
      middlegame: {
        moves: 15,
        accuracy: 87.5,
        avgEpLoss: 0.03,
        avgCpLoss: 20.0,
        best: 8,
        inaccuracies: 1,
        mistakes: 1,
        blunders: 0,
      },
      endgame: {
        moves: 8,
        accuracy: 90.0,
        avgEpLoss: 0.021,
        avgCpLoss: 14.0,
        best: 4,
        inaccuracies: 1,
        mistakes: 0,
        blunders: 0,
      },
      moveQuality: {
        best: 19,
        excellent: 6,
        good: 4,
        inaccuracy: 2,
        mistake: 1,
        blunder: 0,
      },
      analyzedAt: 1797465600000,
    },
  ],
  elapsedMs: 12400,
};

describe('PlayerDetailsPage', () => {
  it('renders player identity, ratings, and refresh callback', () => {
    const onRefreshStats = vi.fn();
    render(
      <PlayerDetailsPage
        details={sampleDetails}
        accuracySummary={null}
        accuracyProgress={null}
        totalAvailableGames={24}
        onRefreshStats={onRefreshStats}
        onRunAccuracyScan={vi.fn()}
        onCancelAccuracyScan={vi.fn()}
        onNewSearch={vi.fn()}
      />
    );

    expect(screen.getByText('GM')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'hikaru' })).toBeInTheDocument();
    expect(screen.getByText('Hikaru Nakamura')).toBeInTheDocument();
    expect(screen.getByText('US')).toBeInTheDocument();
    expect(screen.getByText('Legend League')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Streamer')).toBeInTheDocument();
    expect(screen.getByText('Peak 2905')).toBeInTheDocument();
    expect(screen.getAllByText('2810').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('3280').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('3650')).toBeInTheDocument();
    expect(screen.getByText('68')).toBeInTheDocument();
    expect(screen.getAllByText('Run scan for accuracy')).toHaveLength(3);
    expect(screen.getByText(/Based on 14 Chess\.com-reviewed games/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Refresh Chess.com stats/i }));
    expect(onRefreshStats).toHaveBeenCalledTimes(1);
  });

  it('toggles openings between All, As White, and As Black', () => {
    render(
      <PlayerDetailsPage
        details={sampleDetails}
        accuracySummary={null}
        accuracyProgress={null}
        totalAvailableGames={24}
        onRunAccuracyScan={vi.fn()}
        onCancelAccuracyScan={vi.fn()}
        onNewSearch={vi.fn()}
      />
    );

    const openingsHeading = screen.getByRole('heading', { name: /Top Openings/i });
    const openingsCard = openingsHeading.closest('div')?.parentElement?.parentElement as HTMLElement;

    expect(within(openingsCard).getByText('Sicilian Defense: Najdorf Variation')).toBeInTheDocument();

    fireEvent.click(within(openingsCard).getByRole('tab', { name: 'As White' }));
    expect(within(openingsCard).getByText('Ruy Lopez: Berlin Defense')).toBeInTheDocument();
    expect(within(openingsCard).queryByText('Sicilian Defense: Najdorf Variation')).not.toBeInTheDocument();

    fireEvent.click(within(openingsCard).getByRole('tab', { name: 'As Black' }));
    expect(within(openingsCard).getByText("King's Indian Defense")).toBeInTheDocument();
    expect(within(openingsCard).queryByText('Ruy Lopez: Berlin Defense')).not.toBeInTheDocument();
  });

  it('triggers onRunAccuracyScan with selected sample size, depth, and engine variant', () => {
    const onRunAccuracyScan = vi.fn();
    render(
      <PlayerDetailsPage
        details={sampleDetails}
        accuracySummary={null}
        accuracyProgress={null}
        totalAvailableGames={24}
        onRunAccuracyScan={onRunAccuracyScan}
        onCancelAccuracyScan={vi.fn()}
        onNewSearch={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '20' }));
    fireEvent.click(screen.getByRole('button', { name: /Deep/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze Accuracy/i }));

    expect(onRunAccuracyScan).toHaveBeenCalledWith(20, 12, 'lite');

    fireEvent.click(screen.getByRole('button', { name: /Normal/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze Accuracy/i }));

    expect(onRunAccuracyScan).toHaveBeenLastCalledWith(20, 12, 'full');
  });

  it('renders active scan progress and triggers onCancelAccuracyScan', () => {
    const onCancelAccuracyScan = vi.fn();
    const progress: PhaseAccuracyProgress = {
      status: 'running',
      completedGames: 3,
      totalGames: 10,
      cachedHits: 1,
      completedMoves: 45,
      totalMoves: 120,
      etaMs: 18000,
      elapsedMs: 9000,
      currentGameLabel: 'vs MagnusCarlsen',
    };

    render(
      <PlayerDetailsPage
        details={sampleDetails}
        accuracySummary={null}
        accuracyProgress={progress}
        totalAvailableGames={24}
        onRunAccuracyScan={vi.fn()}
        onCancelAccuracyScan={onCancelAccuracyScan}
        onNewSearch={vi.fn()}
      />
    );

    expect(screen.getByText(/Scanning games \(3\/10\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Moves: 45\/120/i)).toBeInTheDocument();
    expect(screen.getByText(/1 cached/i)).toBeInTheDocument();
    expect(screen.getByText(/ETA 18s/i)).toBeInTheDocument();
    expect(screen.getByText(/Current: vs MagnusCarlsen/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(onCancelAccuracyScan).toHaveBeenCalledTimes(1);
  });

  it('renders completed Stockfish phase accuracy rings, move quality bar, and game table', () => {
    render(
      <PlayerDetailsPage
        details={sampleDetails}
        accuracySummary={sampleAccuracySummary}
        accuracyProgress={{
          status: 'completed',
          completedGames: 2,
          totalGames: 2,
          cachedHits: 1,
          completedMoves: 60,
          totalMoves: 60,
          etaMs: 0,
          elapsedMs: 12400,
          currentGameLabel: null,
        }}
        totalAvailableGames={24}
        onRunAccuracyScan={vi.fn()}
        onCancelAccuracyScan={vi.fn()}
        onNewSearch={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /Re-run/i })).toBeInTheDocument();

    const openingCard = screen.getByTestId('phase-card-opening');
    expect(within(openingCard).getByText('93.2%')).toBeInTheDocument();

    const middleCard = screen.getByTestId('phase-card-middlegame');
    expect(within(middleCard).getByText('85.4%')).toBeInTheDocument();

    const endgameCard = screen.getByTestId('phase-card-endgame');
    expect(within(endgameCard).getByText('89.1%')).toBeInTheDocument();

    expect(
      screen.getByRole('img', { name: 'Overall Stockfish accuracy: 88.6%' })
    ).toBeInTheDocument();
    const moveQuality = screen.getByTestId('move-quality-bar');
    expect(within(moveQuality).getByText('Best')).toBeInTheDocument();
    expect(within(moveQuality).getByText('Blunder')).toBeInTheDocument();
    expect(within(moveQuality).getByText('34')).toBeInTheDocument();

    expect(screen.getByText('Per-Game Accuracy Breakdown (1)')).toBeInTheDocument();
    expect(screen.getByText('91.5%')).toBeInTheDocument();
  });
});
