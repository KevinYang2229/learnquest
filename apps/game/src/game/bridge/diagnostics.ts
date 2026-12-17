import type { GameChannel } from '@learnopia/game-core';
import type { HitArea } from '@/game/scenes/templates';

/** Read-only counters for E2E leak checks; compiled in only for `--mode e2e` builds. */
export interface GameDiagnostics {
  activeGames(): number;
  listenerCount(): number;
  disposedChannels(): number;
  /** Host→scene listeners still registered after scenes stopped, one entry per teardown. */
  sceneListenersAtTeardown(): number[];
  /** Interactive objects of the current task in logical (1280×720) coordinates. */
  hitAreas(): HitArea[];
}

export interface DiagnosticsSource {
  hitAreas: () => HitArea[];
}

declare global {
  interface Window {
    __LEARNOPIA_DIAG__?: GameDiagnostics;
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

export function registerDiagnostics(channel: GameChannel, from: DiagnosticsSource): () => void {
  if (import.meta.env.VITE_E2E_DIAGNOSTICS !== 'true') return () => undefined;
  channels.add(channel);
  source = from;
  window.__LEARNOPIA_DIAG__ ??= {
    activeGames: () => channels.size,
    listenerCount: () => [...channels].reduce((sum, c) => sum + c.listenerCount(), 0),
    disposedChannels: () => disposed,
    sceneListenersAtTeardown: () => [...teardowns],
    hitAreas: () => source?.hitAreas() ?? [],
  };
  return () => {
    // Count leaks on the channel itself, after the bridge has disposed it.
    if (channel.disposed && channel.listenerCount() === 0) disposed += 1;
    channels.delete(channel);
    if (source === from) source = null;
  };
}
