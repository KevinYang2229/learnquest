import type { ChildClaims } from '../../auth/child-token';
import type { PlayStore } from '../../db/ports';
import { HttpError } from '../../http/errors';

/** GET /levels: published levels for the child's grade (public summary only). */
export async function listLevels(store: PlayStore, claims: ChildClaims) {
  const child = await store.findChild(claims.childId);
  if (!child || child.familyId !== claims.familyId) {
    throw new HttpError('forbidden', 'Child profile is no longer available');
  }
  return { levels: await store.listPublishedLevels(child.grade) };
}
