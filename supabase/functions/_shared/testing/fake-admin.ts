import type {
  AdminLevelRow,
  AdminStore,
  AdminVersionRow,
  CreateLevelOutcome,
  PublishOutcome,
  SaveDraftOutcome,
  TransitionOutcome,
  UpdateLevelOutcome,
} from '../db/ports';
import type { FakeStore } from './fakes';

type Role = 'editor' | 'reviewer';

/**
 * In-memory admin store with the rules of the T10 migration (admin_* functions and the
 * level_versions workflow trigger). Publishing also publishes into the FakeStore, so tests can
 * check what the game serves. Tests only.
 */
export class FakeAdminStore implements AdminStore {
  roles = new Map<string, Set<Role>>();
  levels = new Map<string, Omit<AdminLevelRow, 'versions'>>();
  versions = new Map<string, AdminVersionRow & { levelId: string }>();
  audit: { actorId: string; action: string; targetId: string }[] = [];

  constructor(private readonly play?: FakeStore) {}

  grant(userId: string, ...roles: Role[]) {
    const set = this.roles.get(userId) ?? new Set<Role>();
    for (const role of roles) set.add(role);
    this.roles.set(userId, set);
  }

  private has(userId: string, role: Role) {
    return this.roles.get(userId)?.has(role) ?? false;
  }

  private row(levelId: string): AdminLevelRow | null {
    const level = this.levels.get(levelId);
    if (!level) return null;
    const versions = [...this.versions.values()]
      .filter((v) => v.levelId === levelId)
      .map((v) => this.copy(v))
      .sort((a, b) => b.version - a.version);
    return { ...level, versions };
  }

  /** A version without the bookkeeping levelId, as the database row would be. */
  private copy(v: AdminVersionRow & { levelId: string }): AdminVersionRow {
    return structuredClone({
      versionId: v.versionId,
      version: v.version,
      status: v.status,
      authorId: v.authorId,
      reviewerId: v.reviewerId,
      submittedAt: v.submittedAt,
      publishedAt: v.publishedAt,
      reviewNote: v.reviewNote,
      publicPayload: v.publicPayload,
      privateScoring: v.privateScoring,
    });
  }

  staffRoles = (userId: string) => Promise.resolve([...(this.roles.get(userId) ?? [])].sort());

  listLevels = () =>
    Promise.resolve(
      [...this.levels.values()]
        .sort((a, b) => (a.slug < b.slug ? -1 : 1))
        .flatMap((l) => {
          const row = this.row(l.levelId);
          return row ? [row] : [];
        }),
    );

  findLevel = (levelId: string) => Promise.resolve(this.row(levelId));

  createLevel = (
    actorId: string,
    input: { slug: string; grade: 2 | 3; accessTier: 'free' | 'premium' },
  ): Promise<CreateLevelOutcome> => {
    if (!this.has(actorId, 'editor')) return Promise.resolve({ outcome: 'forbidden' });
    if ([...this.levels.values()].some((l) => l.slug === input.slug)) {
      return Promise.resolve({ outcome: 'slug_taken' });
    }
    const levelId = crypto.randomUUID();
    this.levels.set(levelId, { levelId, ...input });
    this.audit.push({ actorId, action: 'level_created', targetId: levelId });
    return Promise.resolve({ outcome: 'ok', levelId });
  };

  updateLevel = (
    actorId: string,
    levelId: string,
    input: { grade: 2 | 3; accessTier: 'free' | 'premium' },
  ): Promise<UpdateLevelOutcome> => {
    if (!this.has(actorId, 'editor')) return Promise.resolve({ outcome: 'forbidden' });
    const level = this.levels.get(levelId);
    if (!level) return Promise.resolve({ outcome: 'not_found' });
    const versions = [...this.versions.values()].filter((v) => v.levelId === levelId);
    if (
      input.grade !== level.grade &&
      versions.some((v) => v.status === 'in_review' || v.status === 'published')
    ) {
      return Promise.resolve({ outcome: 'grade_locked' });
    }
    if (input.grade === level.grade && input.accessTier === level.accessTier) {
      return Promise.resolve({ outcome: 'ok' });
    }
    if (input.grade !== level.grade) {
      for (const v of versions) {
        if (v.status === 'draft' && typeof v.publicPayload === 'object' && v.publicPayload) {
          v.publicPayload = { ...v.publicPayload, grade: input.grade };
        }
      }
    }
    Object.assign(level, input);
    const live = this.play?.levels.get(level.slug);
    if (live) Object.assign(live, input);
    this.audit.push({ actorId, action: 'settings_changed', targetId: levelId });
    return Promise.resolve({ outcome: 'ok' });
  };

