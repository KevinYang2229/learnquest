import { expect, it } from 'vitest';
import { synthesize } from './village-audio';

it('keeps the original cues short, quiet and silent at both ends', () => {
  for (const cue of [
    'steps',
    'bridge',
    'mill',
    'ring',
    'rabbit',
    'owl',
    'squirrel',
    'hint',
    'retry',
    'correct',
    'enabled',
  ] as const) {
    const pcm = synthesize(cue);
    expect(pcm.length).toBeLessThanOrEqual(72000);
    expect(Math.abs(pcm[0] ?? 1)).toBe(0);
    expect(Math.abs(pcm.at(-1) ?? 1)).toBeLessThan(0.001);
    const peak = pcm.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.03);
    expect(peak).toBeLessThan(0.5);
  }
});
