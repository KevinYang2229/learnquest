import { createSessionRequestSchema } from '@learnopia/contracts';
import type { ChildClaims } from '../../auth/child-token';
import type { PlayStore, SessionRecord } from '../../db/ports';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';
import { pinnedLevel } from '../content/pinned-level';

/** POST /sessions: pins the session to the level version that is published right now. */
export async function createSession(store: PlayStore, claims: ChildClaims, request: Request) {
  const body = await readJson(request, createSessionRequestSchema);
  if (body.childId !== claims.childId)
    throw new HttpError('forbidden', 'Token is for another child');
  const child = await store.findChild(claims.childId);
  if (!child || child.familyId !== claims.familyId) {
    throw new HttpError('forbidden', 'Child profile is no longer available');
  }
  const published = await store.findPublishedLevel(body.levelId);
  if (!published) throw new HttpError('not_found', 'Level is not published');
  // Entitlements arrive with billing (T12): until then premium levels stay locked.
  if (published.accessTier !== 'free') {
    throw new HttpError('entitlement_required', 'This level needs a subscription');
  }
  const { level } = pinnedLevel(
    published.versionId,
    published.publicPayload,
    published.privateScoring,
  );
  const sessionId = await store.createSession({
    familyId: child.familyId,
    childId: child.childId,
    levelUuid: published.levelUuid,
    versionId: published.versionId,
  });
  return { sessionId, versionId: published.versionId, version: published.version, level };
}

/** Loads a session owned by the token's child; other children get 403. */
export async function ownedSession(
  store: PlayStore,
  claims: ChildClaims,
  sessionId: string,
): Promise<SessionRecord> {
  const session = await store.findSession(sessionId);
  if (!session) throw new HttpError('not_found', 'Session not found');
  if (session.childId !== claims.childId || session.familyId !== claims.familyId) {
    throw new HttpError('forbidden', 'Session belongs to another child');
  }
  return session;
}
