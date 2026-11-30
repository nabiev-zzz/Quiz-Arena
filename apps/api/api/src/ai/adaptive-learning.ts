export type AdaptiveLearningLevel = 'beginner' | 'intermediate' | 'advanced';
export type AdaptiveDifficulty = 'guided' | 'standard' | 'challenge';
export type AdaptiveConfidence = 'none' | 'low' | 'medium' | 'high';

export interface AdaptiveLearningSnapshot {
  level: AdaptiveLearningLevel;
  difficulty: AdaptiveDifficulty;
  confidence: AdaptiveConfidence;
  accuracy: number | null;
  evidenceCount: number;
  attemptCount: number;
  guidance: string;
}

/**
 * Derive a conservative learning recommendation from validated quiz attempts.
 * No model-generated scores are accepted here; only bounded app-side counts.
 */
export function deriveAdaptiveLearning(
  attempts: Array<{ totalQuestions: number; correctAnswers: number }>,
): AdaptiveLearningSnapshot {
  const valid = attempts
    .filter((attempt) =>
      Number.isSafeInteger(attempt.totalQuestions) &&
      Number.isSafeInteger(attempt.correctAnswers) &&
      attempt.totalQuestions > 0 &&
      attempt.correctAnswers >= 0 &&
      attempt.correctAnswers <= attempt.totalQuestions,
    )
    .slice(0, 30);

  const evidenceCount = valid.reduce((sum, attempt) => sum + attempt.totalQuestions, 0);
  const correctCount = valid.reduce((sum, attempt) => sum + attempt.correctAnswers, 0);
  const attemptCount = valid.length;
  const accuracy = evidenceCount > 0 ? Math.round((correctCount / evidenceCount) * 100) : null;

  if (accuracy === null) {
    return {
      level: 'beginner',
      difficulty: 'guided',
      confidence: 'none',
      accuracy: null,
      evidenceCount: 0,
      attemptCount: 0,
      guidance: 'No verified test evidence yet. Start with foundational explanations and one simple practice question.',
    };
  }

  const level: AdaptiveLearningLevel =
    accuracy >= 80 && evidenceCount >= 10 && attemptCount >= 2
      ? 'advanced'
      : accuracy >= 55 && evidenceCount >= 5
        ? 'intermediate'
        : 'beginner';
  const confidence: AdaptiveConfidence =
    attemptCount >= 5 && evidenceCount >= 25
      ? 'high'
      : attemptCount >= 2 && evidenceCount >= 10
        ? 'medium'
        : 'low';

  return {
    level,
    difficulty: level === 'advanced' ? 'challenge' : level === 'intermediate' ? 'standard' : 'guided',
    confidence,
    accuracy,
    evidenceCount,
    attemptCount,
    guidance: level === 'advanced'
      ? 'Use deeper reasoning, transfer tasks and gradually harder practice; verify understanding rather than assuming mastery.'
      : level === 'intermediate'
        ? 'Use standard explanations, worked examples and mixed practice; add a small challenge after correct reasoning.'
        : 'Use short step-by-step explanations, prerequisite review, worked examples and progressive hints before revealing solutions.',
  };
}
