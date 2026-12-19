import { describe, expect, it } from 'vitest';
import { downloaded, FrameStats, formatBytes, MAX_BUCKET_MS } from './frame-stats';

describe('FrameStats', () => {
  it('is empty before any frame', () => {
    expect(new FrameStats().summary()).toEqual({
      frames: 0,
      meanMs: 0,
      p95Ms: 0,
      worstMs: 0,
      longFrames: 0,
      fps: 0,
    });
  });

  it('reports mean, p95, worst and long frames', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 95; i++) stats.add(16);
    for (let i = 0; i < 4; i++) stats.add(33);
    stats.add(120);
    const s = stats.summary();
    expect(s.frames).toBe(100);
    expect(s.meanMs).toBeCloseTo((95 * 16 + 4 * 33 + 120) / 100);
    expect(s.p95Ms).toBe(16);
    expect(s.worstMs).toBe(120);
    expect(s.longFrames).toBe(1);
    expect(s.fps).toBeCloseTo(1000 / s.meanMs);
  });

  it('ignores invalid intervals and clamps huge ones into the last bucket', () => {
    const stats = new FrameStats();
    stats.add(0);
    stats.add(-5);
    stats.add(Number.NaN);
    stats.add(5000);
    const s = stats.summary();
    expect(s.frames).toBe(1);
    expect(s.worstMs).toBe(5000);
    expect(s.p95Ms).toBe(MAX_BUCKET_MS);
  });
});

describe('downloaded', () => {
  it('sums transfer sizes and falls back to encoded size when transfer is hidden', () => {
    expect(downloaded([{ transferSize: 1000, encodedBodySize: 900 }])).toEqual({
      bytes: 1000,
      estimated: false,
    });
    expect(
      downloaded([
        { transferSize: 1000, encodedBodySize: 900 },
        { transferSize: 0, encodedBodySize: 500 },
        { transferSize: 0, encodedBodySize: 0 },
      ]),
    ).toEqual({ bytes: 1500, estimated: true });
  });
});

describe('formatBytes', () => {
  it('formats B, KB and MB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1.51 * 1024 * 1024)).toBe('1.51 MB');
  });
});
