import type { Status } from './types.ts';

// Placeholders: choose these from training subjects once the real model exists.
export const LIMITS = { low: 0.35, high: 0.65, minWindows: 30 };

export function decide(probs: number[]): { status: Status; score: number; agreement: number } {
  if (probs.some((p) => !Number.isFinite(p) || p < 0 || p > 1)) throw new Error('Model returned an invalid score');
  const n = probs.length;
  const score = n ? probs.reduce((a, b) => a + b, 0) / n : 0;
  // share of windows on the same side of 0.5 as the average
  const agreement = n ? probs.filter((p) => (p >= 0.5) === (score >= 0.5)).length / n : 0;
  if (n < LIMITS.minWindows) return { status: 'RE-RECORD', score, agreement };
  const status = score >= LIMITS.high ? 'REFER' : score <= LIMITS.low ? 'LOW' : 'REVIEW';
  return { status, score, agreement };
}
