// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HomePage } from '../HomePage';
import { ResultsPage } from '../ResultsPage';
import { Footer } from '../Footer';
import { App } from '../../App';
import { formatAcceptedLine } from '../../utils/formatters';
import type { AnalysisSummary } from '../../engine/analysisRunner';

const emptySummary: AnalysisSummary = {
  username: 'solidplayer',
  profile: { username: 'solidplayer', url: 'https://www.chess.com/member/solidplayer' },
  limit: 50,
  timeControl: 'all',
  totalGames: 50,
  cachedGames: 0,
  newlyAnalyzedGames: 50,
  totalCandidates: 3,
  brilliants: [],
  brilliantsPer100Games: 0,
  mostInSingleGame: 0,
  favoriteSacrificedPiece: null,
  byMonth: [{ monthKey: '2026-12', games: 50, brilliants: 0 }],
  byTimeControl: [{ timeClass: 'blitz', games: 50, brilliants: 0 }],
  elapsedMs: 4200,
};

const sampleSummary: AnalysisSummary = {
  ...emptySummary,
  username: 'hikaru',
  totalGames: 20,
  brilliantsPer100Games: 5.0,
  mostInSingleGame: 1,
  favoriteSacrificedPiece: 'q',
  byMonth: [{ monthKey: '2026-12', games: 20, brilliants: 1 }],
  brilliants: [
    {
      id: 'https://www.chess.com/game/live/999#9',
      gameUrl: 'https://www.chess.com/game/live/999',
      endTime: 1797465600,
      monthKey: '2026-12',
      timeClass: 'blitz',
      opponentUsername: 'GrandmasterOpp',
      opponentRating: 3100,
      userRating: 3250,
      userColor: 'w',
      outcome: 'win',
      resultLabel: '1-0',
      pgn: '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0',
      ply: 9,
      moveNumber: 5,
      san: 'Nxe5',
      lan: 'f3e5',
      from: 'f3',
      to: 'e5',
      piece: 'n',
      sacrificedPiece: 'q',
      sacrificedSquare: 'd1',
      fenBefore: 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5',
      fenAfter: 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5',
      netSacrifice: 5,
      epBest: 0.9,
      epPlayed: 0.9,
      epBestAlternative: 0.65,
      epLost: 0,
      scoreCpAfter: null,
      mateAfter: 2,
      bestMoveSan: 'Nxe5',
      bestMoveLan: 'f3e5',
      evalBefore: { cp: null, mate: 3 },
      evalAfter: { cp: null, mate: 2 },
      acceptedLineSan: ['Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
      acceptedLineForcedMate: true,
    },
  ],
};

describe('UI pages and components', () => {
  it('renders HomePage and validates submission callback', () => {
    let submitted: unknown = null;
    render(
      <>
        <HomePage
          initialUsername=""
          initialLimit={50}
          initialTimeControl="all"
          errorMessage={null}
          hasSavedResults={false}
          onViewSavedResults={() => {}}
          onStartAnalysis={(p) => {
            submitted = p;
          }}
        />
        <Footer />
      </>
    );

    const input = screen.getByLabelText(/Chess.com Username/i);
    fireEvent.change(input, { target: { value: 'hikaru' } });
    fireEvent.click(screen.getByRole('button', { name: /Analyze/i }));

    expect(submitted).toEqual({
      username: 'hikaru',
      limit: 50,
      timeControl: 'all',
      engineVariant: 'lite',
    });

    fireEvent.click(screen.getByRole('button', { name: /Stockfish 19 Normal/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze/i }));
    expect(submitted).toEqual({
      username: 'hikaru',
      limit: 50,
      timeControl: 'all',
      engineVariant: 'full',
    });

    expect(
      screen.getByText(/Not affiliated with Chess\.com\. Counts are estimates/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^GPL-3\.0$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Source Code \(GitHub\)/i })).toHaveAttribute(
      'href',
      'https://github.com/darkKnight386/brilliant-counter'
    );
    expect(screen.getByRole('link', { name: /AGPL-3\.0 License/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Third-Party Notices/i })).toBeInTheDocument();
  });

  it('shows friendly message when zero brilliants are found', () => {
    render(<ResultsPage summary={emptySummary} onNewSearch={() => {}} />);
    expect(screen.getByTestId('total-brilliant-count')).toHaveTextContent('0');
    expect(screen.getByText(/No brilliant moves found in this batch/i)).toBeInTheDocument();
  });

  it('renders ResultsPage gallery with Why brilliant? panel and opens GameReplayModal on card click', () => {
    render(<ResultsPage summary={sampleSummary} onNewSearch={() => {}} />);
    expect(screen.getByTestId('total-brilliant-count')).toHaveTextContent('1');
    expect(screen.getByText('5.0')).toBeInTheDocument();
    expect(screen.getAllByText('Queen').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Why brilliant\?/i)).toBeInTheDocument();
    expect(screen.getByText(/5\.\.\. Bxd1 6\. Bxf7\+ Ke7 7\. Nd5#/i)).toBeInTheDocument();

    const card = screen.getByRole('button', { name: /5\. Nxe5!!/i });
    fireEvent.click(card);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next move/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Previous move/i })).toBeInTheDocument();
  });

  it('formats accepted sacrifice lines with accurate move numbers for White and Black', () => {
    expect(formatAcceptedLine(['Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'], 5, 'w')).toBe(
      '5... Bxd1 6. Bxf7+ Ke7 7. Nd5#'
    );
    expect(formatAcceptedLine(['Rxe5', 'Rc1+', 'Re1', 'Rxe1#'], 27, 'b')).toBe(
      '28. Rxe5 Rc1+ 29. Re1 Rxe1#'
    );
  });

  it('always shows navigation tabs and opens Player Details lookup or empty Brilliants tab without a prior scan', () => {
    window.location.hash = '#/';
    render(<App />);

    const nav = screen.getByRole('navigation', { name: /App navigation tabs/i });
    expect(nav).toBeInTheDocument();

    // Switch to Player Details tab directly on fresh session
    fireEvent.click(screen.getByRole('button', { name: /Player Details|Details/i }));
    expect(screen.getByRole('button', { name: /Load Details/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Chess\.com Username/i)).toBeInTheDocument();

    // Switch to Algorithm Lab tab
    fireEvent.click(screen.getByRole('button', { name: /Algorithm Lab|Lab/i }));
    expect(screen.getByRole('heading', { name: /Algorithm Lab/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Brilliant Detectors \(10\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Accuracy & Grading \(8\)/i })).toBeInTheDocument();

    // Switch to Brilliant Moves tab
    fireEvent.click(screen.getByRole('button', { name: /Brilliant Moves|Brilliants/i }));
    expect(screen.getByText(/No Brilliant Scan Yet/i)).toBeInTheDocument();

    // Back to Scan via CTA
    fireEvent.click(screen.getByRole('button', { name: /Go to Scan/i }));
    expect(screen.getByRole('button', { name: /^Analyze$/i })).toBeInTheDocument();
  });
});
