import type {
  BillingPlanId,
  ChildInput,
  FeedbackCode,
  PaymentProvider,
  SubscriptionStatus,
} from '@learnquest/contracts';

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
  /** The caller's family (RLS), or null before consent created one. */
  familyOf: (jwt: string) => Promise<string | null>;
  /**
   * When the caller last proved control of the account (sign-in time of this session, JWT
   * `amr`), or null if the token is invalid. Token refreshes do not move it (T12 重新驗證).
   */
  authenticatedAt: (jwt: string) => Promise<Date | null>;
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

export interface PublishedLevelSummary {
  levelUuid: string;
  levelId: string;
  grade: 2 | 3;
  accessTier: 'free' | 'premium';
  version: number;
}

/** Result of the complete_session transaction (T08). */
export type CompletionOutcome =
  | { outcome: 'completed' | 'already_completed'; starsAwarded: number; totalStars: number }
  | { outcome: 'incomplete' | 'closed' | 'not_found' };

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

/** An attempt of the child as the report needs it (T09). */
export interface ReportAttemptRow {
  versionId: string;
  taskId: string;
  correct: boolean;
  feedbackCode: FeedbackCode;
  hints: number;
  isFirst: boolean;
  contextKey: string;
  /** ISO 8601, recorded by the database. */
  createdAt: string;
}

export interface ChildReportData {
  /** The child's attempts up to `to`, newest first, capped at REPORT_ATTEMPT_LIMIT. */
  attempts: ReportAttemptRow[];
  /** Public payloads of every version those attempts were made on. */
  versions: { versionId: string; publicPayload: unknown }[];
  /** Counts within [from, to]. */
  sessionsStarted: number;
  levelsCompleted: number;
  hintsUsed: number;
}

/** Mastery needs only the last 5 evidence attempts per skill; the cap bounds the read. */
export const REPORT_ATTEMPT_LIMIT = 2000;

export interface PlayStore {
  findChild: (
    childId: string,
  ) => Promise<{ childId: string; familyId: string; grade: number } | null>;
  /** Published levels up to the child's grade, lower grades first, then by slug (ADR-040). */
  listPublishedLevels: (maxGrade: number) => Promise<PublishedLevelSummary[]>;
  /** Stars per level earned by the child (first-completion rewards). */
  rewardsByLevel: (childId: string) => Promise<{ levelUuid: string; stars: number }[]>;
  findPublishedLevel: (slug: string) => Promise<PublishedLevel | null>;
  createSession: (input: {
    familyId: string;
    childId: string;
    levelUuid: string;
    versionId: string;
  }) => Promise<{ sessionId: string } | 'active_exists'>;
  /** The unfinished session of this child and level, if any (at most one, by unique index). */
  findActiveSession: (childId: string, levelUuid: string) => Promise<string | null>;
  findSession: (sessionId: string) => Promise<SessionRecord | null>;
  findAttempt: (sessionId: string, clientEventId: string) => Promise<AttemptRecord | null>;
  hasAttempt: (sessionId: string, taskId: string) => Promise<boolean>;
  /** Tasks of the session that have at least one correct attempt. */
  listSolvedTaskIds: (sessionId: string) => Promise<string[]>;
  insertAttempt: (
    attempt: NewAttempt,
  ) => Promise<'inserted' | 'duplicate_event' | 'first_conflict'>;
  /** Hint events of a session, ordered by task and hint index. */
  listHintEvents: (sessionId: string) => Promise<HintRecord[]>;
  insertHintEvent: (
    sessionId: string,
    event: HintRecord,
  ) => Promise<'inserted' | 'duplicate_event' | 'index_conflict'>;
  /** Locks the session, checks every task is solved, completes it and grants the reward once. */
  completeSession: (sessionId: string, rewardStars: number) => Promise<CompletionOutcome>;
  /** Everything the parent report reads, scoped to one child (the API checked ownership). */
  childReportData: (
    childId: string,
    range: { from: string; to: string },
  ) => Promise<ChildReportData>;
  /** The family has an active subscription whose period has not ended (T12). */
  hasPremium: (familyId: string) => Promise<boolean>;
}

/** A level version as the content admin store returns it (T10). */
export interface AdminVersionRow {
  versionId: string;
  version: number;
  status: 'draft' | 'in_review' | 'published' | 'archived';
  authorId: string | null;
  reviewerId: string | null;
  submittedAt: string | null;
  publishedAt: string | null;
  reviewNote: string | null;
  publicPayload: unknown;
  privateScoring: unknown;
}

export interface AdminLevelRow {
  levelId: string;
  slug: string;
  grade: 2 | 3;
  accessTier: 'free' | 'premium';
  versions: AdminVersionRow[];
}

/** Outcomes of the admin_* database functions; every function re-checks the role itself. */
export type CreateLevelOutcome =
  { outcome: 'ok'; levelId: string } | { outcome: 'forbidden' | 'slug_taken' };
export type UpdateLevelOutcome =
  { outcome: 'ok' } | { outcome: 'forbidden' | 'not_found' | 'grade_locked' };
