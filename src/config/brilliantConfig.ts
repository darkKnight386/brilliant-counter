/**
 * Tunable thresholds and constants for Brilliant Counter's detection algorithm.
 * Increment ALGORITHM_VERSION whenever you change thresholds so cached game
 * analyses are automatically recomputed against the new rules.
 */
export const BRILLIANT_CONFIG = {
  /** Bump this string to invalidate old IndexedDB game analysis entries. */
  ALGORITHM_VERSION: '1.0.0',

  /** Standard piece values used for static exchange evaluation (SEE). */
  PIECE_VALUES: {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0,
  } as const,

  /** Minimum net material sacrifice (in pawn units) required for Step 1 candidacy. */
  MIN_NET_SACRIFICE: 2,

  /**
   * Minimum pre-existing material loss on a square to classify a piece as
   * "already trapped and lost anyway" before the move is played.
   */
  TRAPPED_BEFORE_THRESHOLD: 2,

  /** Stockfish MultiPV setting when evaluating the pre-move position. */
  MULTIPV: 2,

  /** Fast screening search depth for candidate pruning. */
  FAST_DEPTH: 10,

  /**
   * Extra tolerance added during the depth-10 fast pass so deep tactics aren't
   * prematurely pruned before depth-16 confirmation, while still dropping blunders.
   */
  FAST_PASS_EP_LOSS_MARGIN: 0.04,
  FAST_PASS_MIN_EP_MARGIN: 0.1,
  FAST_PASS_MAX_ALT_MARGIN: 0.04,

  /** Confirmation search depth for candidates that survive the fast pass. */
  CONFIRM_DEPTH: 16,

  /** Logistic coefficient for converting centipawns to expected points (Lichess/Chess.com scale). */
  EXPECTED_POINTS_COEFF: 0.00368208,

  /** Maximum expected-points loss vs. best move for standard-rated players (>= 1200). */
  MAX_EP_LOSS_STANDARD: 0.02,

  /** Looser expected-points loss threshold for players rated below RATING_THRESHOLD_LOW. */
  MAX_EP_LOSS_UNDER_1200: 0.04,

  /** Rating boundary below which MAX_EP_LOSS_UNDER_1200 applies. */
  RATING_THRESHOLD_LOW: 1200,

  /** Minimum expected points in the position after playing the move (not lost afterwards). */
  MIN_EP_AFTER_MOVE: 0.45,

  /**
   * Maximum expected points of the best alternative move (user wasn't already
   * completely winning without playing the sacrifice).
   */
  MAX_BEST_ALT_EP: 0.92,

  /** Maximum number of Stockfish Web Workers in the pool. */
  MAX_ENGINE_WORKERS: 4,

  /** Chess.com API rate-limit retry settings (ms). */
  API_RETRY_BASE_DELAY_MS: 1500,
  API_MAX_RETRIES: 4,
} as const;

export type PieceLetter = keyof typeof BRILLIANT_CONFIG.PIECE_VALUES;
