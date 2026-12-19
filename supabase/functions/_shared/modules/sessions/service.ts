import {
  createSessionRequestSchema,
  FIRST_COMPLETION_STARS,
  type CompleteSessionResponse,
  type CreateSessionResponse,
} from '@learnquest/contracts';
import type { ChildClaims } from '../../auth/child-token';
import type { PlayStore, SessionRecord } from '../../db/ports';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';
import { pinnedLevel } from '../content/pinned-level';

const MAX_RACE_RETRIES = 3;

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

/** Session payload with the server-recorded progress, for a new or a resumed session. */
async function describe(
  store: PlayStore,
  session: SessionRecord,
  resumed: boolean,
): Promise<CreateSessionResponse> {
  const { level } = pinnedLevel(session.versionId, session.publicPayload, session.privateScoring);
  const [solved, hints] = resumed
    ? await Promise.all([store.listSolvedTaskIds(session.id), store.listHintEvents(session.id)])
    : [[], []];
  const hintsUsed: Record<string, number> = {};
  for (const event of hints) hintsUsed[event.taskId] = (hintsUsed[event.taskId] ?? 0) + 1;
  // Keep the level's task order; ids that are not tasks of this version are ignored.
  const solvedSet = new Set(solved);
  return {
    sessionId: session.id,
    versionId: session.versionId,
    version: session.version,
    level,
    resumed,
    progress: {
      solvedTaskIds: level.tasks.filter((t) => solvedSet.has(t.id)).map((t) => t.id),
      hintsUsed,
    },
  };
}

/**
 * POST /sessions: resumes the child's unfinished session of this level (still pinned to its
 * version), or starts a new one pinned to the version that is published right now.
 */
export async function createSession(
  store: PlayStore,
  claims: ChildClaims,
  request: Request,
): Promise<CreateSessionResponse> {
  const body = await readJson(request, createSessionRequestSchema);
  if (body.childId !== claims.childId)
    throw new HttpError('forbidden', 'Token is for another child');
  const child = await store.findChild(claims.childId);
  if (!child || child.familyId !== claims.familyId) {
    throw new HttpError('forbidden', 'Child profile is no longer available');
  }
  const published = await store.findPublishedLevel(body.levelId);
  if (!published) throw new HttpError('not_found', 'Level is not published');
  // Premium levels need the family's active subscription (T12), checked by the server.
  if (published.accessTier !== 'free' && !(await store.hasPremium(child.familyId))) {
    throw new HttpError('entitlement_required', 'This level needs a subscription');
  }
  // Validate the current version before a session is pinned to it.
  pinnedLevel(published.versionId, published.publicPayload, published.privateScoring);

  for (let attempt = 0; attempt <= MAX_RACE_RETRIES; attempt += 1) {
    const activeId = await store.findActiveSession(child.childId, published.levelUuid);
    if (activeId) {
      const active = await store.findSession(activeId);
      if (active) return describe(store, active, true);
    }
    const created = await store.createSession({
      familyId: child.familyId,
      childId: child.childId,
      levelUuid: published.levelUuid,
      versionId: published.versionId,
    });
    // A concurrent request created the active session first: resume that one.
    if (created === 'active_exists') continue;
    const session = await store.findSession(created.sessionId);
    if (!session) throw new HttpError('internal', 'Session was not stored');
    return describe(store, session, false);
  }
  throw new HttpError('internal', 'Could not start the session');
}

/**
 * POST /sessions/{id}/complete: one database transaction completes the session and grants the
 * first-completion reward at most once per child and level; retries return the original result.
 */
export async function completeSession(
  store: PlayStore,
  claims: ChildClaims,
  sessionId: string,
): Promise<CompleteSessionResponse> {
  await ownedSession(store, claims, sessionId);
  const result = await store.completeSession(sessionId, FIRST_COMPLETION_STARS);
  switch (result.outcome) {
    case 'completed':
    case 'already_completed':
      return {
        firstCompletion: result.starsAwarded > 0,
        starsAwarded: result.starsAwarded,
        totalStars: result.totalStars,
        duplicate: result.outcome === 'already_completed',
      };
    case 'incomplete':
      throw new HttpError('level_incomplete', 'Every task needs a correct answer first');
    case 'closed':
      throw new HttpError('session_closed', 'Session is not active');
    case 'not_found':
      throw new HttpError('not_found', 'Session not found');
  }
}
