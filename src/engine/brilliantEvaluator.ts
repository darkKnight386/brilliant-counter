import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type { SacrificeCandidate } from '../types/chess';
import type { UciEngineAdapter } from './uciEngine';
import {
  evaluateBrilliantRules,
  fenSideToMove,
  scoreToExpectedPoints,
  scoreToUserCentipawns,
  type UciScore,
} from './uciParser';

export interface DepthPassResult {
  epBest: number;
  epPlayed: number;
  epBestAlternative: number;
  epLost: number;
  scoreCpAfter: number | null;
  mateAfter: number | null;
  isBrilliant: boolean;
}

export interface EngineCandidateOutcome extends DepthPassResult {
  rejectedAt: 'fast-pass' | 'confirm-pass' | null;
}

async function runEvaluationPass(
  candidate: SacrificeCandidate,
  depth: number,
  userRating: number | null,
  engine: UciEngineAdapter,
  fastPassTolerance: boolean,
  signal?: AbortSignal
): Promise<DepthPassResult> {
  const beforeAnalysis = await engine.analyzePosition(
    candidate.fenBefore,
    depth,
    BRILLIANT_CONFIG.MULTIPV,
    signal
  );

  const line1 = beforeAnalysis.lines[0];
  if (!line1) {
    return {
      epBest: 0.5,
      epPlayed: 0,
      epBestAlternative: 0.5,
      epLost: 0.5,
      scoreCpAfter: null,
      mateAfter: null,
      isBrilliant: false,
    };
  }

  const line2 = beforeAnalysis.lines[1];
  const sideBefore = fenSideToMove(candidate.fenBefore);
  const sideAfter = fenSideToMove(candidate.fenAfter);

  const pv1Move = line1.pv[0];
  const pv2Move = line2?.pv[0];

  const ep1 = scoreToExpectedPoints(line1.score, sideBefore, candidate.userColor);
  const ep2 = line2 ? scoreToExpectedPoints(line2.score, sideBefore, candidate.userColor) : ep1;

  let epBest: number;
  let epPlayed: number;
  let epBestAlternative: number;
  let playedScore: UciScore;
  let playedScoreSide = sideBefore;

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
    // Early short-circuit: if best move other than played move already exceeds winning threshold
    const maxAltBound = fastPassTolerance
      ? Math.min(0.99, BRILLIANT_CONFIG.MAX_BEST_ALT_EP + BRILLIANT_CONFIG.FAST_PASS_MAX_ALT_MARGIN)
      : BRILLIANT_CONFIG.MAX_BEST_ALT_EP;

    if (ep1 >= maxAltBound) {
      return {
        epBest: ep1,
        epPlayed: 0,
        epBestAlternative: ep1,
        epLost: ep1,
        scoreCpAfter: null,
        mateAfter: null,
        isBrilliant: false,
      };
    }

    // Played move was not in top 2 -> evaluate position after the move
    const afterAnalysis = await engine.analyzePosition(candidate.fenAfter, depth, 1, signal);
    const afterLine = afterAnalysis.lines[0];

    if (!afterLine) {
      return {
        epBest: ep1,
        epPlayed: 0,
        epBestAlternative: ep1,
        epLost: ep1,
        scoreCpAfter: null,
        mateAfter: null,
        isBrilliant: false,
      };
    }

    epPlayed = scoreToExpectedPoints(afterLine.score, sideAfter, candidate.userColor);
    epBest = Math.max(ep1, epPlayed);
    epBestAlternative = ep1;
    playedScore = afterLine.score;
    playedScoreSide = sideAfter;
  }

  const ruleEval = evaluateBrilliantRules({
    epBest,
    epPlayed,
    epBestAlternative,
    userRating,
    fastPassTolerance,
  });

  const scoreCpAfter = scoreToUserCentipawns(playedScore, playedScoreSide, candidate.userColor);
  const mateAfter =
    playedScore.type === 'mate'
      ? playedScoreSide === candidate.userColor
        ? playedScore.value
        : -playedScore.value
      : null;

  return {
    epBest,
    epPlayed,
    epBestAlternative,
    epLost: ruleEval.epLost,
    scoreCpAfter,
    mateAfter,
    isBrilliant: ruleEval.isBrilliant,
  };
}

/**
 * Evaluates a Step 1 candidate using a fast depth-10 pass followed by a depth-16
 * confirmation pass on survivors.
 */
export async function evaluateCandidateWithEngine(
  candidate: SacrificeCandidate,
  userRating: number | null,
  engine: UciEngineAdapter,
  signal?: AbortSignal
): Promise<EngineCandidateOutcome> {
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

  return {
    ...confirmResult,
    rejectedAt: confirmResult.isBrilliant ? null : 'confirm-pass',
  };
}
