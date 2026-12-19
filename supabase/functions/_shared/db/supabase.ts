import {
  billingPlanIdSchema,
  paymentProviderSchema,
  subscriptionStatusSchema,
  type ChildInput,
  type FeedbackCode,
} from '@learnquest/contracts';
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database, Json } from '../../../types/database';
import {
  REPORT_ATTEMPT_LIMIT,
  type ApplyEventOutcome,
  type BillingStore,
  type CheckoutRow,
  type SubscriptionRow,
  type AdminLevelRow,
  type AdminStore,
  type AdminVersionRow,
  type ParentGateway,
  type PinCheckOutcome,
  type PinStore,
  type PlayStore,
  type PublishedLevelSummary,
} from './ports';

type Db = SupabaseClient<Database>;
const stateless = { auth: { persistSession: false, autoRefreshToken: false } } as const;

class StoreError extends Error {
  constructor(operation: string, error: PostgrestError) {
    // Code only: never log rows, tokens or child answers.
    super(`${operation} failed (${error.code})`);
  }
}

interface QueryResult {
  data: unknown;
  error: PostgrestError | null;
}

/** For maybeSingle(): null means "no row". */
function maybe<R extends QueryResult>(operation: string, result: R): NonNullable<R['data']> | null {
  if (result.error) throw new StoreError(operation, result.error);
  return result.data ?? null;
}

/** For lists and single(): data must be present. */
function must<R extends QueryResult>(operation: string, result: R): NonNullable<R['data']> {
  const data = maybe(operation, result);
  if (data === null) throw new Error(`${operation} returned no data`);
  return data;
}

/** The `amr` claim of a Supabase access token: how and when this session signed in. */
const amrClaimsSchema = z.object({
  amr: z.array(z.object({ method: z.string(), timestamp: z.number() })).min(1),
});

/** Payload of a JWT that auth.getUser() already verified; null if it has no sign-in time. */
function signInTime(jwt: string): Date | null {
  const payload = jwt.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const claims = amrClaimsSchema.safeParse(JSON.parse(json));
    if (!claims.success) return null;
    return new Date(Math.max(...claims.data.amr.map((entry) => entry.timestamp)) * 1000);
  } catch {
    return null;
  }
}

