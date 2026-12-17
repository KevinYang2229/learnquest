import { describe, expect, it } from 'vitest';
import { detectEffectsLevel, MAX_SPARKLES, SPARKLE_FADE_MS } from './effects';

describe('detectEffectsLevel', () => {
  it('keeps full effects when the device gives no hints', () => {
    expect(detectEffectsLevel({})).toBe('full');
  });

  it('keeps full effects on a capable device', () => {
    expect(detectEffectsLevel({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe('full');
  });

  it.each([
    [{ connection: { saveData: true } }],
    [{ deviceMemory: 2 }],
    [{ deviceMemory: 1, hardwareConcurrency: 8 }],
    [{ hardwareConcurrency: 2 }],
  ])('lowers effects for %o', (hints) => {
    expect(detectEffectsLevel(hints)).toBe('low');
  });
});

describe('sparkle budget', () => {
  it('caps a burst and fades slower than three flashes per second', () => {
    expect(MAX_SPARKLES).toBeLessThanOrEqual(6);
    expect(SPARKLE_FADE_MS).toBeGreaterThan(1000 / 3);
  });
});
