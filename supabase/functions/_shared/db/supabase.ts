import type { ChildInput, FeedbackCode } from '@learnopia/contracts';
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/database';
import {
  REPORT_ATTEMPT_LIMIT,
  type ParentGateway,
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

    async listPublishedLevels(grade) {
      const levels = must(
        'listLevels',
        await db
          .from('levels')
          .select('id, slug, grade, access_tier, current_version_id')
          .eq('grade', grade)
          .not('current_version_id', 'is', null)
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
