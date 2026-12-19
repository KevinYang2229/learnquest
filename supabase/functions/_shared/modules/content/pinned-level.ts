import { loadLevelWithScoring, type Level, type ScoringRules } from '@learnquest/contracts';
import { HttpError } from '../../http/errors';

export interface PinnedLevel {
  level: Level;
  scoring: ScoringRules;
}

const cache = new Map<string, PinnedLevel>();

/**
 * Parses a stored version (public payload + private scoring) once per version id. Versions are
 * immutable after publishing (DB trigger), so caching by id is safe. A broken version is a
 * content error, never the child's fault.
 */
export function pinnedLevel(
  versionId: string,
  publicPayload: unknown,
  privateScoring: unknown,
): PinnedLevel {
  const cached = cache.get(versionId);
  if (cached) return cached;
  const loaded = loadLevelWithScoring(publicPayload, privateScoring);
  if (!loaded.ok) throw new HttpError('content_error', 'Level version failed validation');
  const pinned = { level: loaded.value.level, scoring: loaded.value.scoring };
  cache.set(versionId, pinned);
  return pinned;
}
