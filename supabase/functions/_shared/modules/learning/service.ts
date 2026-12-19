import {
  attemptRequestSchema,
  hintRequestSchema,
  type AttemptResponse,
} from '@learnquest/contracts';
import { countHints, grade, nextHint } from '@learnquest/learning';
import type { ChildClaims } from '../../auth/child-token';
import type { AttemptRecord, HintRecord, PlayStore, SessionRecord } from '../../db/ports';
import { HttpError } from '../../http/errors';
import { canonicalJson, readJson } from '../../http/json';
import { pinnedLevel } from '../content/pinned-level';
import { ownedSession } from '../sessions/service';

const MAX_RACE_RETRIES = 3;

function replay(existing: AttemptRecord, taskId: string, response: unknown): AttemptResponse {
  if (existing.taskId !== taskId || canonicalJson(existing.response) !== canonicalJson(response)) {
    throw new HttpError(
      'event_conflict',
      'clientEventId was already used with a different payload',
    );
  }
  return {
    attemptId: existing.id,
    correct: existing.correct,
    feedbackCode: existing.feedbackCode,
    duplicate: true,
  };
}

function taskOf(session: SessionRecord, taskId: string) {
  const pinned = pinnedLevel(session.versionId, session.publicPayload, session.privateScoring);
  const task = pinned.level.tasks.find((t) => t.id === taskId);
  if (!task) throw new HttpError('invalid_request', 'Unknown task for this session');
  return { task, rule: pinned.scoring.rules[taskId] };
}

const asHintEvents = (events: readonly HintRecord[]) =>
  events.map((e) => ({ taskId: e.taskId, clientEventId: e.eventId }));

/**
 * POST /sessions/{id}/attempts. Graded on the server with the session's pinned private rule;
 * a resent clientEventId returns the original result, a reused one with another payload is 409,
 * malformed answers are 400 and never stored. The answer key is never returned.
 */
export async function submitAttempt(
  store: PlayStore,
  claims: ChildClaims,
  sessionId: string,
  request: Request,
  newId: () => string,
): Promise<AttemptResponse> {
  const session = await ownedSession(store, claims, sessionId);
  const body = await readJson(request, attemptRequestSchema);

  const existing = await store.findAttempt(session.id, body.clientEventId);
  if (existing) return replay(existing, body.taskId, body.response);
  if (session.status !== 'active') throw new HttpError('session_closed', 'Session is not active');

  const { task, rule } = taskOf(session, body.taskId);
  if (!rule) throw new HttpError('content_error', 'Missing scoring rule');
  const result = grade(task, body.response, rule);
  if (!result.ok) {
    if (result.error === 'invalid_response') throw new HttpError('invalid_request', result.message);
    throw new HttpError('content_error', 'Scoring rule does not fit the task');
  }

  const hints = countHints(asHintEvents(await store.listHintEvents(session.id)), task.id);
  let isFirst = !(await store.hasAttempt(session.id, task.id));
  const attempt = {
    id: newId(),
    sessionId: session.id,
    clientEventId: body.clientEventId,
    taskId: task.id,
    response: body.response,
    correct: result.correct,
    feedbackCode: result.feedbackCode,
    hints,
    contextKey: task.type,
  };
  for (let tries = 0; tries <= MAX_RACE_RETRIES; tries += 1) {
    const outcome = await store.insertAttempt({ ...attempt, isFirst });
    if (outcome === 'inserted') {
      return {
        attemptId: attempt.id,
        correct: result.correct,
        feedbackCode: result.feedbackCode,
        duplicate: false,
      };
    }
    if (outcome === 'duplicate_event') {
      // A concurrent resend won the race: answer like a resend.
      const winner = await store.findAttempt(session.id, body.clientEventId);
      if (winner) return replay(winner, body.taskId, body.response);
    }
    // first_conflict: another attempt became the first one meanwhile.
    isFirst = false;
  }
  throw new HttpError('internal', 'Could not record the attempt');
}

/**
 * POST /sessions/{id}/hints. Hints are recorded by the server (never trust a client hintCount);
 * a resent clientEventId returns the same hint, hints are given in authored order.
 */
export async function requestHint(
  store: PlayStore,
  claims: ChildClaims,
  sessionId: string,
  request: Request,
) {
  const session = await ownedSession(store, claims, sessionId);
  const body = await readJson(request, hintRequestSchema);

  for (let tries = 0; tries <= MAX_RACE_RETRIES; tries += 1) {
    const events = await store.listHintEvents(session.id);
    const known = events.find((e) => e.eventId === body.clientEventId);
    if (known && known.taskId !== body.taskId) {
      throw new HttpError('event_conflict', 'clientEventId was already used for another task');
    }
    if (!known && session.status !== 'active') {
      throw new HttpError('session_closed', 'Session is not active');
    }
    const { task } = taskOf(session, body.taskId);
    const prior = asHintEvents(events.filter((e) => e.taskId === task.id));
    const hint = nextHint(task, prior, { taskId: task.id, clientEventId: body.clientEventId });
    if (!hint.ok) throw new HttpError('no_more_hints', 'No more hints for this task');
    if (hint.duplicate) {
      return { hint: hint.text, index: hint.index, remaining: hint.remaining, duplicate: true };
    }
    const outcome = await store.insertHintEvent(session.id, {
      taskId: task.id,
      eventId: body.clientEventId,
      hintIndex: hint.index,
    });
    if (outcome === 'inserted') {
      return { hint: hint.text, index: hint.index, remaining: hint.remaining, duplicate: false };
    }
    // duplicate_event / index_conflict: a concurrent request landed first; re-read and retry.
  }
  throw new HttpError('internal', 'Could not record the hint');
}
