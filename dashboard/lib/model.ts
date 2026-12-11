import { createHash } from 'node:crypto';
import type { ModelOutput } from './types.ts';

/** A message from the model service that is safe to show to the user. */
export class ModelError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export const isDemo = () => !process.env.MODEL_API_URL;

/**
 * The only place to change when the real model is ready: set MODEL_API_URL to a service
 * that accepts multipart "file" and returns JSON shaped like ModelOutput.
 */
export async function runModel(file: File, scenario: string): Promise<ModelOutput> {
  if (!isDemo()) {
    const body = new FormData();
    body.set('file', file);
    const res = await fetch(process.env.MODEL_API_URL!, { method: 'POST', body, signal: AbortSignal.timeout(300_000) });
    if (!res.ok) {
      const { detail } = await res.json().catch(() => ({}));
      if ([400, 422, 503].includes(res.status) && typeof detail === 'string') throw new ModelError(detail, res.status);
      throw new Error(`Model service returned ${res.status}`);
    }
    return res.json();
  }
  return demoOutput(file.name, scenario);
}

// DEMO ONLY: made-up numbers. The file's contents are never read.
export function demoOutput(seed: string, scenario: string): ModelOutput {
  const hash = createHash('sha256').update(`${seed}:${scenario}`).digest();
  const pick = ['low', 'review', 'refer', 're-record'].includes(scenario) ? scenario : ['low', 'review', 'refer'][hash[0] % 3];
  const centre = { low: 0.2, review: 0.5, refer: 0.8, 're-record': 0.5 }[pick as 'low'];
  const kept = pick === 're-record' ? 12 : 250 + (hash[1] % 40);
  const windowProbs = Array.from({ length: kept }, (_, i) => {
    const wobble = Math.sin(i / 9 + hash[2]) * 0.08 + ((hash[i % 32] / 255) - 0.5) * 0.16;
    return Math.min(1, Math.max(0, centre + wobble));
  });
  return {
    windowProbs,
    totalWindows: 299,
    repairedChannels: hash[3] % 4 === 0 ? ['T3'] : [],
    features: pick === 'refer' || pick === 'review'
      ? [{ name: 'Theta/alpha ratio', channels: ['P3', 'P4', 'Pz'], direction: 'higher' },
         { name: 'Alpha power', channels: ['O1', 'O2'], direction: 'lower' }]
      : [],
  };
}
