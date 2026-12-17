import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type { EngineEvalSummary, OfferedPiece, SacrificeCandidate } from '../types/chess';
import { checkRealSacrifice } from './realSacrificeCheck';
import type { UciEngineAdapter } from './uciEngine';
import {
  evaluateBrilliantRules,
  fenSideToMove,
  scoreToEvalSummary,
  scoreToExpectedPoints,
  scoreToUserCentipawns,
  uciToSan,
  type UciScore,
} from './uciParser';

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
      bestMoveLan: candidate.lan,
      bestMoveSan: candidate.san,
      evalBefore: { cp: null, mate: null },
      evalAfter: { cp: null, mate: null },
      isBrilliant: false,
    };
  }

  const line2 = beforeAnalysis.lines[1];
  const sideBefore = fenSideToMove(candidate.fenBefore);

  const pv1Move = line1.pv[0] ?? '';
  const pv2Move = line2?.pv[0] ?? '';
  const bestMoveLan = pv1Move || candidate.lan;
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
        bestMoveLan,
        bestMoveSan,
        evalBefore,
        evalAfter: { cp: null, mate: null },
        isBrilliant: false,
      };
    }

    // Fair same-depth comparison from fenBefore using UCI "searchmoves"
    const playedAnalysis = await engine.analyzePosition(
      candidate.fenBefore,
      depth,
      1,
      signal,
      { searchMoves: [candidate.lan] }
    );
    const playedLine = playedAnalysis.lines[0];

    if (!playedLine) {
      return {
        epBest: ep1,
        epPlayed: 0,
        epBestAlternative: ep1,
        epLost: ep1,
        scoreCpAfter: null,
        mateAfter: null,
        bestMoveLan,
        bestMoveSan,
        evalBefore,
        evalAfter: { cp: null, mate: null },
        isBrilliant: false,
      };
    }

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
 * 1) Fast depth-10 pass
 * 2) Confirmation depth-18 pass (using searchmoves on fenBefore for fair comparison)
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