  saveDraft = (
    actorId: string,
    input: {
      levelId: string;
      versionId: string | null;
      publicPayload: unknown;
      privateScoring: unknown;
    },
  ): Promise<SaveDraftOutcome> => {
    if (!this.has(actorId, 'editor')) return Promise.resolve({ outcome: 'forbidden' });
    if (!this.levels.has(input.levelId)) return Promise.resolve({ outcome: 'not_found' });
    let version: AdminVersionRow & { levelId: string };
    if (input.versionId === null) {
      const numbers = [...this.versions.values()]
        .filter((v) => v.levelId === input.levelId)
        .map((v) => v.version);
      version = {
        levelId: input.levelId,
        versionId: crypto.randomUUID(),
        version: Math.max(0, ...numbers) + 1,
        status: 'draft',
        authorId: actorId,
        reviewerId: null,
        submittedAt: null,
        publishedAt: null,
        reviewNote: null,
        publicPayload: input.publicPayload,
        privateScoring: input.privateScoring,
      };
      this.versions.set(version.versionId, version);
    } else {
      const existing = this.versions.get(input.versionId);
      if (!existing || existing.levelId !== input.levelId) {
        return Promise.resolve({ outcome: 'not_found' });
      }
      if (existing.status !== 'draft') return Promise.resolve({ outcome: 'invalid_state' });
      if (existing.authorId !== actorId) return Promise.resolve({ outcome: 'not_author' });
      existing.publicPayload = input.publicPayload;
      existing.privateScoring = input.privateScoring;
      version = existing;
    }
    this.audit.push({ actorId, action: 'draft_saved', targetId: version.versionId });
    return Promise.resolve({
      outcome: 'ok',
      versionId: version.versionId,
      version: version.version,
    });
  };

  transition = (
    actorId: string,
    versionId: string,
    action: 'submit' | 'reject' | 'archive',
    note: string | null,
  ): Promise<TransitionOutcome> => {
    if (!this.has(actorId, action === 'submit' ? 'editor' : 'reviewer')) {
      return Promise.resolve({ outcome: 'forbidden' });
    }
    const v = this.versions.get(versionId);
    if (!v) return Promise.resolve({ outcome: 'not_found' });
    if (action === 'submit') {
      if (v.status !== 'draft') return Promise.resolve({ outcome: 'invalid_state' });
      if (v.authorId !== actorId) return Promise.resolve({ outcome: 'not_author' });
      Object.assign(v, {
        status: 'in_review',
        submittedAt: new Date().toISOString(),
        reviewNote: null,
      });
      this.audit.push({ actorId, action: 'submitted', targetId: versionId });
    } else if (action === 'reject') {
      if (v.status !== 'in_review') return Promise.resolve({ outcome: 'invalid_state' });
      Object.assign(v, { status: 'draft', submittedAt: null, reviewNote: note });
      this.audit.push({ actorId, action: 'rejected', targetId: versionId });
    } else {
      if (v.status !== 'published') return Promise.resolve({ outcome: 'invalid_state' });
      v.status = 'archived';
      this.unpublish(v.levelId);
      this.audit.push({ actorId, action: 'archived', targetId: versionId });
    }
    return Promise.resolve({ outcome: 'ok', status: v.status });
  };

  publish = (
    actorId: string,
    input: { levelId: string; versionId: string; checks: Record<string, true> },
  ): Promise<PublishOutcome> => {
    if (!this.has(actorId, 'reviewer')) return Promise.resolve({ outcome: 'forbidden' });
    const v = this.versions.get(input.versionId);
    if (!v || v.levelId !== input.levelId) return Promise.resolve({ outcome: 'not_found' });
    if (v.status === 'published' && v.reviewerId === actorId && v.publishedAt) {
      return Promise.resolve({ outcome: 'already_published', publishedAt: v.publishedAt });
    }
    if (v.status !== 'in_review') return Promise.resolve({ outcome: 'invalid_state' });
    if (v.authorId === null || v.authorId === actorId) {
      return Promise.resolve({ outcome: 'same_person' });
    }
    for (const other of this.versions.values()) {
      if (other.levelId === input.levelId && other.status === 'published')
        other.status = 'archived';
    }
    const publishedAt = new Date().toISOString();
    Object.assign(v, { status: 'published', reviewerId: actorId, publishedAt });
    const level = this.levels.get(input.levelId);
    if (level && this.play) {
      this.play.publish(
        level.slug,
        {
          versionId: v.versionId,
          version: v.version,
          publicPayload: v.publicPayload,
          privateScoring: v.privateScoring,
        },
        { grade: level.grade, accessTier: level.accessTier },
      );
    }
    this.audit.push({ actorId, action: 'published', targetId: v.versionId });
    return Promise.resolve({ outcome: 'ok', publishedAt });
  };

  private unpublish(levelId: string) {
    const slug = this.levels.get(levelId)?.slug;
    const level = slug ? this.play?.levels.get(slug) : undefined;
    if (level) level.current = null;
  }
}
