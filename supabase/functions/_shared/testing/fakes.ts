import type { ChildInput } from '@learnquest/contracts';
import {
  REPORT_ATTEMPT_LIMIT,
  type AttemptRecord,
  type ChildReportData,
  type CompletionOutcome,
  type HintRecord,
  type NewAttempt,
  type ParentGateway,
  type PlayStore,
  type PublishedLevel,
  type PublishedLevelSummary,
  type SessionRecord,
} from '../db/ports';

interface Child {
  childId: string;
  familyId: string;
  grade: number;
}

interface Version {
  versionId: string;
  version: number;
  publicPayload: unknown;
  privateScoring: unknown;
}

/** In-memory store with the same uniqueness rules as the migration (tests only). */
export class FakeStore implements PlayStore {
  children = new Map<string, Child>();
  levels = new Map<
    string,
    { levelUuid: string; grade: number; accessTier: 'free' | 'premium'; current: Version | null }
  >();
  versions = new Map<string, Version>();
  sessions = new Map<
    string,
    Omit<SessionRecord, 'version' | 'publicPayload' | 'privateScoring'> & { levelUuid: string }
  >();
  rewards: {
    childId: string;
    sessionId: string;
    levelUuid: string;
    reason: 'first_completion';
    amount: number;
  }[] = [];
  attempts: NewAttempt[] = [];
  hints = new Map<string, HintRecord[]>();
  /** Database clock (tests move it to place rows in time). */
  clock = () => new Date();
  /** Family entitlement (T12); FakeBillingStore replaces it with its subscriptions. */
  premiumOf: (familyId: string) => boolean = () => false;
  /** created_at of attempts, hint events and session start/completion, by key. */
  readonly times = new Map<string, string>();
  private stamp(key: string): void {
    this.times.set(key, this.clock().toISOString());
  }

  addChild(child: Child) {
    this.children.set(child.childId, child);
  }

  publish(
    slug: string,
    version: Version,
    opts: { grade?: number; accessTier?: 'free' | 'premium' } = {},
  ) {
    this.versions.set(version.versionId, version);
    const existing = this.levels.get(slug);
    this.levels.set(slug, {
      levelUuid: existing?.levelUuid ?? crypto.randomUUID(),
      grade: opts.grade ?? existing?.grade ?? 3,
      accessTier: opts.accessTier ?? existing?.accessTier ?? 'free',
      current: version,
    });
  }

  findChild = (childId: string) => Promise.resolve(this.children.get(childId) ?? null);

  hasPremium = (familyId: string) => Promise.resolve(this.premiumOf(familyId));

  listPublishedLevels = (maxGrade: number) =>
    Promise.resolve(
      [...this.levels.entries()]
        .sort(([a, x], [b, y]) => x.grade - y.grade || a.localeCompare(b))
        .flatMap(([slug, l]): PublishedLevelSummary[] =>
          l.current && l.grade <= maxGrade && (l.grade === 2 || l.grade === 3)
            ? [
                {
                  levelUuid: l.levelUuid,
                  levelId: slug,
                  grade: l.grade,
                  accessTier: l.accessTier,
                  version: l.current.version,
                },
              ]
            : [],
        ),
    );

  rewardsByLevel = (childId: string) => {
    const byLevel = new Map<string, number>();
    for (const r of this.rewards.filter((x) => x.childId === childId)) {
      byLevel.set(r.levelUuid, (byLevel.get(r.levelUuid) ?? 0) + r.amount);
    }
    return Promise.resolve([...byLevel].map(([levelUuid, stars]) => ({ levelUuid, stars })));
  };

  findPublishedLevel = (slug: string): Promise<PublishedLevel | null> => {
    const level = this.levels.get(slug);
    if (!level?.current) return Promise.resolve(null);
    return Promise.resolve({
      levelUuid: level.levelUuid,
      slug,
      accessTier: level.accessTier,
      ...level.current,
    });
  };

