/**
 * Frame-interval statistics for the on-device measure mode (ADR-031).
 * Constant memory: a 1 ms histogram up to MAX_BUCKET_MS, so a long session never grows.
 */
export const MAX_BUCKET_MS = 1000;
/** Frames slower than this are counted as long (visible stutter). */
export const LONG_FRAME_MS = 50;

export interface FrameSummary {
  frames: number;
  meanMs: number;
  p95Ms: number;
  worstMs: number;
  longFrames: number;
  /** Frames per second implied by the mean interval. */
  fps: number;
}

export class FrameStats {
  private readonly buckets = new Uint32Array(MAX_BUCKET_MS + 1);
  private count = 0;
  private sum = 0;
  private worst = 0;
  private long = 0;

  add(intervalMs: number): void {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return;
    this.count += 1;
    this.sum += intervalMs;
    this.worst = Math.max(this.worst, intervalMs);
    if (intervalMs > LONG_FRAME_MS) this.long += 1;
    const bucket = Math.min(MAX_BUCKET_MS, Math.round(intervalMs));
    this.buckets[bucket] = (this.buckets[bucket] ?? 0) + 1;
  }

  summary(): FrameSummary {
    if (this.count === 0)
      return { frames: 0, meanMs: 0, p95Ms: 0, worstMs: 0, longFrames: 0, fps: 0 };
    const target = Math.ceil(this.count * 0.95);
    let seen = 0;
    let p95 = MAX_BUCKET_MS;
    for (let ms = 0; ms <= MAX_BUCKET_MS; ms++) {
      seen += this.buckets[ms] ?? 0;
      if (seen >= target) {
        p95 = ms;
        break;
      }
    }
    const meanMs = this.sum / this.count;
    return {
      frames: this.count,
      meanMs,
      p95Ms: p95,
      worstMs: this.worst,
      longFrames: this.long,
      fps: 1000 / meanMs,
    };
  }
}

/** Bytes as a short human-readable string (KB / MB, base 1024). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

interface TimingEntry {
  transferSize: number;
  encodedBodySize: number;
}

/**
 * Bytes downloaded so far. Uses transferSize; when the browser reports 0 for an entry
 * (cache hit or a browser that hides it), falls back to encodedBodySize and says so.
 */
export function downloaded(entries: readonly TimingEntry[]): { bytes: number; estimated: boolean } {
  let bytes = 0;
  let estimated = false;
  for (const entry of entries) {
    if (entry.transferSize > 0) bytes += entry.transferSize;
    else if (entry.encodedBodySize > 0) {
      bytes += entry.encodedBodySize;
      estimated = true;
    }
  }
  return { bytes, estimated };
}
