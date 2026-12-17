import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type { EngineEvalSummary, OfferedPiece, SacrificeCandidate } from '../types/chess';
import { checkRealSacrifice } from './realSacrificeCheck';
import type { AnalyzePositionOptions, EngineAnalysisResult, UciEngineAdapter } from './uciEngine';
import {
  evaluateBrilliantRules,
  fenSideToMove,
  scoreToEvalSummary,
  scoreToExpectedPoints,
  scoreToUserCentipawns,
  uciToSan,
  type UciScore,
} from './uciParser';

export class MissingEngineScoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingEngineScoreError';
  }
}

export interface DepthPassResult {
  epBest: number;
  epPlayed: number;
  epBestAlternative: number;
  epLost: number;
  scoreCpAfter: number | null;
  mateAfter: number | null;
  bestMoveLan: string;
  bestMoveSan: string;
  evalBefore: EngineEvalSummary;
  evalAfter: EngineEvalSummary;
  isBrilliant: boolean;
}

export interface EngineCandidateOutcome extends DepthPassResult {
  rejectedAt: 'fast-pass' | 'confirm-pass' | 'real-sacrifice' | null;
  verifiedSacrificePiece: OfferedPiece;
  acceptedLineSan: string[];
  acceptedLineForcedMate: boolean;
}

async function analyzePositionWithRetry(
  engine: UciEngineAdapter,
  fen: string,
  depth: number,
  multiPv: number,
  signal?: AbortSignal,
  options?: AnalyzePositionOptions
): Promise<EngineAnalysisResult> {
  const first = await engine.analyzePosition(fen, depth, multiPv, signal, options);
  if (first.lines.length > 0 && first.lines[0]?.score) {
    return first;
  }

  // Retry once after resetting engine state if a score line was missing
  if (engine.newGame) {
    await engine.newGame(signal);
  }
  const second = await engine.analyzePosition(fen, depth, multiPv, signal, options);
  if (second.lines.length > 0 && second.lines[0]?.score) {
    return second;
  }

  const moveCtx = options?.searchMoves?.length ? ` (searchmoves ${options.searchMoves.join(' ')})` : '';
  throw new MissingEngineScoreError(
    `Stockfish returned no evaluation score at depth ${depth}${moveCtx} for FEN: ${fen}`
  );
}

async function runEvaluationPass(
  candidate: SacrificeCandidate,
  depth: number,
  userRating: number | null,
  engine: UciEngineAdapter,
  fastPassTolerance: boolean,
  signal?: AbortSignal
): Promise<DepthPassResult> {
  const beforeAnalysis = await analyzePositionWithRetry(
    engine,
    candidate.fenBefore,
    depth,
    BRILLIANT_CONFIG.MULTIPV,
    signal
  );

  const line1 = beforeAnalysis.lines[0];
  const line2 = beforeAnalysis.lines[1];
  const sideBefore = fenSideToMove(candidate.fenBefore);

  const pv1Move = line1.pv[0] ?? '';
  const pv2Move = line2?.pv[0] ?? '';
  const bestMoveLan = pv1Move || beforeAnalysis.bestMove || candidate.lan;
  const bestMoveSan = uciToSan(candidate.fenBefore, bestMoveLan);

  const ep1 = scoreToExpectedPoints(line1.score, sideBefore, candidate.userColor);
  const ep2 = line2 ? scoreToExpectedPoints(line2.score, sideBefore, candidate.userColor) : ep1;
  const evalBefore = scoreToEvalSummary(line1.score, sideBefore, candidate.userColor);

  let epBest: number;
  let epPlayed: number;
  let epBestAlternative: number;
  let playedScore: UciScore;

  if (candidate.lan === pv1Move) {
    epBest = ep1;
    epPlayed = ep1;
    epBestAlternative = ep2;
    playedScore = line1.score;
  } else if (candidate.lan === pv2Move) {
    epBest = ep1;
    epPlayed = ep2;
    epBestAlternative = ep1;
    playedScore = line2.score;
  } else {
    // Fair same-depth comparison from fenBefore using UCI "searchmoves"
    const playedAnalysis = await analyzePositionWithRetry(
      engine,
      candidate.fenBefore,
      depth,
      1,
      signal,
      { searchMoves: [candidate.lan] }
    );
    const playedLine = playedAnalysis.lines[0];

    epPlayed = scoreToExpectedPoints(playedLine.score, sideBefore, candidate.userColor);
    epBest = Math.max(ep1, epPlayed);
    epBestAlternative = ep1;
    playedScore = playedLine.score;
  }

  const ruleEval = evaluateBrilliantRules({
    epBest,
    epPlayed,
    epBestAlternative,
    userRating,
    fastPassTolerance,
  });

  const evalAfter = scoreToEvalSummary(playedScore, sideBefore, candidate.userColor);
  const scoreCpAfter = scoreToUserCentipawns(playedScore, sideBefore, candidate.userColor);
  const mateAfter = evalAfter.mate;

  return {
    epBest,
    epPlayed,
    epBestAlternative,
    epLost: ruleEval.epLost,
    scoreCpAfter,
    mateAfter,
    bestMoveLan,
    bestMoveSan,
    evalBefore,
    evalAfter,
    isBrilliant: ruleEval.isBrilliant,
  };
}