  createSession = (input: {
    familyId: string;
    childId: string;
    levelUuid: string;
    versionId: string;
  }): Promise<{ sessionId: string } | 'active_exists'> => {
    // sessions_one_active_per_level
    if (this.activeId(input.childId, input.levelUuid)) return Promise.resolve('active_exists');
    const id = crypto.randomUUID();
    this.sessions.set(id, {
      id,
      childId: input.childId,
      familyId: input.familyId,
      levelUuid: input.levelUuid,
      status: 'active',
      versionId: input.versionId,
    });
    this.stamp(`started:${id}`);
    return Promise.resolve({ sessionId: id });
  };

  private activeId(childId: string, levelUuid: string): string | null {
    for (const s of this.sessions.values()) {
      if (s.childId === childId && s.levelUuid === levelUuid && s.status === 'active') return s.id;
    }
    return null;
  }

  findActiveSession = (childId: string, levelUuid: string) =>
    Promise.resolve(this.activeId(childId, levelUuid));

  findSession = (sessionId: string): Promise<SessionRecord | null> => {
    const session = this.sessions.get(sessionId);
    const version = session ? this.versions.get(session.versionId) : undefined;
    if (!session || !version) return Promise.resolve(null);
    const { id, childId, familyId, status } = session;
    return Promise.resolve({ id, childId, familyId, status, ...version });
  };

  findAttempt = (sessionId: string, clientEventId: string): Promise<AttemptRecord | null> => {
    const a = this.attempts.find(
      (x) => x.sessionId === sessionId && x.clientEventId === clientEventId,
    );
    return Promise.resolve(
      a
        ? {
            id: a.id,
            taskId: a.taskId,
            response: a.response,
            correct: a.correct,
            feedbackCode: a.feedbackCode,
          }
        : null,
    );
  };

  hasAttempt = (sessionId: string, taskId: string) =>
    Promise.resolve(this.attempts.some((a) => a.sessionId === sessionId && a.taskId === taskId));

  listSolvedTaskIds = (sessionId: string) =>
    Promise.resolve([
      ...new Set(
        this.attempts.filter((a) => a.sessionId === sessionId && a.correct).map((a) => a.taskId),
      ),
    ]);

  /** Same rules as public.complete_session (T08 migration). */
  completeSession = (sessionId: string, rewardStars: number): Promise<CompletionOutcome> => {
    const session = this.sessions.get(sessionId);
    if (!session) return Promise.resolve({ outcome: 'not_found' });
    if (session.status === 'abandoned') return Promise.resolve({ outcome: 'closed' });
    let outcome: 'completed' | 'already_completed' = 'already_completed';
    if (session.status === 'active') {
      const payload = this.versions.get(session.versionId)?.publicPayload as {
        tasks: { id: string }[];
      };
      const missing = payload.tasks.some(
        (t) =>
          !this.attempts.some((a) => a.sessionId === sessionId && a.taskId === t.id && a.correct),
      );
      if (missing) return Promise.resolve({ outcome: 'incomplete' });
      session.status = 'completed';
      this.stamp(`completed:${sessionId}`);
      const paid = this.rewards.some(
        (r) =>
          r.childId === session.childId &&
          r.levelUuid === session.levelUuid &&
          r.reason === 'first_completion',
      );
      if (!paid) {
        this.rewards.push({
          childId: session.childId,
          sessionId,
          levelUuid: session.levelUuid,
          reason: 'first_completion',
          amount: rewardStars,
        });
      }
      outcome = 'completed';
    }
    const sum = (rows: typeof this.rewards) => rows.reduce((total, r) => total + r.amount, 0);
    return Promise.resolve({
      outcome,
      starsAwarded: sum(this.rewards.filter((r) => r.sessionId === sessionId)),
      totalStars: sum(this.rewards.filter((r) => r.childId === session.childId)),
    });
  };

  insertAttempt = (attempt: NewAttempt) => {
    if (
      this.attempts.some(
        (a) => a.sessionId === attempt.sessionId && a.clientEventId === attempt.clientEventId,
      )
    ) {
      return Promise.resolve('duplicate_event' as const);
    }
    if (
      attempt.isFirst &&
      this.attempts.some(
        (a) => a.sessionId === attempt.sessionId && a.taskId === attempt.taskId && a.isFirst,
      )
    ) {
      return Promise.resolve('first_conflict' as const);
    }
    this.attempts.push(structuredClone(attempt));
    this.stamp(`attempt:${attempt.id}`);
    return Promise.resolve('inserted' as const);
  };

