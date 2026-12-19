import {
  childReportQuerySchema,
  parseLevel,
  REPORT_DEFAULT_DAYS,
  REPORT_MAX_DAYS,
  type ChildReportResponse,
} from '@learnquest/contracts';
import { z } from 'zod';
import { summarizeSkills, type ReportAttempt } from '@learnquest/learning';
import type { ParentGateway, PlayStore } from '../../db/ports';
import { HttpError } from '../../http/errors';

const DAY_MS = 24 * 60 * 60 * 1000;

function reportRange(url: URL, now: Date): { from: string; to: string } {
  const parsed = childReportQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) throw new HttpError('invalid_request', 'from/to must be ISO 8601 times');
  const to = parsed.data.to ? new Date(parsed.data.to) : now;
  const from = parsed.data.from
    ? new Date(parsed.data.from)
    : new Date(to.getTime() - REPORT_DEFAULT_DAYS * DAY_MS);
  if (to.getTime() - from.getTime() > REPORT_MAX_DAYS * DAY_MS) {
    throw new HttpError('invalid_request', `A report covers at most ${REPORT_MAX_DAYS} days`);
  }
  return { from: from.toISOString(), to: to.toISOString() };
}

/**
 * GET /children/{id}/report (T09). The parent's JWT proves ownership through RLS (same answer
 * for "not yours" and "missing"); the data is then read with the service role for that child
 * only. Mastery follows LEARNING-ENGINE: hinted and repeated attempts never count as evidence.
 */
export async function childReport(
  parents: ParentGateway,
  store: PlayStore,
  jwt: string,
  childId: string,
  request: Request,
  now: Date,
): Promise<ChildReportResponse> {
  if (!(await parents.userId(jwt)))
    throw new HttpError('unauthenticated', 'Parent sign-in required');
  const range = reportRange(new URL(request.url), now);
  // A malformed id gets the same answer as someone else's child: no probing.
  const child = z.uuid().safeParse(childId).success
    ? await parents.findOwnChild(jwt, childId)
    : null;
  if (!child) throw new HttpError('forbidden', 'Child is not part of your family');

  const data = await store.childReportData(child.childId, range);
  const skillsByVersion = new Map<string, Map<string, string>>();
  for (const version of data.versions) {
    const level = parseLevel(version.publicPayload);
    if (!level.ok) throw new HttpError('content_error', 'Level version failed validation');
    skillsByVersion.set(
      version.versionId,
      new Map(level.value.tasks.map((task) => [task.id, task.skill])),
    );
  }
  const attempts = data.attempts.flatMap((a): ReportAttempt[] => {
    const skill = skillsByVersion.get(a.versionId)?.get(a.taskId);
    if (!skill) throw new HttpError('content_error', 'Attempt refers to an unknown task');
    return [
      {
        skill,
        isFirst: a.isFirst,
        hints: a.hints,
        correct: a.correct,
        feedbackCode: a.feedbackCode,
        context: a.contextKey,
        at: a.createdAt,
      },
    ];
  });
  const inRange = data.attempts.filter((a) => a.createdAt >= range.from);

  return {
    childId: child.childId,
    from: range.from,
    to: range.to,
    practice: {
      sessionsStarted: data.sessionsStarted,
      levelsCompleted: data.levelsCompleted,
      attempts: inRange.length,
      hintsUsed: data.hintsUsed,
    },
    skills: summarizeSkills(attempts, range),
  };
}
