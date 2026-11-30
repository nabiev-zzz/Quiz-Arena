import { describe, expect, it } from '@jest/globals';
import { deriveAdaptiveLearning } from './adaptive-learning';

describe('deriveAdaptiveLearning', () => {
  it('starts with guided beginner support when no verified evidence exists', () => {
    expect(deriveAdaptiveLearning([])).toMatchObject({
      level: 'beginner',
      difficulty: 'guided',
      confidence: 'none',
      accuracy: null,
      evidenceCount: 0,
    });
  });

  it('ignores malformed or impossible attempt records', () => {
    expect(deriveAdaptiveLearning([
      { totalQuestions: 0, correctAnswers: 0 },
      { totalQuestions: 5, correctAnswers: 7 },
      { totalQuestions: 5.5, correctAnswers: 4 },
    ])).toMatchObject({ level: 'beginner', accuracy: null, evidenceCount: 0 });
  });

  it('keeps learners in guided mode when evidence shows difficulty', () => {
    expect(deriveAdaptiveLearning([
      { totalQuestions: 5, correctAnswers: 2 },
      { totalQuestions: 5, correctAnswers: 3 },
    ])).toMatchObject({
      level: 'beginner',
      difficulty: 'guided',
      confidence: 'medium',
      accuracy: 50,
      evidenceCount: 10,
    });
  });

  it('uses standard practice for demonstrated intermediate performance', () => {
    expect(deriveAdaptiveLearning([
      { totalQuestions: 5, correctAnswers: 3 },
      { totalQuestions: 5, correctAnswers: 6 - 1 },
    ])).toMatchObject({
      level: 'intermediate',
      difficulty: 'standard',
      accuracy: 80,
      evidenceCount: 10,
    });
  });

  it('requires repeated evidence before offering challenge difficulty', () => {
    expect(deriveAdaptiveLearning([
      { totalQuestions: 5, correctAnswers: 5 },
      { totalQuestions: 5, correctAnswers: 5 },
    ])).toMatchObject({
      level: 'advanced',
      difficulty: 'challenge',
      confidence: 'medium',
      accuracy: 100,
    });
  });
});
