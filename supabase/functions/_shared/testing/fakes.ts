import type { ChildInput, LevelSummary } from '@learnopia/contracts';
import type {
  AttemptRecord,
  HintRecord,
  NewAttempt,
  ParentGateway,
  PlayStore,
  PublishedLevel,
  SessionRecord,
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
  sessions = new Map<string, Omit<SessionRecord, 'version' | 'publicPayload' | 'privateScoring'>>();
  attempts: NewAttempt[] = [];
  hints = new Map<string, HintRecord[]>();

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

  listPublishedLevels = (grade: number) =>
    Promise.resolve(
      [...this.levels.entries()].flatMap(([slug, l]): LevelSummary[] =>
        l.current && l.grade === grade && (l.grade === 2 || l.grade === 3)
          ? [
              {
                levelId: slug,
                grade: l.grade,
                accessTier: l.accessTier,
                version: l.current.version,
              },
            ]
          : [],
      ),
    );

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
  }) => {
    const id = crypto.randomUUID();
    this.sessions.set(id, {
      id,
      childId: input.childId,
      familyId: input.familyId,
      status: 'active',
      versionId: input.versionId,
    });
    return Promise.resolve(id);
  };

  findSession = (sessionId: string): Promise<SessionRecord | null> => {
    const session = this.sessions.get(sessionId);
    const version = session ? this.versions.get(session.versionId) : undefined;
    if (!session || !version) return Promise.resolve(null);
    return Promise.resolve({ ...session, ...version });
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
    return Promise.resolve('inserted' as const);
  };
}

/** Parents identified by fake JWT strings; ownership mimics RLS. */
export class FakeParents implements ParentGateway {
  users = new Map<string, { userId: string; familyId: string | null; consented: boolean }>();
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
}
