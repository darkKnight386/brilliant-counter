import type { PieceLetter, StockfishVariant } from '../../config/brilliantConfig';
import type { UserColor } from '../../types/chess';
import type { UciScore } from '../uciParser';

export type BrilliantAlgoId =
  | 'ours-v3'
  | 'mute-exchange-v8'
  | 'wintrchess'
  | 'wintrchess-lib'
  | 'freechess-legacy'
  | 'whatsthisposition'
  | 'wazir'
  | 'chess-analyzer-v2'
  | 'en-croissant'
  | 'chesskit';

export type AccuracyAlgoId =
  | 'ours-lichess-mean'
  | 'lichess-official'
  | 'whatsthisposition'
  | 'wazir'
  | 'chessgrader-caps2'
  | 'chess-analyzer-v2'
  | 'old-caps-v1'
  | 'freechess-buckets';

export type ClassificationSchemeId =
  | 'chesscom-v2'
  | 'wintrchess'
  | 'wintrchess-lib'
  | 'lichess'
  | 'freechess-legacy';

export type LabMoveClass =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'book'
  | 'forced';

export interface BrilliantAlgoMeta {
  id: BrilliantAlgoId;
  name: string;
  shortName: string;
  sourceLabel: string;
  sourceUrl: string;
  license: string;
  kind: 'production' | 'pulled-model' | 'adapted-rules';
  summary: string;
  isDefault?: boolean;
}

export interface AccuracyAlgoMeta {
  id: AccuracyAlgoId;
  name: string;
  shortName: string;
  sourceLabel: string;
  sourceUrl: string;
  license: string;
  formula: string;
  reportedMae: string;
  isDefault?: boolean;
}

export interface EngineLineEvidence {
  score: UciScore;
  /** User-POV centipawns (null for mate scores). */
  cp: number | null;
  /** User-POV mate (null for cp scores). Positive = user mates. */
  mate: number | null;
  /** Full PV in UCI LAN notation. */
  pv: string[];
  /** First move of the PV in UCI LAN notation. */
  uci: string;
}

export interface SharedMoveEvidence {
  fenPrevious?: string;
  fenBefore: string;
  fenAfter: string;
  san: string;
  lan: string;
  from: string;
  to: string;
  piece: PieceLetter;
  captured?: PieceLetter;
  promotion?: PieceLetter;
  isCheckBefore: boolean;
  isCheckAfter: boolean;
  isCheckmateAfter: boolean;
  userColor: UserColor;
  userRating: number | null;
  legalMovesCount: number;
  depth: number;
  engineVariant: StockfishVariant;
  /** Top lines (up to MultiPV 2) on fenBefore, in user POV. */
  beforeLines: EngineLineEvidence[];
  /** Evaluation of the played move on fenBefore (exact same depth). */
  playedLine: EngineLineEvidence;
  /** Top line on fenAfter (opponent's best reply), in user POV. */
  afterTopLine: EngineLineEvidence | null;
  /** Best non-sacrificing line on fenBefore, searched when PV2 is also a sacrifice (for whatsthisposition). */
  quietLine: EngineLineEvidence | null;
  /** Precomputed result of brilliant-counter v3.1.0 (includes Step 1 + depth-10/18 + depth-14 follow-up). */
  oursOutcome?: {
    isBrilliant: boolean;
    rejectedAt: 'step-1' | 'fast-pass' | 'confirm-pass' | 'real-sacrifice' | null;
    reason: string;
    epLost: number;
    epPlayed: number;
    epAlt: number;
  };
  /** Precomputed Mute Exchange v8 decision (lazy-loaded 400-tree GBDT). */
  muteExchangeOutcome?: {
    candidate: boolean;
    score: number;
    brilliant: boolean;
    cutoff: number;
    error?: string;
  };
}

export interface BrilliantAlgoResult {
  id: BrilliantAlgoId;
  isBrilliant: boolean;
  scoreLabel?: string;
  reason: string;
  gates: Array<{ label: string; passed: boolean; detail: string }>;
}

export interface AccuracyMoveSample {
  ply: number;
  san?: string;
  /** Mover-POV centipawns before (best move). */
  cpBefore: number;
  /** Mover-POV centipawns after (played move). */
  cpAfter: number;
  /** Mover-POV expected points [0, 1] using Lichess k=0.00368208. */
  epBest: number;
  epPlayed: number;
  /** Optional mover-POV white-POV cp for volatility windows. */
  whiteCpBefore?: number;
  whiteCpAfter?: number;
  isForced?: boolean;
  isBook?: boolean;
  isMateBest?: boolean;
  isMatePlayed?: boolean;
  matePlayed?: number | null;
}

export interface AccuracyAlgoResult {
  id: AccuracyAlgoId;
  accuracy: number | null;
  perMoveMean: number | null;
  note: string;
}

export interface ClassificationMoveInput {
  cpBefore: number;
  cpAfter: number;
  mateBefore: number | null;
  mateAfter: number | null;
  epBest: number;
  epPlayed: number;
  epSecond: number | null;
  prevOpponentEpLoss: number | null;
  prevOpponentClass?: LabMoveClass | null;
  isTopMove: boolean;
  isBook: boolean;
  isForced: boolean;
  isSacrifice: boolean;
  isRecapture: boolean;
  capturedFree: boolean;
  givesCheck: boolean;
  createsMateThreat: boolean;
  materialLossInLine: number;
  userRating: number | null;
}

export interface LabClassificationComparison {
  scheme: ClassificationSchemeId;
  label: string;
  moveClass: LabMoveClass;
  glyph: string;
  reason: string;
}
