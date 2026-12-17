/**
 * Decorative effects budget for the V01 village (ACCEPTANCE-CHECKLIST G3, ADR-030).
 * `low` keeps movement and gameplay cues but drops purely decorative effects
 * (sparkles, butterflies, water ripples) on devices that signal limited resources.
 */
export type EffectsLevel = 'full' | 'low';

/** Most sparkle particles alive at once; one burst never exceeds this. */
export const MAX_SPARKLES = 6;
/** A burst fades over this long, well above the 3-flashes-per-second photosensitivity limit. */
export const SPARKLE_FADE_MS = 620;

interface DeviceHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/**
 * `low` when the browser asks to save data, or reports at most 2 GB of memory or 2 CPU cores.
 * Missing hints (e.g. Safari has no deviceMemory) never lower the level on their own.
 */
export function detectEffectsLevel(hints: DeviceHints = navigator): EffectsLevel {
  if (hints.connection?.saveData === true) return 'low';
  if (hints.deviceMemory !== undefined && hints.deviceMemory <= 2) return 'low';
  if (hints.hardwareConcurrency !== undefined && hints.hardwareConcurrency <= 2) return 'low';
  return 'full';
}
