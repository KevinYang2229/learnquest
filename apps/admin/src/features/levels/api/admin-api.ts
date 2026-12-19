import {
  adminLevelDetailResponseSchema,
  adminLevelListResponseSchema,
  adminLevelSummarySchema,
  adminMeResponseSchema,
  reviewResultSchema,
  type ReviewAttempt,
  type ReviewResult,
  createLevelResponseSchema,
  publishVersionResponseSchema,
  saveDraftResponseSchema,
  versionTransitionResponseSchema,
  type AdminLevelDetailResponse,
  type AdminLevelListResponse,
  type AdminLevelSummary,
  type AdminMeResponse,
  type CreateLevelRequest,
  type PublishVersionResponse,
  type SaveDraftRequest,
  type SaveDraftResponse,
  type UpdateLevelSettingsRequest,
  type VersionTransitionResponse,
} from '@learnquest/contracts';
import { ApiFailure, type ApiClient } from '@/services/api/client';

/** The content admin API (T10) as the admin app uses it. */
export interface AdminApi {
  me: () => Promise<AdminMeResponse>;
  listLevels: () => Promise<AdminLevelListResponse>;
  preview: (levelId: string, input: ReviewAttempt) => Promise<ReviewResult>;
  getLevel: (levelId: string) => Promise<AdminLevelDetailResponse>;
  createLevel: (input: CreateLevelRequest) => Promise<{ levelId: string }>;
  updateSettings: (
    levelId: string,
    input: UpdateLevelSettingsRequest,
  ) => Promise<AdminLevelSummary>;
  saveDraft: (levelId: string, input: SaveDraftRequest) => Promise<SaveDraftResponse>;
  submit: (versionId: string) => Promise<VersionTransitionResponse>;
  reject: (versionId: string, note: string) => Promise<VersionTransitionResponse>;
  archive: (versionId: string) => Promise<VersionTransitionResponse>;
  publish: (levelId: string, versionId: string) => Promise<PublishVersionResponse>;
}

const CHECKS = { curriculum: true, assets: true, device: true } as const;

export function createAdminApi(client: ApiClient, token: () => Promise<string | null>): AdminApi {
  async function auth() {
    const value = await token();
    if (!value) throw new ApiFailure('unauthenticated', 401);
    return value;
  }
  return {
    me: async () =>
      client.request('GET', '/admin/me', adminMeResponseSchema, { token: await auth() }),
    listLevels: async () =>
      client.request('GET', '/admin/levels', adminLevelListResponseSchema, { token: await auth() }),
    preview: async (levelId, body) =>
      client.request('POST', `/admin/levels/${levelId}/preview`, reviewResultSchema, {
        token: await auth(),
        body,
      }),
    getLevel: async (levelId) =>
      client.request('GET', `/admin/levels/${levelId}`, adminLevelDetailResponseSchema, {
        token: await auth(),
      }),
    createLevel: async (input) =>
      client.request('POST', '/admin/levels', createLevelResponseSchema, {
        token: await auth(),
        body: input,
      }),
    updateSettings: async (levelId, input) =>
      client.request('POST', `/admin/levels/${levelId}/settings`, adminLevelSummarySchema, {
        token: await auth(),
        body: input,
      }),
    saveDraft: async (levelId, input) =>
      client.request('POST', `/admin/levels/${levelId}/drafts`, saveDraftResponseSchema, {
        token: await auth(),
        body: input,
      }),
    submit: async (versionId) =>
      client.request(
        'POST',
        `/admin/versions/${versionId}/submit`,
        versionTransitionResponseSchema,
        {
          token: await auth(),
        },
      ),
    reject: async (versionId, note) =>
      client.request(
        'POST',
        `/admin/versions/${versionId}/reject`,
        versionTransitionResponseSchema,
        {
          token: await auth(),
          body: { note },
        },
      ),
    archive: async (versionId) =>
      client.request(
        'POST',
        `/admin/versions/${versionId}/archive`,
        versionTransitionResponseSchema,
        {
          token: await auth(),
        },
      ),
    // The UI only enables publishing once the reviewer ticked every check.
    publish: async (levelId, versionId) =>
      client.request('POST', `/admin/levels/${levelId}/publish`, publishVersionResponseSchema, {
        token: await auth(),
        body: { versionId, checks: CHECKS },
      }),
  };
}
