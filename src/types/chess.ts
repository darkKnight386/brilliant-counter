import type { PieceLetter, StockfishVariant } from '../config/brilliantConfig';

export type TimeControlFilter = 'all' | 'bullet' | 'blitz' | 'rapid' | 'daily';
export type TimeClass = Exclude<TimeControlFilter, 'all'>;
export type GameCountOption = 50 | 200 | 'all';
export type UserColor = 'w' | 'b';
export type GameOutcome = 'win' | 'loss' | 'draw';
export type GamePhase = 'opening' | 'middlegame' | 'endgame';
export type MoveQualityBucket =
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface PlayerProfile {
  username: string;
  url: string;
  avatar?: string;
  title?: string;
  name?: string;
  country?: string;
  countryCode?: string;
  followers?: number;
  joined?: number;
  lastOnline?: number;
  status?: string;
  league?: string;
  isStreamer?: boolean;
  verified?: boolean;
}

export interface RatingModeStats {
  current: number | null;
  currentDate: number | null;
  best: number | null;
  bestDate: number | null;
  bestGameUrl?: string;
  wins: number;
  losses: number;
  draws: number;
}

export interface PlayerStats {
  rapid?: RatingModeStats;
  blitz?: RatingModeStats;
  bullet?: RatingModeStats;
  daily?: RatingModeStats;
  puzzlesBest?: number | null;
  puzzlesLowest?: number | null;
  puzzleRushBest?: number | null;
  fetchedAt: number;
}

export interface FetchedGame {
  url: string;
  pgn: string;
  endTime: number;
  timeClass: TimeClass;
  timeControl: string;
  rated: boolean;
  userColor: UserColor;
  userRating: number | null;
  opponentUsername: string;
  opponentRating: number | null;
  outcome: GameOutcome;
  resultLabel: string;
  userAccuracy?: number | null;
  opponentAccuracy?: number | null;
  userResultReason?: string;
  opponentResultReason?: string;
  eco?: string;
  openingName?: string;
  openingUrl?: string;
  moveCount?: number;
  terminationPhase?: GamePhase;
}

export type ChessComErrorCode =
  | 'USER_NOT_FOUND'
  | 'NO_GAMES'
  | 'NO_MATCHING_GAMES'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'INVALID_INPUT';

export interface OfferedPiece {
  square: string;
  piece: PieceLetter;
  maxMaterialLost: number;
  netSacrifice: number;
}

export interface SacrificeCandidate {
  ply: number;
  moveNumber: number;
  san: string;
  lan: string;
  from: string;
  to: string;
  piece: PieceLetter;
  captured?: PieceLetter;
  fenBefore: string;
  fenAfter: string;
  userColor: UserColor;
  sacrificedPiece: PieceLetter;
  sacrificedSquare: string;
  maxMaterialLost: number;
  capturedValue: number;
  netSacrifice: number;
  offeredPieces: OfferedPiece[];
}

export interface EngineEvalSummary {
  cp: number | null;
  mate: number | null;
}

export interface BrilliantMove {
  id: string;
  gameUrl: string;
  endTime: number;
  monthKey: string;
  timeClass: TimeClass;
  opponentUsername: string;
  opponentRating: number | null;
  userRating: number | null;
  userColor: UserColor;
  outcome: GameOutcome;
  resultLabel: string;
  pgn: string;

  ply: number;
  moveNumber: number;
  san: string;
  lan: string;
  from: string;
  to: string;
  piece: PieceLetter;
  sacrificedPiece: PieceLetter;
  sacrificedSquare: string;
  fenBefore: string;
  fenAfter: string;
  netSacrifice: number;

  epBest: number;
  epPlayed: number;
  epBestAlternative: number;
  epLost: number;
  scoreCpAfter: number | null;
  mateAfter: number | null;

  bestMoveSan: string;
  bestMoveLan: string;
  evalBefore: EngineEvalSummary;
  evalAfter: EngineEvalSummary;
  acceptedLineSan: string[];
  acceptedLineForcedMate: boolean;
}

export interface AnalyzedGameRecord {
  cacheKey: string;
  gameUrl: string;
  username: string;
  algorithmVersion: string;
  endTime: number;
  timeClass: TimeClass;
  userColor: UserColor;
  userRating: number | null;
  opponentUsername: string;
  opponentRating: number | null;
  outcome: GameOutcome;
  resultLabel: string;
  pgn: string;
  candidateCount: number;
  brilliants: BrilliantMove[];
  analyzedAt: number;
  userAccuracy?: number | null;
  opponentAccuracy?: number | null;
  userResultReason?: string;
  opponentResultReason?: string;
  eco?: string;
  openingName?: string;
  openingUrl?: string;
  moveCount?: number;
  terminationPhase?: GamePhase;
}

