export const MIN_TARGET_SCORE = 150;
export const MAX_TARGET_SCORE = 163;
export const DEFAULT_TARGET_SCORE = 156;
export const SHORTER_GRE_TOTAL_VERBAL_QUESTIONS = 27;
const TOTAL_FULL_GRE_LEXICON_BENCHMARK = 3500;

export function clampTargetScore(score: number): number {
  const rounded = Math.round(score);
  if (rounded < MIN_TARGET_SCORE) return MIN_TARGET_SCORE;
  if (rounded > MAX_TARGET_SCORE) return MAX_TARGET_SCORE;
  return rounded;
}

/**
 * Pareto high-yield word pool cutoff:
 * K(score) = round(400 + ((score - 150) / 13) * 900)
 * Maps 150 -> 400 words, 163 -> 1,300 words.
 */
export function getPoolSize(score: number): number {
  const clamped = clampTargetScore(score);
  return Math.round(400 + ((clamped - MIN_TARGET_SCORE) / 13) * 900);
}

export interface ShorterGreTriage {
  score: number;
  totalQuestions: number;
  questionsNeeded: number;
  skippableQuestions: number;
  poolSize: number;
  trimmedLowRoiCount: number;
  summaryLine: string;
}

// Empirical Shorter-GRE (27-question) Verbal triage anchors:
// V150 ~ 14/27, V156 ~ 17/27, V160 ~ 19-20/27, V163 ~ 21-22/27.
const SCORE_TO_QUESTIONS: Record<number, number> = {
  150: 14,
  151: 14,
  152: 15,
  153: 15,
  154: 16,
  155: 16,
  156: 17,
  157: 18,
  158: 18,
  159: 19,
  160: 20,
  161: 20,
  162: 21,
  163: 22,
};

export function getShorterGreTriage(score: number): ShorterGreTriage {
  const clamped = clampTargetScore(score);
  const questionsNeeded = SCORE_TO_QUESTIONS[clamped];
  const skippableQuestions = SHORTER_GRE_TOTAL_VERBAL_QUESTIONS - questionsNeeded;
  const poolSize = getPoolSize(clamped);
  const trimmedLowRoiCount = Math.max(2000, TOTAL_FULL_GRE_LEXICON_BENCHMARK - poolSize);

  return {
    score: clamped,
    totalQuestions: SHORTER_GRE_TOTAL_VERBAL_QUESTIONS,
    questionsNeeded,
    skippableQuestions,
    poolSize,
    trimmedLowRoiCount,
    summaryLine: `~${questionsNeeded} of 27 questions right — you can legally skip ${skippableQuestions} monster questions.`,
  };
}
