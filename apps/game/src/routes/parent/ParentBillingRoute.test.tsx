import { BILLING_PLANS, type BillingStatusResponse } from '@learnquest/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ParentAuth } from '@/features/auth/api/auth';
import type { BillingApi } from '@/features/billing/api/billing-api';
import type { FamilyApi } from '@/features/parent/api/family';
import { ApiFailure } from '@/services/api/client';
import { FakePinApi } from '@/testing/fake-pin-api';
import { ParentBillingRoute } from './ParentBillingRoute';
import { ParentSandboxCheckoutRoute } from './ParentSandboxCheckoutRoute';
import { ParentServicesContext, type ParentServices } from './parent-services';

const CHECKOUT = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';
const FREE: BillingStatusResponse = {
  provider: 'sandbox',
  plans: [...BILLING_PLANS],
  subscription: null,
  premium: false,
};
const ACTIVE: BillingStatusResponse = {
  ...FREE,
  premium: true,
  subscription: {
    planId: 'monthly',
    status: 'active',
    currentPeriodEnd: '2027-01-17T09:00:00.000Z',
    cancelAtPeriodEnd: false,
  },
};

function services(billing: Partial<BillingApi>, signedIn = true) {
  const auth: ParentAuth = {
    sendLink: vi.fn(() => Promise.resolve({ ok: true as const })),
    signOut: vi.fn(() => Promise.resolve()),
    currentUserId: () => Promise.resolve(signedIn ? 'parent-1' : null),
    currentEmail: () => Promise.resolve('parent@example.com'),
    accessToken: () => Promise.resolve(signedIn ? 'parent-jwt' : null),
    onChange: () => () => undefined,
  };
  const api: BillingApi = {
    status: vi.fn(() => Promise.resolve(FREE)),
    checkout: vi.fn(() =>
      Promise.resolve({ checkoutId: CHECKOUT, checkoutUrl: `/parent/billing/sandbox/${CHECKOUT}` }),
    ),
    cancel: vi.fn(() => Promise.reject(new ApiFailure('internal', 500))),
    completeSandbox: vi.fn(() => Promise.resolve({ status: 'completed' as const })),
    ...billing,
  };
  const value: ParentServices = {
    auth,
    family: {} as FamilyApi,
    startChildSession: vi.fn(),
    loadReport: vi.fn(),
    billing: api,
    pins: new FakePinApi('2468'),
  };
  return { value, auth, api };
}

function renderAt(value: ParentServices, path: string) {
  const router = createMemoryRouter(
    [
      { path: '/parent/billing', element: <ParentBillingRoute /> },
      { path: '/parent/billing/sandbox/:checkoutId', element: <ParentSandboxCheckoutRoute /> },
      { path: '/parent/children', element: <p>children page</p> },
      { path: '/login', element: <p>login page</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <ParentServicesContext.Provider value={value}>
      <RouterProvider router={router} />
    </ParentServicesContext.Provider>,
  );
  return router;
}

describe('ParentBillingRoute (T12)', () => {
  it('shows the price and the sandbox notice before the parent continues to payment', async () => {
    const user = userEvent.setup();
    const { value, api } = services({});
    const router = renderAt(value, '/parent/billing');
    expect(await screen.findByTestId('billing-price')).toHaveTextContent('月費 NT$299');
    expect(screen.getByTestId('sandbox-notice')).toHaveTextContent('不會實際扣款');
    await user.click(screen.getByRole('button', { name: '確認 NT$299／月，前往付款' }));
    expect(api.checkout).toHaveBeenCalledWith('monthly');
    expect(router.state.location.pathname).toBe(`/parent/billing/sandbox/${CHECKOUT}`);
  });

  it('an old sign-in asks for a confirmation link that returns to this page', async () => {
    const user = userEvent.setup();
    const { value, auth } = services({
      checkout: vi.fn(() => Promise.reject(new ApiFailure('reauth_required', 403))),
    });
    const router = renderAt(value, '/parent/billing');
    await user.click(await screen.findByRole('button', { name: /前往付款/ }));
    expect(await screen.findByTestId('reauth-required')).toBeInTheDocument();
    expect(screen.getByText('寄到：pa***@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '寄送登入連結' }));
    expect(auth.sendLink).toHaveBeenCalledWith(
      'parent@example.com',
      `${window.location.origin}/parent/billing`,
    );
    expect(await screen.findByTestId('reauth-sent')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/parent/billing');
  });

  it('cancelling needs a second step and keeps premium until the period ends', async () => {
    const user = userEvent.setup();
    const cancelled: BillingStatusResponse = {
      ...ACTIVE,
      subscription: { ...ACTIVE.subscription!, cancelAtPeriodEnd: true },
    };
    const { value, api } = services({
      status: vi.fn(() => Promise.resolve(ACTIVE)),
      cancel: vi.fn(() => Promise.resolve(cancelled)),
    });
    renderAt(value, '/parent/billing');
    expect(await screen.findByTestId('billing-status')).toHaveTextContent('訂閱中');
    expect(screen.getByTestId('billing-period')).toHaveTextContent('2027年1月17日');
    await user.click(screen.getByRole('button', { name: '取消訂閱' }));
    expect(api.cancel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '確定取消訂閱' }));
    expect(api.cancel).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('billing-status')).toHaveTextContent('已取消續訂');
    expect(screen.getByTestId('billing-period')).toHaveTextContent('學習紀錄都會保留');
  });

  it('reports the payment result; signed-out parents go to login; no family is explained', async () => {
    renderAt(services({}).value, '/parent/billing?checkout=failed');
    expect(await screen.findByTestId('checkout-result')).toHaveTextContent('沒有任何扣款');
  });

  it('redirects a signed-out parent to /login', async () => {
    const router = renderAt(services({}, false).value, '/parent/billing');
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('a parent without a family is told to give consent first', async () => {
    const { value } = services({
      status: vi.fn(() => Promise.reject(new ApiFailure('forbidden', 403))),
    });
    renderAt(value, '/parent/billing');
    expect(await screen.findByTestId('billing-no-family')).toBeInTheDocument();
  });
});

describe('ParentSandboxCheckoutRoute (T12)', () => {
  it('a simulated payment returns to the billing page with the result', async () => {
    const user = userEvent.setup();
    const { value, api } = services({});
    const router = renderAt(value, `/parent/billing/sandbox/${CHECKOUT}`);
    expect(await screen.findByTestId('sandbox-checkout')).toHaveTextContent('不會扣款');
    await user.click(screen.getByRole('button', { name: '模擬付款成功' }));
    expect(api.completeSandbox).toHaveBeenCalledWith(CHECKOUT, 'paid');
    expect(router.state.location.pathname).toBe('/parent/billing');
    expect(router.state.location.search).toBe('?checkout=completed');
  });

  it('an expired or finished checkout explains itself', async () => {
    const user = userEvent.setup();
    const { value } = services({
      completeSandbox: vi.fn(() => Promise.reject(new ApiFailure('invalid_transition', 409))),
    });
    renderAt(value, `/parent/billing/sandbox/${CHECKOUT}`);
    await user.click(await screen.findByRole('button', { name: '模擬付款失敗' }));
    expect(await screen.findByTestId('sandbox-error')).toHaveTextContent('已結束或逾時');
  });
});