export interface MoveQualityCounts {
  best: number;
  excellent: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface PhaseAccuracyStats {
  moves: number;
  accuracy: number | null;
  avgEpLoss: number;
  avgCpLoss: number;
  best: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
}

export interface GamePhaseAccuracy {
  cacheKey: string;
  gameUrl: string;
  username: string;
  accuracyVersion: string;
  engineVariant?: StockfishVariant;
  depth: number;
  endTime: number;
  timeClass: TimeClass;
  userColor: UserColor;
  opponentUsername: string;
  opponentRating: number | null;
  userRating: number | null;
  outcome: GameOutcome;
  resultLabel: string;
  openingName?: string;
  chessComAccuracy: number | null;
  overall: PhaseAccuracyStats;
  opening: PhaseAccuracyStats;
  middlegame: PhaseAccuracyStats;
  endgame: PhaseAccuracyStats;
  moveQuality: MoveQualityCounts;
  analyzedAt: number;
}

export interface TimeControlAccuracyStat {
  timeClass: TimeClass;
  games: number;
  accuracy: number | null;
  avgCpLoss: number;
}

export interface PlayerAccuracySummary {
  username: string;
  engineVariant?: StockfishVariant;
  depth: number;
  gamesAnalyzed: number;
  cachedGames: number;
  overall: PhaseAccuracyStats;
  opening: PhaseAccuracyStats;
  middlegame: PhaseAccuracyStats;
  endgame: PhaseAccuracyStats;
  moveQuality: MoveQualityCounts;
  byTimeControl: TimeControlAccuracyStat[];
  games: GamePhaseAccuracy[];
  elapsedMs: number;
}

export interface WldStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
}

export interface ColorSplitStats {
  white: WldStats;
  black: WldStats;
}

export interface TimeControlDetailStat extends WldStats {
  timeClass: TimeClass;
  avgUserRating: number | null;
  avgAccuracy: number | null;
  accuracyGames: number;
}

export interface TerminationStat {
  reason: string;
  label: string;
  count: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface OpeningStat extends WldStats {
  key: string;
  eco: string;
  name: string;
  url?: string;
  asWhite: number;
  asBlack: number;
}

export interface RatingPoint {
  endTime: number;
  rating: number;
  timeClass: TimeClass;
  outcome: GameOutcome;
  opponentUsername: string;
}

export interface AccuracyPoint {
  endTime: number;
  accuracy: number;
  timeClass: TimeClass;
  outcome: GameOutcome;
  opponentUsername: string;
}

export interface PhaseOutcomeStat extends WldStats {
  phase: GamePhase;
  reachedGames: number;
  reachedPct: number;
  decidedPct: number;
}

export interface DayOfWeekStat extends WldStats {
  dayIndex: number; // 0 = Sun ... 6 = Sat
  label: string;
}

export interface BestWinHighlight {
  gameUrl: string;
  opponentUsername: string;
  opponentRating: number;
  userRating: number | null;
  timeClass: TimeClass;
  endTime: number;
  openingName?: string;
}

export interface BrilliantInsightStats {
  total: number;
  winsInBrilliantGames: number;
  lossesInBrilliantGames: number;
  drawsInBrilliantGames: number;
  forcedMates: number;
  avgEpLost: number | null;
  byPiece: Array<{ piece: PieceLetter; count: number }>;
}

export interface PlayerDetailsSnapshot {
  username: string;
  profile: PlayerProfile;
  stats: PlayerStats | null;
  overall: WldStats;
  byColor: ColorSplitStats;
  byTimeControl: TimeControlDetailStat[];
  byPhase: PhaseOutcomeStat[];
  avgGameMoves: number | null;
  gamesWithPhaseData: number;
  endgameReachRate: number;
  chessComAccuracy: {
    gamesWithData: number;
    overall: number | null;
    asWhite: number | null;
    asBlack: number | null;
    byTimeControl: Array<{ timeClass: TimeClass; games: number; avg: number }>;
    trend: AccuracyPoint[];
  };
  ratingTrend: RatingPoint[];
  terminations: TerminationStat[];
  openings: OpeningStat[];
  openingsAsWhite: OpeningStat[];
  openingsAsBlack: OpeningStat[];
  dayOfWeek: DayOfWeekStat[];
  streaks: {
    currentStreakType: GameOutcome | null;
    currentStreakCount: number;
    longestWinStreak: number;
    longestUnbeatenStreak: number;
  };
  bestWin: BestWinHighlight | null;
  brilliantInsights: BrilliantInsightStats;
}