/** Parent requests run as the parent (publishable key + parent JWT) so RLS decides access. */
export function createParentGateway(url: string, publishableKey: string): ParentGateway {
  const asParent = (jwt: string): Db =>
    createClient<Database>(url, publishableKey, {
      ...stateless,
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

  return {
    async userId(jwt) {
      const { data, error } = await asParent(jwt).auth.getUser(jwt);
      return error ? null : data.user.id;
    },
    async findOwnChild(jwt, childId) {
      const row = maybe(
        'findOwnChild',
        await asParent(jwt)
          .from('children')
          .select('id, family_id')
          .eq('id', childId)
          .maybeSingle(),
      );
      return row ? { childId: row.id, familyId: row.family_id } : null;
    },
    async createChild(jwt, input: ChildInput) {
      const db = asParent(jwt);
      const family = maybe('findFamily', await db.from('families').select('id').maybeSingle());
      if (!family) return 'no_family';
      const { data, error } = await db
        .from('children')
        .insert({ family_id: family.id, nickname: input.nickname, grade: input.grade })
        .select('id')
        .single();
      if (error?.code === '42501') return 'consent_required';
      if (error) throw new StoreError('createChild', error);
      return { childId: data.id };
    },
    async familyOf(jwt) {
      const row = maybe(
        'familyOf',
        await asParent(jwt).from('families').select('id').maybeSingle(),
      );
      return row?.id ?? null;
    },
    async authenticatedAt(jwt) {
      // Verify with the auth server first; only then read the token's own claims.
      const { error } = await asParent(jwt).auth.getUser(jwt);
      if (error) return null;
      // No sign-in time in a verified token: treat it as old so the parent signs in again.
      return signInTime(jwt) ?? new Date(0);
    },
  };
}

const FEEDBACK = new Set(['quantity', 'relation', 'operation', 'unknown']);

function feedbackOf(correct: boolean, errorCode: string | null): FeedbackCode {
  if (correct) return 'correct';
  return errorCode && FEEDBACK.has(errorCode) ? (errorCode as FeedbackCode) : 'unknown';
}

/** Service-role store: only reachable after the API verified the child token and ownership. */
export function createPlayStore(url: string, serviceRoleKey: string): PlayStore {
  const db = createClient<Database>(url, serviceRoleKey, stateless);

  async function publishedVersion(versionId: string | null) {
    if (!versionId) return null;
    return maybe(
      'publishedVersion',
      await db
        .from('level_versions')
        .select('id, version, public_payload, private_scoring')
        .eq('id', versionId)
        .eq('status', 'published')
        .maybeSingle(),
    );
  }

  return {
    async findChild(childId) {
      const row = maybe(
        'findChild',
        await db.from('children').select('id, family_id, grade').eq('id', childId).maybeSingle(),
      );
      return row ? { childId: row.id, familyId: row.family_id, grade: row.grade } : null;
    },

    async listPublishedLevels(maxGrade) {
      const levels = must(
        'listLevels',
        await db
          .from('levels')
          .select('id, slug, grade, access_tier, current_version_id')
          .lte('grade', maxGrade)
          .not('current_version_id', 'is', null)
          .order('grade')
          .order('slug'),
      );
      const ids = levels.flatMap((l) => (l.current_version_id ? [l.current_version_id] : []));
      if (ids.length === 0) return [];
      const versions = must(
        'listVersions',
        await db
          .from('level_versions')
          .select('id, version')
          .in('id', ids)
          .eq('status', 'published'),
      );
      const byId = new Map(versions.map((v) => [v.id, v.version]));
      return levels.flatMap((l): PublishedLevelSummary[] => {
        const version = l.current_version_id ? byId.get(l.current_version_id) : undefined;
        if (version === undefined || (l.grade !== 2 && l.grade !== 3)) return [];
        if (l.access_tier !== 'free' && l.access_tier !== 'premium') return [];
        return [
          { levelUuid: l.id, levelId: l.slug, grade: l.grade, accessTier: l.access_tier, version },
        ];
      });
    },

    async rewardsByLevel(childId) {
      const rows = must(
        'rewardsByLevel',
        await db.from('reward_ledger').select('level_id, amount').eq('child_id', childId),
      );
      const byLevel = new Map<string, number>();
      for (const row of rows) {
        byLevel.set(row.level_id, (byLevel.get(row.level_id) ?? 0) + row.amount);
      }
      return [...byLevel].map(([levelUuid, stars]) => ({ levelUuid, stars }));
    },

    async findPublishedLevel(slug) {
      const level = maybe(
        'findLevel',
        await db
          .from('levels')
          .select('id, slug, access_tier, current_version_id')
          .eq('slug', slug)
          .maybeSingle(),
      );
      if (!level) return null;
      const version = await publishedVersion(level.current_version_id);
      if (!version) return null;
      return {
        levelUuid: level.id,
        slug: level.slug,
        accessTier: level.access_tier === 'free' ? 'free' : 'premium',
        versionId: version.id,
        version: version.version,
        publicPayload: version.public_payload,
        privateScoring: version.private_scoring,
      };
    },

    async createSession({ familyId, childId, levelUuid, versionId }) {
      const { data, error } = await db
        .from('sessions')
        .insert({
          family_id: familyId,
          child_id: childId,
          level_id: levelUuid,
          version_id: versionId,
        })
        .select('id')
        .single();
      if (error?.code === '23505' && error.message.includes('sessions_one_active_per_level')) {
        return 'active_exists';
      }
      if (error) throw new StoreError('createSession', error);
      return { sessionId: data.id };
    },

    async findActiveSession(childId, levelUuid) {
      const row = maybe(
        'findActiveSession',
        await db
          .from('sessions')
          .select('id')
          .eq('child_id', childId)
          .eq('level_id', levelUuid)
          .eq('status', 'active')
          .maybeSingle(),
      );
      return row?.id ?? null;
    },

    async findSession(sessionId) {
      const session = maybe(
        'findSession',
        await db
          .from('sessions')
          .select('id, child_id, family_id, status, version_id')
          .eq('id', sessionId)
          .maybeSingle(),
      );
      if (!session) return null;
      // Pinned version: read by id regardless of later publishing or archiving.
      const version = must(
        'sessionVersion',
        await db
          .from('level_versions')
          .select('version, public_payload, private_scoring')
          .eq('id', session.version_id)
          .single(),
      );
      const status =
        session.status === 'completed' || session.status === 'abandoned'
          ? session.status
          : 'active';
      return {
        id: session.id,
        childId: session.child_id,
        familyId: session.family_id,
        status,
        versionId: session.version_id,
        version: version.version,
        publicPayload: version.public_payload,
        privateScoring: version.private_scoring,
      };
    },

    async findAttempt(sessionId, clientEventId) {
      const row = maybe(
        'findAttempt',
        await db
          .from('attempts')
          .select('id, task_id, response, correct, error_code')
          .eq('session_id', sessionId)
          .eq('client_event_id', clientEventId)
          .maybeSingle(),
      );
      return row
        ? {
            id: row.id,
            taskId: row.task_id,
            response: row.response,
            correct: row.correct,
            feedbackCode: feedbackOf(row.correct, row.error_code),
          }
        : null;
    },

    async hasAttempt(sessionId, taskId) {
      const rows = must(
        'hasAttempt',
        await db
          .from('attempts')
          .select('id')
          .eq('session_id', sessionId)
          .eq('task_id', taskId)
          .limit(1),
      );
      return rows.length > 0;
    },

    async listSolvedTaskIds(sessionId) {
      const rows = must(
        'listSolved',
        await db.from('attempts').select('task_id').eq('session_id', sessionId).eq('correct', true),
      );
      return [...new Set(rows.map((r) => r.task_id))];
    },

    async insertAttempt(attempt) {
      const { error } = await db.from('attempts').insert({
        id: attempt.id,
        session_id: attempt.sessionId,
        task_id: attempt.taskId,
        client_event_id: attempt.clientEventId,
        response:
          attempt.response as Database['public']['Tables']['attempts']['Insert']['response'],
        correct: attempt.correct,
        error_code: attempt.correct ? null : attempt.feedbackCode,
        hints: attempt.hints,
        is_first: attempt.isFirst,
        context_key: attempt.contextKey,
      });
      if (!error) return 'inserted';
      if (error.code === '23505' && error.message.includes('attempts_first_per_task')) {
        return 'first_conflict';
      }
      if (error.code === '23505') return 'duplicate_event';
      throw new StoreError('insertAttempt', error);
    },

    async listHintEvents(sessionId) {
      const rows = must(
        'listHints',
        await db
          .from('hint_events')
          .select('task_id, event_id, hint_index')
          .eq('session_id', sessionId)
          .order('task_id')
          .order('hint_index'),
      );
      return rows.map((r) => ({ taskId: r.task_id, eventId: r.event_id, hintIndex: r.hint_index }));
    },

    async insertHintEvent(sessionId, event) {
      const { error } = await db.from('hint_events').insert({
        session_id: sessionId,
        task_id: event.taskId,
        event_id: event.eventId,
        hint_index: event.hintIndex,
      });
      if (!error) return 'inserted';
      if (error.code === '23505' && error.message.includes('hint_events_pkey'))
        return 'duplicate_event';
      if (error.code === '23505') return 'index_conflict';
      throw new StoreError('insertHint', error);
    },

    async completeSession(sessionId, rewardStars) {
      const rows = must(
        'completeSession',
        await db.rpc('complete_session', { p_session_id: sessionId, p_reward: rewardStars }),
      );
      const row = rows[0];
      if (!row) throw new Error('completeSession returned no row');
      switch (row.outcome) {
        case 'completed':
        case 'already_completed':
          return {
            outcome: row.outcome,
            starsAwarded: row.stars_awarded,
            totalStars: row.total_stars,
          };
        case 'incomplete':
        case 'closed':
        case 'not_found':
          return { outcome: row.outcome };
        default:
          throw new Error('completeSession returned an unknown outcome');
      }
    },

    async hasPremium(familyId) {
      const rows = must(
        'hasPremium',
        await db
          .from('subscriptions')
          .select('id')
          .eq('family_id', familyId)
          .eq('status', 'active')
          .gt('current_period_end', new Date().toISOString())
          .limit(1),
      );
      return rows.length > 0;
    },
    async childReportData(childId, { from, to }) {
      const attempts = must(
        'reportAttempts',
        await db
          .from('attempts')
          .select(
            'task_id, correct, error_code, hints, is_first, context_key, created_at, sessions!inner(child_id, version_id)',
          )
          .eq('sessions.child_id', childId)
          .lte('created_at', to)
          .order('created_at', { ascending: false })
          .limit(REPORT_ATTEMPT_LIMIT),
      );
      const versionIds = [...new Set(attempts.map((a) => a.sessions.version_id))];
      const versions =
        versionIds.length === 0
          ? []
          : must(
              'reportVersions',
              await db.from('level_versions').select('id, public_payload').in('id', versionIds),
            );
      const count = (
        operation: string,
        result: { count: number | null; error: PostgrestError | null },
      ) => {
        if (result.error) throw new StoreError(operation, result.error);
        return result.count ?? 0;
      };
      const [sessionsStarted, levelsCompleted, hintsUsed] = await Promise.all([
        db
          .from('sessions')
          .select('id', { count: 'exact', head: true })
          .eq('child_id', childId)
          .gte('started_at', from)
          .lte('started_at', to)
          .then((r) => count('reportSessions', r)),
        db
          .from('sessions')
          .select('id', { count: 'exact', head: true })
          .eq('child_id', childId)
          .eq('status', 'completed')
          .gte('completed_at', from)
          .lte('completed_at', to)
          .then((r) => count('reportCompleted', r)),
        db
          .from('hint_events')
          .select('event_id, sessions!inner(child_id)', { count: 'exact', head: true })
          .eq('sessions.child_id', childId)
          .gte('created_at', from)
          .lte('created_at', to)
          .then((r) => count('reportHints', r)),
      ]);
      return {
        attempts: attempts.map((a) => ({
          versionId: a.sessions.version_id,
          taskId: a.task_id,
          correct: a.correct,
          feedbackCode: feedbackOf(a.correct, a.error_code),
          hints: a.hints,
          isFirst: a.is_first,
          contextKey: a.context_key,
          createdAt: new Date(a.created_at).toISOString(),
        })),
        versions: versions.map((v) => ({ versionId: v.id, publicPayload: v.public_payload })),
        sessionsStarted,
        levelsCompleted,
        hintsUsed,
      };
    },
  };
}

const VERSION_STATUSES = new Set<string>(['draft', 'in_review', 'published', 'archived']);

function versionStatus(status: string): AdminVersionRow['status'] {
  if (!VERSION_STATUSES.has(status)) throw new Error('unknown version status');
  return status as AdminVersionRow['status'];
}

const iso = (value: string | null) => (value === null ? null : new Date(value).toISOString());

/** Content administration with the service role; each write is one admin_* transaction. */
export function createAdminStore(url: string, serviceRoleKey: string): AdminStore {
  const db: Db = createClient<Database>(url, serviceRoleKey, stateless);
  const levelColumns =
    'id, slug, grade, access_tier, level_versions!level_versions_level_id_fkey(id, version, status, author_id, reviewer_id, submitted_at, published_at, review_note, public_payload, private_scoring)';

  type LevelQueryRow = {
    id: string;
    slug: string;
    grade: number;
    access_tier: string;
    level_versions: {
      id: string;
      version: number;
      status: string;
      author_id: string | null;
      reviewer_id: string | null;
      submitted_at: string | null;
      published_at: string | null;
      review_note: string | null;
      public_payload: unknown;
      private_scoring: unknown;
    }[];
  };

  function toLevel(row: LevelQueryRow): AdminLevelRow {
    if (row.grade !== 2 && row.grade !== 3) throw new Error('unknown grade');
    return {
      levelId: row.id,
      slug: row.slug,
      grade: row.grade,
      accessTier: row.access_tier === 'premium' ? 'premium' : 'free',
      versions: row.level_versions
        .map((v) => ({
          versionId: v.id,
          version: v.version,
          status: versionStatus(v.status),
          authorId: v.author_id,
          reviewerId: v.reviewer_id,
          submittedAt: iso(v.submitted_at),
          publishedAt: iso(v.published_at),
          reviewNote: v.review_note,
          publicPayload: v.public_payload,
          privateScoring: v.private_scoring,
        }))
        .sort((a, b) => b.version - a.version),
    };
  }

  function first<T>(operation: string, rows: T[]): T {
    const row = rows[0];
    if (!row) throw new Error(`${operation} returned no row`);
    return row;
  }

  return {
    async staffRoles(userId) {
      const rows = must(
        'staffRoles',
        await db.from('staff_roles').select('role').eq('user_id', userId),
      );
      return rows.flatMap((r) => (r.role === 'editor' || r.role === 'reviewer' ? [r.role] : []));
    },

    async listLevels() {
      const rows = must('adminLevels', await db.from('levels').select(levelColumns).order('slug'));
      return rows.map(toLevel);
    },

    async findLevel(levelId) {
      const row = maybe(
        'adminLevel',
        await db.from('levels').select(levelColumns).eq('id', levelId).maybeSingle(),
      );
      return row ? toLevel(row) : null;
    },

    async createLevel(actorId, { slug, grade, accessTier }) {
      const row = first(
        'createLevel',
        must(
          'createLevel',
          await db.rpc('admin_create_level', {
            p_actor: actorId,
            p_slug: slug,
            p_grade: grade,
            p_access_tier: accessTier,
          }),
        ),
      );
      if (row.outcome === 'ok') return { outcome: 'ok', levelId: row.level_id };
      if (row.outcome === 'forbidden' || row.outcome === 'slug_taken')
        return { outcome: row.outcome };
      throw new Error('createLevel returned an unknown outcome');
    },

    async updateLevel(actorId, levelId, { grade, accessTier }) {
      const row = first(
        'updateLevel',
        must(
          'updateLevel',
          await db.rpc('admin_update_level', {
            p_actor: actorId,
            p_level_id: levelId,
            p_grade: grade,
            p_access_tier: accessTier,
          }),
        ),
      );
      switch (row.outcome) {
        case 'ok':
        case 'forbidden':
        case 'not_found':
        case 'grade_locked':
          return { outcome: row.outcome };
        default:
          throw new Error('updateLevel returned an unknown outcome');
      }
    },

    async saveDraft(actorId, { levelId, versionId, publicPayload, privateScoring }) {
      const row = first(
        'saveDraft',
        must(
          'saveDraft',
          await db.rpc('admin_save_draft', {
            p_actor: actorId,
            p_level_id: levelId,
            ...(versionId ? { p_version_id: versionId } : {}),
            p_public: publicPayload as Json,
            p_scoring: privateScoring as Json,
          }),
        ),
      );
      switch (row.outcome) {
        case 'ok':
          return { outcome: 'ok', versionId: row.version_id, version: row.version };
        case 'forbidden':
        case 'not_found':
        case 'invalid_state':
        case 'not_author':
          return { outcome: row.outcome };
        default:
          throw new Error('saveDraft returned an unknown outcome');
      }
    },

    async transition(actorId, versionId, action, note) {
      const row = first(
        'transition',
        must(
          'transition',
          await db.rpc('admin_transition_version', {
            p_actor: actorId,
            p_version_id: versionId,
            p_action: action,
            ...(note ? { p_note: note } : {}),
          }),
        ),
      );
      switch (row.outcome) {
        case 'ok':
          return { outcome: 'ok', status: versionStatus(row.status) };
        case 'forbidden':
        case 'not_found':
        case 'invalid_state':
        case 'not_author':
          return { outcome: row.outcome };
        default:
          throw new Error('transition returned an unknown outcome');
      }
    },

    async publish(actorId, { levelId, versionId, checks }) {
      const row = first(
        'publish',
        must(
          'publish',
          await db.rpc('admin_publish_version', {
            p_actor: actorId,
            p_level_id: levelId,
            p_version_id: versionId,
            p_checks: checks,
          }),
        ),
      );
      switch (row.outcome) {
        case 'ok':
        case 'already_published':
          return { outcome: row.outcome, publishedAt: new Date(row.published_at).toISOString() };
        case 'forbidden':
        case 'not_found':
        case 'invalid_state':
        case 'same_person':
          return { outcome: row.outcome };
        default:
          throw new Error('publish returned an unknown outcome');
      }
    },
  };
}

/** Billing tables (T12), service role; the API resolved the family from the parent JWT. */
export function createBillingStore(url: string, serviceRoleKey: string): BillingStore {
  const db = createClient<Database>(url, serviceRoleKey, stateless);
  const outcomes: readonly ApplyEventOutcome[] = [
    'applied',
    'duplicate',
    'stale',
    'ignored',
    'already_subscribed',
    'unknown_subscription',
  ];
  const isOutcome = (value: string | undefined): value is ApplyEventOutcome =>
    outcomes.some((outcome) => outcome === value);
  const checkoutStatus = z.enum(['open', 'completed', 'failed', 'expired']);
  const iso = (value: string) => new Date(value).toISOString();

  return {
    async createCheckout(input) {
      const row = must(
        'createCheckout',
        await db
          .from('billing_checkouts')
          .insert({
            family_id: input.familyId,
            created_by: input.createdBy,
            provider: input.provider,
            plan_id: input.planId,
            expires_at: input.expiresAt,
          })
          .select('id')
          .single(),
      );
      return { checkoutId: row.id };
    },
    async findCheckout(checkoutId): Promise<CheckoutRow | null> {
      const row = maybe(
        'findCheckout',
        await db
          .from('billing_checkouts')
          .select('id, family_id, provider, plan_id, status, expires_at')
          .eq('id', checkoutId)
          .maybeSingle(),
      );
      if (!row) return null;
      return {
        checkoutId: row.id,
        familyId: row.family_id,
        provider: paymentProviderSchema.parse(row.provider),
        planId: billingPlanIdSchema.parse(row.plan_id),
        status: checkoutStatus.parse(row.status),
        expiresAt: iso(row.expires_at),
      };
    },
    async latestSubscription(familyId): Promise<SubscriptionRow | null> {
      const rows = must(
        'latestSubscription',
        await db
          .from('subscriptions')
          .select(
            'provider, external_id, plan_id, status, current_period_end, cancel_at_period_end',
          )
          .eq('family_id', familyId)
          .order('created_at', { ascending: false })
          .limit(20),
      );
      const row = rows.find((r) => r.status === 'active') ?? rows[0];
      if (!row) return null;
      return {
        provider: paymentProviderSchema.parse(row.provider),
        externalId: row.external_id,
        planId: billingPlanIdSchema.parse(row.plan_id),
        status: subscriptionStatusSchema.parse(row.status),
        currentPeriodEnd: iso(row.current_period_end),
        cancelAtPeriodEnd: row.cancel_at_period_end,
      };
    },
    async applyEvent(event) {
      const rows = must(
        'applyEvent',
        await db.rpc('billing_apply_event', {
          p_provider: event.provider,
          p_event_id: event.eventId,
          p_type: event.type,
          p_occurred_at: event.occurredAt,
          ...('checkoutId' in event ? { p_checkout_id: event.checkoutId } : {}),
          ...('externalId' in event ? { p_external_id: event.externalId } : {}),
          ...('periodEnd' in event ? { p_period_end: event.periodEnd } : {}),
        }),
      );
      const outcome = rows[0]?.outcome;
      if (!isOutcome(outcome)) throw new Error('applyEvent returned an unknown outcome');
      return outcome;
    },
  };
}

/** Parent PIN (ADR-035): only the database functions touch family_pins (bcrypt, counting). */
export function createPinStore(url: string, serviceRoleKey: string): PinStore {
  const db = createClient<Database>(url, serviceRoleKey, stateless);
  const iso = (value: string) => new Date(value).toISOString();
  const verifyRow = z.object({
    outcome: z.enum(['ok', 'incorrect', 'locked', 'not_set']),
    remaining_attempts: z.number().int().nullable(),
    locked_until: z.string().nullable(),
  });

  return {
    async status(familyId, now) {
      const rows = must(
        'pinStatus',
        await db.rpc('family_pin_status', { p_family_id: familyId, p_now: now.toISOString() }),
      );
      const row = rows[0];
      if (!row) throw new Error('pinStatus returned no row');
      return { isSet: row.is_set, lockedUntil: row.locked_until ? iso(row.locked_until) : null };
    },
    async set(familyId, pin, replace) {
      const result = must(
        'setPin',
        await db.rpc('set_family_pin', { p_family_id: familyId, p_pin: pin, p_replace: replace }),
      );
      if (result !== 'set' && result !== 'exists')
        throw new Error('setPin returned an unknown result');
      return result;
    },
    async verify(familyId, pin, now, { maxAttempts, lockSeconds }): Promise<PinCheckOutcome> {
      const rows = must(
        'verifyPin',
        await db.rpc('verify_family_pin', {
          p_family_id: familyId,
          p_pin: pin,
          p_now: now.toISOString(),
          p_max_attempts: maxAttempts,
          p_lock_seconds: lockSeconds,
        }),
      );
      const row = verifyRow.parse(rows[0]);
      switch (row.outcome) {
        case 'ok':
        case 'not_set':
          return { outcome: row.outcome };
        case 'incorrect':
          if (row.remaining_attempts === null) throw new Error('verifyPin: missing remaining');
          return { outcome: 'incorrect', remainingAttempts: row.remaining_attempts };
        case 'locked':
          if (row.locked_until === null) throw new Error('verifyPin: missing lock time');
          return { outcome: 'locked', lockedUntil: iso(row.locked_until) };
      }
    },
  };
}