/**
 * Evaluates a Step 1 candidate using:
 * 1) Fast depth-10 pass (allows up to 0.15 EP loss)
 * 2) Confirmation depth-18 pass (strict 0.02 EP loss via searchmoves on fenBefore)
 * 3) Follow-up real-sacrifice check (if enabled in BRILLIANT_CONFIG)
 */
export async function evaluateCandidateWithEngine(
  candidate: SacrificeCandidate,
  userRating: number | null,
  engine: UciEngineAdapter,
  signal?: AbortSignal
): Promise<EngineCandidateOutcome> {
  if (engine.newGame) {
    await engine.newGame(signal);
  }

  const defaultPiece: OfferedPiece = candidate.offeredPieces?.[0] ?? {
    square: candidate.sacrificedSquare,
    piece: candidate.sacrificedPiece,
    maxMaterialLost: candidate.maxMaterialLost,
    netSacrifice: candidate.netSacrifice,
  };

  const fastResult = await runEvaluationPass(
    candidate,
    BRILLIANT_CONFIG.FAST_DEPTH,
    userRating,
    engine,
    true,
    signal
  );

  if (!fastResult.isBrilliant) {
    return {
      ...fastResult,
      isBrilliant: false,
      rejectedAt: 'fast-pass',
      verifiedSacrificePiece: defaultPiece,
      acceptedLineSan: [],
      acceptedLineForcedMate: false,
    };
  }

  const confirmResult = await runEvaluationPass(
    candidate,
    BRILLIANT_CONFIG.CONFIRM_DEPTH,
    userRating,
    engine,
    false,
    signal
  );

  if (!confirmResult.isBrilliant) {
    return {
      ...confirmResult,
      isBrilliant: false,
      rejectedAt: 'confirm-pass',
      verifiedSacrificePiece: defaultPiece,
      acceptedLineSan: [],
      acceptedLineForcedMate: false,
    };
  }

  const sacrificeOutcome = await checkRealSacrifice(candidate, engine, signal);
  if (!sacrificeOutcome.isRealSacrifice) {
    return {
      ...confirmResult,
      isBrilliant: false,
      rejectedAt: 'real-sacrifice',
      verifiedSacrificePiece: sacrificeOutcome.verifiedPiece,
      acceptedLineSan: sacrificeOutcome.acceptedLineSan,
      acceptedLineForcedMate: sacrificeOutcome.isForcedMate,
    };
  }

  return {
    ...confirmResult,
    isBrilliant: true,
    rejectedAt: null,
    verifiedSacrificePiece: sacrificeOutcome.verifiedPiece,
    acceptedLineSan: sacrificeOutcome.acceptedLineSan,
    acceptedLineForcedMate: sacrificeOutcome.isForcedMate,
  };
}