  listHintEvents = (sessionId: string) =>
    Promise.resolve(
      [...(this.hints.get(sessionId) ?? [])].sort((a, b) =>
        a.taskId === b.taskId ? a.hintIndex - b.hintIndex : a.taskId < b.taskId ? -1 : 1,
      ),
    );

  insertHintEvent = (sessionId: string, event: HintRecord) => {
    const list = this.hints.get(sessionId) ?? [];
    if (list.some((e) => e.eventId === event.eventId))
      return Promise.resolve('duplicate_event' as const);
    if (list.some((e) => e.taskId === event.taskId && e.hintIndex === event.hintIndex)) {
      return Promise.resolve('index_conflict' as const);
    }
    list.push(event);
    this.hints.set(sessionId, list);
    this.stamp(`hint:${sessionId}:${event.eventId}`);
    return Promise.resolve('inserted' as const);
  };

  /** Same filters as the adapter's childReportData. */
  childReportData = (
    childId: string,
    { from, to }: { from: string; to: string },
  ): Promise<ChildReportData> => {
    const at = (key: string) => this.times.get(key) ?? '';
    const within = (time: string) => time !== '' && time >= from && time <= to;
    const own = [...this.sessions.values()].filter((x) => x.childId === childId);
    const ownIds = new Set(own.map((x) => x.id));
    const attempts = this.attempts
      .filter((a) => ownIds.has(a.sessionId) && at(`attempt:${a.id}`) <= to)
      .map((a) => ({
        versionId: this.sessions.get(a.sessionId)?.versionId ?? '',
        taskId: a.taskId,
        correct: a.correct,
        feedbackCode: a.feedbackCode,
        hints: a.hints,
        isFirst: a.isFirst,
        contextKey: a.contextKey,
        createdAt: at(`attempt:${a.id}`),
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .slice(0, REPORT_ATTEMPT_LIMIT);
    return Promise.resolve({
      attempts,
      versions: [...new Set(attempts.map((a) => a.versionId))].map((versionId) => ({
        versionId,
        publicPayload: this.versions.get(versionId)?.publicPayload,
      })),
      sessionsStarted: own.filter((x) => within(at(`started:${x.id}`))).length,
      levelsCompleted: own.filter(
        (x) => x.status === 'completed' && within(at(`completed:${x.id}`)),
      ).length,
      hintsUsed: [...ownIds].reduce(
        (total, id) =>
          total +
          (this.hints.get(id) ?? []).filter((e) => within(at(`hint:${id}:${e.eventId}`))).length,
        0,
      ),
    });
  };
}

/** Parents identified by fake JWT strings; ownership mimics RLS. */
export class FakeParents implements ParentGateway {
  users = new Map<
    string,
    { userId: string; familyId: string | null; consented: boolean; signedInAt?: Date }
  >();
  constructor(private readonly store: FakeStore) {}

  userId = (jwt: string) => Promise.resolve(this.users.get(jwt)?.userId ?? null);

  findOwnChild = (jwt: string, childId: string) => {
    const user = this.users.get(jwt);
    const child = this.store.children.get(childId);
    return Promise.resolve(
      user && child && child.familyId === user.familyId
        ? { childId, familyId: child.familyId }
        : null,
    );
  };

  createChild = (jwt: string, input: ChildInput) => {
    const user = this.users.get(jwt);
    if (!user?.familyId) return Promise.resolve('no_family' as const);
    if (!user.consented) return Promise.resolve('consent_required' as const);
    const childId = crypto.randomUUID();
    this.store.addChild({ childId, familyId: user.familyId, grade: input.grade });
    return Promise.resolve({ childId });
  };

  familyOf = (jwt: string) => Promise.resolve(this.users.get(jwt)?.familyId ?? null);

  /** signedInAt defaults to "just now" (a fresh sign-in). */
  authenticatedAt = (jwt: string) => {
    const user = this.users.get(jwt);
    return Promise.resolve(user ? (user.signedInAt ?? new Date()) : null);
  };
}
