import type { ChildInput, ChildProfile } from '@learnquest/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { childSessionStore } from '@/features/adventure/model/child-session';
import { ApiFailure } from '@/services/api/client';
import type { BillingApi } from '@/features/billing/api/billing-api';
import type { ParentAuth } from '@/features/auth/api/auth';
import { FamilyApiError, type FamilyApi } from '@/features/parent/api/family';
import { parentLockStore } from '@/features/parent/model/parent-lock';
import { FakePinApi } from '@/testing/fake-pin-api';
import { ParentChildrenRoute } from './ParentChildrenRoute';
import { ParentServicesContext, type ParentServices } from './parent-services';

interface FakeOptions {
  signedIn?: boolean;
  consented?: boolean;
  failCreate?: boolean;
  failPlay?: boolean;
  /** The family PIN; null: no PIN yet. */
  pin?: string | null;
}

function fakeServices({
  signedIn = true,
  consented = false,
  failCreate = false,
  failPlay = false,
  pin = '2468',
}: FakeOptions) {
  let familyId: string | null = consented ? 'fam-1' : null;
  let hasConsent = consented;
  const profiles: ChildProfile[] = [];
  const auth: ParentAuth = {
    sendLink: vi.fn(() => Promise.resolve({ ok: true as const })),
    signOut: vi.fn(() => Promise.resolve()),
    currentUserId: () => Promise.resolve(signedIn ? 'parent-1' : null),
    currentEmail: () => Promise.resolve('parent@example.com'),
    accessToken: () => Promise.resolve(signedIn ? 'parent-jwt' : null),
    onChange: () => () => undefined,
  };
  const family: FamilyApi = {
    loadFamily: () =>
      Promise.resolve(familyId ? { familyId, consented: hasConsent } : { familyId: null }),
    acceptConsent: vi.fn(() => {
      familyId = 'fam-1';
      hasConsent = true;
      return Promise.resolve(familyId);
    }),
    listChildren: () => Promise.resolve([...profiles]),
    createChild: vi.fn((_familyId: string, input: ChildInput) => {
      if (failCreate) return Promise.reject(new FamilyApiError('unavailable'));
      const child: ChildProfile = { id: crypto.randomUUID(), avatarId: null, ...input };
      profiles.push(child);
      return Promise.resolve(child);
    }),
  };
  const startChildSession = vi.fn((childId: string) =>
    failPlay
      ? Promise.reject(new ApiFailure('forbidden', 403))
      : Promise.resolve({
          scopedToken: `child-token-${childId}`,
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        }),
  );
  const loadReport = vi.fn(() => Promise.reject(new ApiFailure('internal', 500)));
  // Billing is exercised in ParentBillingRoute.test.tsx.
  const billing = {} as BillingApi;
  const pins = new FakePinApi(pin);
  const services: ParentServices = { auth, family, startChildSession, loadReport, billing, pins };
  return { ...services, pins };
}

function renderRoute(services: ParentServices, entry = '/parent/children') {
  const router = createMemoryRouter(
    [
      { path: '/parent/children', element: <ParentChildrenRoute /> },
      { path: '/login', element: <LoginProbe /> },
      { path: '/demo', element: <p>demo page</p> },
      { path: '/play/map', element: <p>map page</p> },
      { path: '/parent/report/:childId', element: <ReportProbe /> },
    ],
    { initialEntries: [entry] },
  );
  render(
    <ParentServicesContext.Provider value={services}>
      <RouterProvider router={router} />
    </ParentServicesContext.Provider>,
  );
  return router;
}

function ReportProbe() {
  const location = useLocation();
  const state = location.state as unknown;
  return (
    <p>
      report page {location.pathname} {JSON.stringify(state)}
    </p>
  );
}

function LoginProbe() {
  const { search } = useLocation();
  return <p>login page{search}</p>;
}

afterEach(() => {
  childSessionStore.clear();
  parentLockStore.unlock();
});

