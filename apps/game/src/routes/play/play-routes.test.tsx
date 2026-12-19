import type { CreateSessionResponse, LevelListResponse } from '@learnquest/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChildCredentials, PlayApi } from '@/features/adventure/api/play-api';
import { childSessionStore, type ChildSession } from '@/features/adventure/model/child-session';
import {
  RENEW_LEAD_MS,
  type RenewChildToken,
} from '@/features/adventure/model/child-session-renewal';
import { DEMO_LEVEL } from '@/features/learning/demo/demo-level';
import { ApiFailure } from '@/services/api/client';
import { LevelRoute } from './LevelRoute';
import { MapRoute } from './MapRoute';
import { ChildTokenRenewerContext, PlayApiFactoryContext } from './play-context';
import { PlayLayout } from './PlayLayout';
import { ResultRoute } from './ResultRoute';

vi.mock('@/game/bridge/GameStage', () => ({
  default: () => <div data-testid="game-stage" />,
}));

const CHILD: ChildSession = {
  childId: '33333333-3333-4333-8333-333333333333',
  nickname: '小兔',
  token: 'child-token',
  expiresAt: Date.now() + 15 * 60_000,
};

const MAP: LevelListResponse = {
  levels: [
    {
      levelId: 'lv-a',
      grade: 3,
      accessTier: 'free',
      version: 1,
      completed: true,
      stars: 10,
      locked: false,
    },
    {
      levelId: 'lv-b',
      grade: 3,
      accessTier: 'free',
      version: 2,
      completed: false,
      stars: 0,
      locked: false,
    },
    {
      levelId: 'lv-c',
      grade: 3,
      accessTier: 'premium',
      version: 1,
      completed: false,
      stars: 0,
      locked: true,
    },
    // A premium level the family's subscription opened (T12).
    {
      levelId: 'lv-d',
      grade: 3,
      accessTier: 'premium',
      version: 1,
      completed: false,
      stars: 0,
      locked: false,
    },
  ],
  totalStars: 10,
};

function fakeApi(overrides: Partial<PlayApi> = {}): PlayApi {
  const started: CreateSessionResponse = {
    sessionId: '44444444-4444-4444-8444-444444444444',
    versionId: '55555555-5555-4555-8555-555555555555',
    version: 1,
    level: DEMO_LEVEL,
    resumed: false,
    progress: { solvedTaskIds: [], hintsUsed: {} },
  };
  return {
    levels: vi.fn(() => Promise.resolve(MAP)),
    startSession: vi.fn(() => Promise.resolve(started)),
    submitAttempt: vi.fn(() => Promise.reject(new Error('unused'))),
    requestHint: vi.fn(() => Promise.reject(new Error('unused'))),
    complete: vi.fn(() => Promise.reject(new Error('unused'))),
    ...overrides,
  };
}

function ParentProbe() {
  const { search } = useLocation();
  return <p>parent page{search}</p>;
}

function renderPlay(
  api: PlayApi,
  entry: string | { pathname: string; state: unknown },
  renew: RenewChildToken | null = null,
) {
  const factory = vi.fn(() => api);
  const router = createMemoryRouter(
    [
      {
        path: '/play',
        element: <PlayLayout />,
        children: [
          { path: 'map', element: <MapRoute /> },
          { path: 'level/:levelId', element: <LevelRoute /> },
          { path: 'result', element: <ResultRoute /> },
        ],
      },
      { path: '/parent/children', element: <ParentProbe /> },
    ],
    { initialEntries: [entry] },
  );
  render(
    <PlayApiFactoryContext.Provider value={factory}>
      <ChildTokenRenewerContext.Provider value={renew}>
        <RouterProvider router={router} />
      </ChildTokenRenewerContext.Provider>
    </PlayApiFactoryContext.Provider>,
  );
  return { router, factory };
}

afterEach(() => childSessionStore.clear());

describe('child mode guard', () => {
  it('without a child token, /play goes back to the parent area', async () => {
    renderPlay(fakeApi(), '/play/map');
    expect(await screen.findByText('parent page')).toBeInTheDocument();
  });

  it('an expired token is dropped and the parent sees why', async () => {
    childSessionStore.set({ ...CHILD, expiresAt: Date.now() - 1 });
    renderPlay(fakeApi(), '/play/map');
    expect(await screen.findByText('parent page?play=expired')).toBeInTheDocument();
    expect(childSessionStore.get()).toBeNull();
  });

  it('a token refused by the server ends child mode', async () => {
    childSessionStore.set(CHILD);
    renderPlay(
      fakeApi({ levels: vi.fn(() => Promise.reject(new ApiFailure('unauthenticated', 401))) }),
      '/play/map',
    );
    expect(await screen.findByText('parent page?play=expired')).toBeInTheDocument();
    expect(childSessionStore.get()).toBeNull();
  });

  it('leaving child mode clears the token', async () => {
    const user = userEvent.setup();
    childSessionStore.set(CHILD);
    renderPlay(fakeApi(), '/play/map');
    await user.click(await screen.findByRole('button', { name: '離開兒童模式' }));
    expect(await screen.findByText('parent page')).toBeInTheDocument();
    expect(childSessionStore.get()).toBeNull();
  });
});

