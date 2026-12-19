import type { GameChannel } from '@learnquest/game-core';
import type { EffectsLevel } from '@/game/config/effects';
import type { HitArea } from '@/game/scenes/templates';

/** What a village scene left running when it shut down (ACCEPTANCE-CHECKLIST G3). */
export interface VillageTeardown {
  tweens: number;
  sceneListeners: number;
}

export interface VillageDiagnostics {
  /** Village games currently mounted. */
  active: number;
  effects: EffectsLevel | null;
  /** Sparkles of the mounted village: alive now, most alive at once, bursts shown. */
  sparkles: SparkleStats;
  teardowns: VillageTeardown[];
}

/** Read-only counters for E2E leak checks; compiled in only for `--mode e2e` builds. */
export interface GameDiagnostics {
  activeGames(): number;
  listenerCount(): number;
  disposedChannels(): number;
  /** Host→scene listeners still registered after scenes stopped, one entry per teardown. */
  sceneListenersAtTeardown(): number[];
  /** Interactive objects of the current task in logical (1280×720) coordinates. */
  hitAreas(): HitArea[];
  village(): VillageDiagnostics;
}

export interface DiagnosticsSource {
  hitAreas: () => HitArea[];
}

declare global {
  interface Window {
    __LEARNQUEST_DIAG__?: GameDiagnostics;
  }
}

const channels = new Set<GameChannel>();
let disposed = 0;
const teardowns: number[] = [];

export function recordTeardown(sceneListeners: number): void {
  if (import.meta.env.VITE_E2E_DIAGNOSTICS !== 'true') return;
  teardowns.push(sceneListeners);
}

let source: DiagnosticsSource | null = null;

export interface SparkleStats {
  live: number;
  peak: number;
  bursts: number;
}

export interface VillageProbe {
  effects: EffectsLevel;
  sparkles: () => SparkleStats;
}
const villages = new Set<VillageProbe>();
const villageTeardowns: VillageTeardown[] = [];

function install(): void {
  window.__LEARNQUEST_DIAG__ ??= {
    activeGames: () => channels.size,
    listenerCount: () => [...channels].reduce((sum, c) => sum + c.listenerCount(), 0),
    disposedChannels: () => disposed,
    sceneListenersAtTeardown: () => [...teardowns],
    hitAreas: () => source?.hitAreas() ?? [],
    village: () => {
      const probes = [...villages];
      return {
        active: probes.length,
        effects: probes[0]?.effects ?? null,
        sparkles: probes[0]?.sparkles() ?? { live: 0, peak: 0, bursts: 0 },
        teardowns: [...villageTeardowns],
      };
    },
  };
}

/** Registers a mounted village game; the returned function marks it unmounted. */
export function registerVillage(probe: VillageProbe): () => void {
  if (import.meta.env.VITE_E2E_DIAGNOSTICS !== 'true') return () => undefined;
  install();
  villages.add(probe);
  return () => villages.delete(probe);
}

export function recordVillageTeardown(teardown: VillageTeardown): void {
  if (import.meta.env.VITE_E2E_DIAGNOSTICS !== 'true') return;
  villageTeardowns.push(teardown);
}

export function registerDiagnostics(channel: GameChannel, from: DiagnosticsSource): () => void {
  if (import.meta.env.VITE_E2E_DIAGNOSTICS !== 'true') return () => undefined;
  channels.add(channel);
  source = from;
  install();
  return () => {
    // Count leaks on the channel itself, after the bridge has disposed it.
    if (channel.disposed && channel.listenerCount() === 0) disposed += 1;
    channels.delete(channel);
    if (source === from) source = null;
  };
}
