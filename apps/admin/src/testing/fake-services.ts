import type {
  AdminLevelDetailResponse,
  AdminLevelSummary,
  AdminVersion,
  StaffRole,
} from '@learnquest/contracts';
import { vi } from 'vitest';
import type { AdminApi } from '@/features/levels/api/admin-api';
import type { AdminServices } from '@/routes/admin-services';
import { ApiFailure } from '@/services/api/client';

export const LEVEL_ID = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';
export const VERSION_ID = '7a2d3c9f-4e5b-4a6c-8d7e-9f0a1b2c3d4e';

export const summary: AdminLevelSummary = {
  levelId: LEVEL_ID,
  slug: 'equal-groups-01',
  grade: 3,
  accessTier: 'free',
  publishedVersion: null,
  inReview: 1,
  drafts: 0,
};

export function version(overrides: Partial<AdminVersion> = {}): AdminVersion {
  return {
    versionId: VERSION_ID,
    version: 1,
    status: 'in_review',
    authoredByMe: false,
    reviewedByMe: false,
    submittedAt: '2026-12-17T12:00:00.000Z',
    publishedAt: null,
    reviewNote: null,
    publicPayload: {
      schemaVersion: 1,
      levelId: 'equal-groups-01',
      grade: 3,
      tasks: [
        {
          id: 't1',
          type: 'distribute',
          skill: 'division_equal_groups',
          prompt: '把12顆水果平均放進3個籃子',
          objects: 12,
          targets: 3,
          hints: ['每個籃子要一樣多'],
        },
      ],
    },
    privateScoring: { levelId: 'equal-groups-01', rules: { t1: { expectedCounts: [4, 4, 4] } } },
    ...overrides,
  };
}

export function fakeServices(
  options: { roles?: StaffRole[] | 'signed-out'; detail?: AdminLevelDetailResponse } = {},
) {
  const roles = options.roles ?? ['editor', 'reviewer'];
  const detail = options.detail ?? { level: summary, versions: [version()] };
  const transition = (status: AdminVersion['status']) =>
    vi.fn((versionId: string) => Promise.resolve({ versionId, status }));
  const api = {
    me: vi.fn(() =>
      roles === 'signed-out'
        ? Promise.reject(new ApiFailure('unauthenticated', 401))
        : roles.length === 0
          ? Promise.reject(new ApiFailure('forbidden', 403))
          : Promise.resolve({ roles }),
    ),
    listLevels: vi.fn(() => Promise.resolve({ levels: [summary] })),
    preview: vi.fn(() => Promise.resolve({ correct: true, feedbackCode: 'correct' as const })),
    getLevel: vi.fn(() => Promise.resolve(detail)),
    createLevel: vi.fn(() => Promise.resolve({ levelId: LEVEL_ID })),
    updateSettings: vi.fn(
      (_levelId: string, input: { grade: 2 | 3; accessTier: 'free' | 'premium' }) =>
        Promise.resolve({ ...detail.level, ...input }),
    ),
    saveDraft: vi.fn(() => Promise.resolve({ versionId: VERSION_ID, version: 2 })),
    submit: transition('in_review'),
    reject: vi.fn((versionId: string) => Promise.resolve({ versionId, status: 'draft' as const })),
    archive: transition('archived'),
    publish: vi.fn((_levelId: string, versionId: string) =>
      Promise.resolve({ versionId, publishedAt: '2026-12-17T13:00:00.000Z', duplicate: false }),
    ),
  } satisfies AdminApi;
  const services: AdminServices = {
    auth: {
      signIn: vi.fn(() => Promise.resolve({ ok: true as const })),
      setPassword: vi.fn(() => Promise.resolve(true)),
      sendLink: vi.fn(() => Promise.resolve({ ok: true as const })),
      signOut: vi.fn(() => Promise.resolve()),
      accessToken: () => Promise.resolve('staff-jwt'),
    },
    api,
  };
  return { services, api };
}