describe('ParentChildrenRoute', () => {
  it('redirects a signed-out visitor to /login', async () => {
    renderRoute(fakeServices({ signedIn: false }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('a failed magic link sends the parent back to /login with an explanation flag', async () => {
    renderRoute(
      fakeServices({ signedIn: false }),
      '/parent/children?error=access_denied&error_code=otp_expired',
    );
    expect(await screen.findByText('login page?link=expired')).toBeInTheDocument();
  });

  it('requires consent before a child profile can be created, then creates one', async () => {
    const user = userEvent.setup();
    const services = fakeServices({});
    renderRoute(services);

    const accept = await screen.findByRole('button', { name: '同意並繼續' });
    expect(accept).toBeDisabled();
    expect(screen.queryByLabelText('暱稱')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    await user.click(accept);
    expect(services.family.acceptConsent).toHaveBeenCalledTimes(1);

    expect(await screen.findByTestId('children-empty')).toBeInTheDocument();
    await user.type(screen.getByLabelText('暱稱'), '  小兔  ');
    await user.click(screen.getByLabelText('小三'));
    await user.click(screen.getByRole('button', { name: '新增' }));
    expect(services.family.createChild).toHaveBeenCalledWith('fam-1', {
      nickname: '小兔',
      grade: 3,
    });
    expect(await screen.findByTestId('children-list')).toHaveTextContent('小兔（小三）');
  });

  it('declining consent offers the demo and creates nothing', async () => {
    const user = userEvent.setup();
    const services = fakeServices({});
    renderRoute(services);
    await user.click(await screen.findByRole('button', { name: '不同意' }));
    expect(screen.getByRole('heading', { name: '未同意，無法建立兒童檔案' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往試玩' })).toHaveAttribute('href', '/demo');
    expect(services.family.acceptConsent).not.toHaveBeenCalled();
  });

  it('rejects identifying nicknames before calling the API', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true });
    renderRoute(services);
    await user.type(await screen.findByLabelText('暱稱'), '0912345678');
    await user.click(screen.getByRole('button', { name: '新增' }));
    expect(screen.getByRole('alert')).toHaveTextContent('不能包含信箱或電話號碼');
    expect(services.family.createChild).not.toHaveBeenCalled();
  });

  it('shows an error when creation fails', async () => {
    const user = userEvent.setup();
    renderRoute(fakeServices({ consented: true, failCreate: true }));
    await user.type(await screen.findByLabelText('暱稱'), '小熊');
    await user.click(screen.getByRole('button', { name: '新增' }));
    expect(await screen.findByText('目前無法建立，請稍後再試。')).toBeInTheDocument();
  });

  it('signs out back to /login', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true });
    renderRoute(services);
    await user.click(await screen.findByRole('button', { name: '登出' }));
    expect(services.auth.signOut).toHaveBeenCalled();
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('starts child mode: issues a child token for that child and opens the map (T08)', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true });
    renderRoute(services);
    await user.type(await screen.findByLabelText('暱稱'), '小兔');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('button', { name: '讓 小兔 開始遊玩' }));

    expect(await screen.findByText('map page')).toBeInTheDocument();
    const session = childSessionStore.get();
    expect(session).toMatchObject({ nickname: '小兔' });
    expect(services.startChildSession).toHaveBeenCalledWith(session?.childId);
    expect(session?.token).toBe(`child-token-${session?.childId ?? ''}`);
    // ADR-035: the parent area of this device is now locked for this parent.
    expect(parentLockStore.get()).toBe('parent-1');
  });

  it('asks for a first family PIN before child mode, then starts it (ADR-035)', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true, pin: null });
    renderRoute(services);
    await user.type(await screen.findByLabelText('暱稱'), '小兔');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('button', { name: '讓 小兔 開始遊玩' }));

    expect(await screen.findByRole('heading', { name: '先設定家長 PIN' })).toBeInTheDocument();
    expect(services.startChildSession).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('家長 PIN'), '12');
    await user.type(screen.getByLabelText('再輸入一次'), '12');
    await user.click(screen.getByRole('button', { name: '儲存並開始遊玩' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('4 到 6 位數字');

    await user.clear(screen.getByLabelText('家長 PIN'));
    await user.clear(screen.getByLabelText('再輸入一次'));
    await user.type(screen.getByLabelText('家長 PIN'), '2468');
    await user.type(screen.getByLabelText('再輸入一次'), '2469');
    await user.click(screen.getByRole('button', { name: '儲存並開始遊玩' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('兩次輸入的 PIN 不一樣');
    expect(services.pins.pin).toBeNull();

    await user.clear(screen.getByLabelText('再輸入一次'));
    await user.type(screen.getByLabelText('再輸入一次'), '2468');
    await user.click(screen.getByRole('button', { name: '儲存並開始遊玩' }));
    expect(await screen.findByText('map page')).toBeInTheDocument();
    expect(services.pins.pin).toBe('2468');
    expect(parentLockStore.get()).toBe('parent-1');
  });

  it('cancelling the first PIN keeps the parent area open and does not start child mode', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true, pin: null });
    renderRoute(services);
    await user.type(await screen.findByLabelText('暱稱'), '小兔');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('button', { name: '讓 小兔 開始遊玩' }));
    await user.click(await screen.findByRole('button', { name: '取消' }));
    expect(await screen.findByRole('button', { name: '讓 小兔 開始遊玩' })).toBeEnabled();
    expect(services.startChildSession).not.toHaveBeenCalled();
    expect(parentLockStore.get()).toBeNull();
  });

  it('keeps the saved PIN when child mode then fails to start', async () => {
    const user = userEvent.setup();
    const services = fakeServices({ consented: true, pin: null, failPlay: true });
    renderRoute(services);
    await user.type(await screen.findByLabelText('暱稱'), '小熊');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('button', { name: '讓 小熊 開始遊玩' }));
    await user.type(await screen.findByLabelText('家長 PIN'), '2468');
    await user.type(screen.getByLabelText('再輸入一次'), '2468');
    await user.click(screen.getByRole('button', { name: '儲存並開始遊玩' }));
    expect(await screen.findByTestId('pin-start-failed')).toHaveTextContent('PIN 已儲存');
    expect(services.pins.pin).toBe('2468');
    expect(parentLockStore.get()).toBeNull();
    expect(screen.getByRole('button', { name: '讓 小熊 開始遊玩' })).toBeInTheDocument();
  });

  it('links each child to their learning report (T09)', async () => {
    const user = userEvent.setup();
    renderRoute(fakeServices({ consented: true }));
    await user.type(await screen.findByLabelText('暱稱'), '小兔');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('link', { name: '查看 小兔 的學習報告' }));
    expect(
      await screen.findByText(/^report page \/parent\/report\/[0-9a-f-]+ \{"nickname":"小兔"\}$/),
    ).toBeInTheDocument();
  });

  it('stays in the parent area when the child token cannot be issued', async () => {
    const user = userEvent.setup();
    renderRoute(fakeServices({ consented: true, failPlay: true }));
    await user.type(await screen.findByLabelText('暱稱'), '小熊');
    await user.click(screen.getByRole('button', { name: '新增' }));
    await user.click(await screen.findByRole('button', { name: '讓 小熊 開始遊玩' }));
    expect(await screen.findByTestId('play-start-error')).toHaveTextContent('目前無法開始遊玩');
    expect(childSessionStore.get()).toBeNull();
  });

  it('explains an expired child session', async () => {
    renderRoute(fakeServices({ consented: true }), '/parent/children?play=expired');
    expect(await screen.findByTestId('play-expired')).toHaveTextContent('已完成的題目都已保存');
  });
});