export type SaveDraftOutcome =
  | { outcome: 'ok'; versionId: string; version: number }
  | { outcome: 'forbidden' | 'not_found' | 'invalid_state' | 'not_author' };
export type TransitionOutcome =
  | { outcome: 'ok'; status: AdminVersionRow['status'] }
  | { outcome: 'forbidden' | 'not_found' | 'invalid_state' | 'not_author' };
export type PublishOutcome =
  | { outcome: 'ok' | 'already_published'; publishedAt: string }
  | { outcome: 'forbidden' | 'not_found' | 'invalid_state' | 'same_person' };

/** Content administration (service role); the API verifies the staff JWT and role first. */
export interface AdminStore {
  staffRoles: (userId: string) => Promise<('editor' | 'reviewer')[]>;
  listLevels: () => Promise<AdminLevelRow[]>;
  findLevel: (levelId: string) => Promise<AdminLevelRow | null>;
  createLevel: (
    actorId: string,
    input: { slug: string; grade: 2 | 3; accessTier: 'free' | 'premium' },
  ) => Promise<CreateLevelOutcome>;
  /** Grade (only before review/publish; drafts follow) and access tier (ADR-036). */
  updateLevel: (
    actorId: string,
    levelId: string,
    input: { grade: 2 | 3; accessTier: 'free' | 'premium' },
  ) => Promise<UpdateLevelOutcome>;
  saveDraft: (
    actorId: string,
    input: {
      levelId: string;
      versionId: string | null;
      publicPayload: unknown;
      privateScoring: unknown;
    },
  ) => Promise<SaveDraftOutcome>;
  transition: (
    actorId: string,
    versionId: string,
    action: 'submit' | 'reject' | 'archive',
    note: string | null,
  ) => Promise<TransitionOutcome>;
  publish: (
    actorId: string,
    input: { levelId: string; versionId: string; checks: Record<string, true> },
  ) => Promise<PublishOutcome>;
}

/** A checkout the parent opened; the provider's event completes or fails it (T12). */
export interface CheckoutRow {
  checkoutId: string;
  familyId: string;
  provider: PaymentProvider;
  planId: BillingPlanId;
  status: 'open' | 'completed' | 'failed' | 'expired';
  expiresAt: string;
}

export interface SubscriptionRow {
  provider: PaymentProvider;
  externalId: string;
  planId: BillingPlanId;
  status: SubscriptionStatus;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

/** A verified provider event, already translated from the provider's own format. */
export type BillingEvent = {
  provider: PaymentProvider;
  eventId: string;
  /** Provider time of the event; older events than the subscription's last one are stale. */
  occurredAt: string;
} & (
  | {
      type: 'checkout.completed';
      checkoutId: string;
      externalId: string;
      periodEnd: string;
    }
  | { type: 'checkout.failed'; checkoutId: string }
  | { type: 'subscription.renewed'; externalId: string; periodEnd: string }
  | {
      type: 'subscription.canceled' | 'subscription.expired' | 'subscription.refunded';
      externalId: string;
    }
);

/**
 * Result of the billing_apply_event transaction. `unknown_subscription` records nothing, so the
 * provider's retry is processed once the subscription exists (out-of-order delivery).
 */
export type ApplyEventOutcome =
  'applied' | 'duplicate' | 'stale' | 'ignored' | 'already_subscribed' | 'unknown_subscription';

/** Billing tables (service role); the API resolves the family from the parent JWT first. */
export interface BillingStore {
  createCheckout: (input: {
    familyId: string;
    createdBy: string;
    provider: PaymentProvider;
    planId: BillingPlanId;
    expiresAt: string;
  }) => Promise<{ checkoutId: string }>;
  findCheckout: (checkoutId: string) => Promise<CheckoutRow | null>;
  /** The family's active subscription, otherwise its most recent one, otherwise null. */
  latestSubscription: (familyId: string) => Promise<SubscriptionRow | null>;
  /** Dedupes by (provider, eventId) and applies the event in one transaction. */
  applyEvent: (event: BillingEvent) => Promise<ApplyEventOutcome>;
}

/** Result of one PIN entry (verify_family_pin); the database counts failures and locks. */
export type PinCheckOutcome =
  | { outcome: 'ok' }
  | { outcome: 'incorrect'; remainingAttempts: number }
  | { outcome: 'locked'; lockedUntil: string }
  | { outcome: 'not_set' };

/** Parent PIN (ADR-035), service role; the API resolves the family from the parent JWT first. */
export interface PinStore {
  status: (familyId: string, now: Date) => Promise<{ isSet: boolean; lockedUntil: string | null }>;
  /** Without `replace` an existing PIN is kept and 'exists' is returned. */
  set: (familyId: string, pin: string, replace: boolean) => Promise<'set' | 'exists'>;
  verify: (
    familyId: string,
    pin: string,
    now: Date,
    limits: { maxAttempts: number; lockSeconds: number },
  ) => Promise<PinCheckOutcome>;
}
