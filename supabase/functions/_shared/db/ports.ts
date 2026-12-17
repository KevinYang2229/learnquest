import type { ChildInput, FeedbackCode, LevelSummary } from '@learnopia/contracts';

/**
 * Data access used by the API. Parent operations run with the parent's JWT (RLS enforces
 * ownership); play operations run with the service role after the API checked the child token.
 */
export interface ParentGateway {
  userId: (jwt: string) => Promise<string | null>;
  /** Visible only if the child belongs to the caller's family (RLS). */
  findOwnChild: (
    jwt: string,
    childId: string,
  ) => Promise<{ childId: string; familyId: string } | null>;
  createChild: (
    jwt: string,
    input: ChildInput,
  ) => Promise<{ childId: string } | 'no_family' | 'consent_required'>;
}

export interface PublishedLevel {
  levelUuid: string;
  slug: string;
  accessTier: 'free' | 'premium';
  versionId: string;
  version: number;
  publicPayload: unknown;
  privateScoring: unknown;
}

export interface SessionRecord {
  id: string;
  childId: string;
  familyId: string;
  status: 'active' | 'completed' | 'abandoned';
  versionId: string;
  version: number;
  publicPayload: unknown;
  privateScoring: unknown;
}

export interface AttemptRecord {
  id: string;
  taskId: string;
  response: unknown;
  correct: boolean;
  feedbackCode: FeedbackCode;
}

export interface NewAttempt extends AttemptRecord {
  sessionId: string;
  clientEventId: string;
  hints: number;
  isFirst: boolean;
  contextKey: string;
}

export interface HintRecord {
  taskId: string;
  eventId: string;
  hintIndex: number;
}

export interface PlayStore {
  findChild: (
    childId: string,
  ) => Promise<{ childId: string; familyId: string; grade: number } | null>;
  listPublishedLevels: (grade: number) => Promise<LevelSummary[]>;
  findPublishedLevel: (slug: string) => Promise<PublishedLevel | null>;
  createSession: (input: {
    familyId: string;
    childId: string;
    levelUuid: string;
    versionId: string;
  }) => Promise<string>;
  findSession: (sessionId: string) => Promise<SessionRecord | null>;
  findAttempt: (sessionId: string, clientEventId: string) => Promise<AttemptRecord | null>;
  hasAttempt: (sessionId: string, taskId: string) => Promise<boolean>;
  insertAttempt: (
    attempt: NewAttempt,
  ) => Promise<'inserted' | 'duplicate_event' | 'first_conflict'>;
  /** Hint events of a session, ordered by task and hint index. */
  listHintEvents: (sessionId: string) => Promise<HintRecord[]>;
  insertHintEvent: (
    sessionId: string,
    event: HintRecord,
  ) => Promise<'inserted' | 'duplicate_event' | 'index_conflict'>;
}
