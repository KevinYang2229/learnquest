import type { LevelListResponse } from '@learnquest/contracts';
import type { ChildClaims } from '../../auth/child-token';
import type { PlayStore } from '../../db/ports';
import { HttpError } from '../../http/errors';

/**
 * GET /levels: the map up to the child's grade (lower grades stay open for review, ADR-040),
 * with this child's completion and stars (T08).
 */
export async function listLevels(
  store: PlayStore,
  claims: ChildClaims,
): Promise<LevelListResponse> {
  const child = await store.findChild(claims.childId);
  if (!child || child.familyId !== claims.familyId) {
    throw new HttpError('forbidden', 'Child profile is no longer available');
  }
  const [levels, rewards, premium] = await Promise.all([
    store.listPublishedLevels(child.grade),
    store.rewardsByLevel(child.childId),
    store.hasPremium(child.familyId),
  ]);
  const stars = new Map(rewards.map((r) => [r.levelUuid, r.stars]));
  return {
    levels: levels.map(({ levelUuid, ...summary }) => ({
      ...summary,
      // Completion is recorded by the first-completion reward (one per child and level).
      completed: stars.has(levelUuid),
      stars: stars.get(levelUuid) ?? 0,
      locked: summary.accessTier === 'premium' && !premium,
    })),
    // Stars of every level, including ones no longer published.
    totalStars: rewards.reduce((sum, r) => sum + r.stars, 0),
  };
}
