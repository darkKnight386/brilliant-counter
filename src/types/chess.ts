import type { PieceLetter } from '../config/brilliantConfig';

export type TimeControlFilter = 'all' | 'bullet' | 'blitz' | 'rapid' | 'daily';
export type TimeClass = Exclude<TimeControlFilter, 'all'>;
export type GameCountOption = 50 | 200 | 'all';
export type UserColor = 'w' | 'b';
export type GameOutcome = 'win' | 'loss' | 'draw';

export interface PlayerProfile {
  username: string;
  url: string;
  avatar?: string;
  title?: string;
  name?: string;
  country?: string;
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
}