describe('map', () => {
  it('shows completion, stars and locked levels; the child token builds the API', async () => {
    childSessionStore.set(CHILD);
    const { factory } = renderPlay(fakeApi(), '/play/map');
    expect(await screen.findByTestId('total-stars')).toHaveTextContent('10');
    expect(screen.getByTestId('player-name')).toHaveTextContent('小兔');
    expect(screen.getByTestId('map-level-lv-a')).toHaveAccessibleName(
      '第 1 關，已完成，得到 10 顆星',
    );
    expect(screen.getByTestId('map-level-lv-b')).toHaveAccessibleName('第 2 關，還沒完成');
    expect(screen.getByTestId('map-level-lv-c')).toBeDisabled();
    expect(screen.getByTestId('map-level-lv-c')).toHaveAccessibleName('第 3 關，需要家長開通');
    expect(screen.getByTestId('map-level-lv-d')).toBeEnabled();
    expect(factory).toHaveBeenCalledOnce();
    const [child] = factory.mock.calls[0] as unknown as [ChildCredentials];
    expect(child.childId).toBe(CHILD.childId);
    expect(child.token()).toBe(CHILD.token);
  });

  it('opens a level, which starts (or resumes) its session', async () => {
    const user = userEvent.setup();
    childSessionStore.set(CHILD);
    const api = fakeApi();
    const { router } = renderPlay(api, '/play/map');
    await user.click(await screen.findByTestId('map-level-lv-b'));
    expect(router.state.location.pathname).toBe('/play/level/lv-b');
    expect(await screen.findByRole('button', { name: '開始冒險' })).toBeInTheDocument();
    expect(api.startSession).toHaveBeenCalledWith('lv-b');
  });

  it('an empty map says so; a failed load can be retried', async () => {
    const user = userEvent.setup();
    childSessionStore.set(CHILD);
    const levels = vi
      .fn<PlayApi['levels']>()
      .mockRejectedValueOnce(new ApiFailure('network', 0))
      .mockResolvedValue({ levels: [], totalStars: 0 });
    renderPlay(fakeApi({ levels }), '/play/map');
    await user.click(await screen.findByRole('button', { name: '重試' }));
    expect(await screen.findByTestId('map-empty')).toBeInTheDocument();
  });

  it('a locked level explains itself instead of starting', async () => {
    childSessionStore.set(CHILD);
    renderPlay(
      fakeApi({
        startSession: vi.fn(() => Promise.reject(new ApiFailure('entitlement_required', 403))),
      }),
      '/play/level/lv-c',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('這一關需要家長開通');
  });
});

describe('token renewal (ADR-028)', () => {
  it('swaps in a fresh token before expiry without reloading the level', async () => {
    // Due for renewal in 50 ms.
    childSessionStore.set({ ...CHILD, expiresAt: Date.now() + RENEW_LEAD_MS + 50 });
    const renewed = { token: 'renewed-token', expiresAt: Date.now() + 15 * 60_000 };
    const renew = vi.fn<RenewChildToken>(() => Promise.resolve(renewed));
    const api = fakeApi();
    const { factory } = renderPlay(api, '/play/level/lv-b', renew);
    expect(await screen.findByRole('button', { name: '開始冒險' })).toBeInTheDocument();

    await vi.waitFor(() => expect(childSessionStore.get()?.token).toBe('renewed-token'));
    expect(renew).toHaveBeenCalledWith(CHILD.childId);
    expect(childSessionStore.get()?.expiresAt).toBe(renewed.expiresAt);
    // Same API object, read per request: the level was not started again.
    expect(factory).toHaveBeenCalledOnce();
    const [child] = factory.mock.calls[0] as unknown as [ChildCredentials];
    expect(child.token()).toBe('renewed-token');
    expect(api.startSession).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: '開始冒險' })).toBeInTheDocument();
  });

  it('leaving child mode stops renewal', async () => {
    const user = userEvent.setup();
    childSessionStore.set({ ...CHILD, expiresAt: Date.now() + RENEW_LEAD_MS + 200 });
    const renew = vi.fn<RenewChildToken>(() =>
      Promise.resolve({ token: 'late', expiresAt: Date.now() + 15 * 60_000 }),
    );
    renderPlay(fakeApi(), '/play/map', renew);
    await user.click(await screen.findByRole('button', { name: '離開兒童模式' }));
    expect(await screen.findByText('parent page')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(renew).not.toHaveBeenCalled();
    expect(childSessionStore.get()).toBeNull();
  });
});

describe('result', () => {
  const state = (firstCompletion: boolean) => ({
    levelId: 'lv-b',
    result: {
      firstCompletion,
      starsAwarded: firstCompletion ? 10 : 0,
      totalStars: 20,
      duplicate: false,
    },
  });

  it('first completion shows the stars earned', async () => {
    childSessionStore.set(CHILD);
    renderPlay(fakeApi(), { pathname: '/play/result', state: state(true) });
    expect(await screen.findByTestId('stars-awarded')).toHaveTextContent('10');
    expect(screen.getByTestId('result-total')).toHaveTextContent('20');
  });

  it('a replay is praised without a reward, and can be played again', async () => {
    const user = userEvent.setup();
    childSessionStore.set(CHILD);
    const { router } = renderPlay(fakeApi(), { pathname: '/play/result', state: state(false) });
    expect(await screen.findByTestId('replay-note')).toHaveTextContent('星星只在第一次完成時獲得');
    expect(screen.queryByTestId('stars-awarded')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '再玩一次' }));
    expect(router.state.location.pathname).toBe('/play/level/lv-b');
  });

  it('without a result (reload) goes back to the map', async () => {
    childSessionStore.set(CHILD);
    const { router } = renderPlay(fakeApi(), '/play/result');
    expect(await screen.findByTestId('total-stars')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/play/map');
  });
});
