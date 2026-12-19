import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParentAuth } from '@/features/auth/api/auth';
import type { BillingApi } from '@/features/billing/api/billing-api';
import type { FamilyApi } from '@/features/parent/api/family';
import { PARENT_LOCK_KEY, parentLockStore } from '@/features/parent/model/parent-lock';
import { FakePinApi } from '@/testing/fake-pin-api';
import { ParentGate } from './ParentGate';
import type { ParentServices } from './parent-services';

function servicesWith(pins: FakePinApi) {
  const auth: ParentAuth = {
    sendLink: vi.fn(() => Promise.resolve({ ok: true as const })),
    signOut: vi.fn(() => Promise.resolve()),
    currentUserId: () => Promise.resolve('parent-1'),
    currentEmail: () => Promise.resolve('parent@example.com'),
    accessToken: () => Promise.resolve('parent-jwt'),
    onChange: () => () => undefined,
  };
  const services: ParentServices = {
    auth,
    family: {} as FamilyApi,
    startChildSession: vi.fn(),
    loadReport: vi.fn(),
    billing: {} as BillingApi,
    pins,
  };
  return { services, auth };
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
}

function renderGate(services: ParentServices, entry = '/parent/children') {
  const router = createMemoryRouter(
    [
      {
        path: '/parent/children',
        element: (
          <>
            <Where />
            <ParentGate services={services}>
              <p>family page</p>
            </ParentGate>
          </>
        ),
      },
      { path: '/login', element: <p>login page</p> },
    ],
    { initialEntries: [entry] },
  );
  render(<RouterProvider router={router} />);
}

afterEach(() => parentLockStore.unlock());

describe('ParentGate (ADR-035)', () => {
  it('shows the parent area when it is not locked', async () => {
    renderGate(servicesWith(new FakePinApi('2468')).services);
    expect(await screen.findByText('family page')).toBeInTheDocument();
  });

  it('ignores a lock left by another parent on this device', async () => {
    parentLockStore.lock('parent-2');
    renderGate(servicesWith(new FakePinApi('2468')).services);
    expect(await screen.findByText('family page')).toBeInTheDocument();
  });

  it('asks for the PIN after child mode; wrong entries count down, the right one unlocks', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    renderGate(servicesWith(new FakePinApi('2468')).services);
    expect(await screen.findByRole('heading', { name: '請家長輸入 PIN' })).toBeInTheDocument();
    expect(screen.queryByText('family page')).not.toBeInTheDocument();

    // Keyboard only: type and press Enter.
    await user.type(screen.getByLabelText('家長 PIN'), '1111{Enter}');
    expect(await screen.findByTestId('pin-notice')).toHaveTextContent('還可以再試 4 次');
    expect(screen.getByLabelText('家長 PIN')).toHaveValue('');
    await user.type(screen.getByLabelText('家長 PIN'), '12');
    await user.click(screen.getByRole('button', { name: '解鎖' }));
    expect(screen.getByTestId('pin-notice')).toHaveTextContent('4 到 6 位數字');

    await user.clear(screen.getByLabelText('家長 PIN'));
    await user.type(screen.getByLabelText('家長 PIN'), '2468{Enter}');
    expect(await screen.findByText('family page')).toBeInTheDocument();
    expect(localStorage.getItem(PARENT_LOCK_KEY)).toBeNull();
  });

  it('keeps the PIN entry still while a PIN is being checked', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    const pins = new FakePinApi('2468');
    type Incorrect = { outcome: 'incorrect'; remainingAttempts: number };
    let settle: (result: Incorrect) => void = () => undefined;
    const pending = new Promise<Incorrect>((resolve) => (settle = resolve));
    pins.verify = () => pending;
    renderGate(servicesWith(pins).services);
    const input = await screen.findByLabelText('家長 PIN');
    await user.type(input, '1111{Enter}');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: '解鎖' })).toBeDisabled();

    settle({ outcome: 'incorrect', remainingAttempts: 4 });
    expect(await screen.findByTestId('pin-notice')).toHaveTextContent('還可以再試 4 次');
    expect(input).toBeEnabled();
    expect(input).toHaveValue('');
  });

  it('locks the PIN entry after too many wrong PINs', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    renderGate(servicesWith(new FakePinApi('2468')).services);
    const input = await screen.findByLabelText('家長 PIN');
    for (let i = 0; i < 5; i += 1) await user.type(input, '0000{Enter}');
    expect(await screen.findByTestId('pin-notice')).toHaveTextContent('輸入錯誤太多次');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: '解鎖' })).toBeDisabled();
    expect(screen.queryByText('family page')).not.toBeInTheDocument();
  });

  it('"forgot PIN" mails a sign-in link that returns to the reset page', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    const { services, auth } = servicesWith(new FakePinApi('2468'));
    renderGate(services);
    await user.click(await screen.findByRole('button', { name: '忘記 PIN' }));
    expect(await screen.findByText('寄到：pa***@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '寄送登入連結' }));
    expect(await screen.findByTestId('pin-link-sent')).toBeInTheDocument();
    expect(auth.sendLink).toHaveBeenCalledWith(
      'parent@example.com',
      `${window.location.origin}/parent/children?pin=reset`,
    );
  });

  it('the reset page needs a fresh sign-in, then saves the new PIN and unlocks', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    const pins = new FakePinApi('2468');
    renderGate(servicesWith(pins).services, '/parent/children?pin=reset');
    expect(await screen.findByRole('heading', { name: '設定新的家長 PIN' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('家長 PIN'), '1357');
    await user.type(screen.getByLabelText('再輸入一次'), '1357');
    await user.click(screen.getByRole('button', { name: '儲存 PIN' }));
    expect(await screen.findByTestId('pin-reauth')).toHaveTextContent('先用登入連結確認是本人');
    expect(pins.pin).toBe('2468');

    pins.freshSignIn = true;
    await user.click(screen.getByRole('button', { name: '儲存 PIN' }));
    expect(await screen.findByText('family page')).toBeInTheDocument();
    expect(pins.pin).toBe('1357');
    expect(localStorage.getItem(PARENT_LOCK_KEY)).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/parent\/children$/);
  });

  it('signing out from the PIN screen clears the lock and goes to /login', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    const { services, auth } = servicesWith(new FakePinApi('2468'));
    renderGate(services);
    await user.click(await screen.findByRole('button', { name: '登出' }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalled();
    expect(localStorage.getItem(PARENT_LOCK_KEY)).toBeNull();
  });

  it('a locked area without a family PIN asks for a first one', async () => {
    const user = userEvent.setup();
    parentLockStore.lock('parent-1');
    const pins = new FakePinApi(null);
    renderGate(servicesWith(pins).services);
    await user.type(await screen.findByLabelText('家長 PIN'), '2468{Enter}');
    expect(await screen.findByRole('heading', { name: '設定家長 PIN' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('家長 PIN'), '2468');
    await user.type(screen.getByLabelText('再輸入一次'), '2468');
    await user.click(screen.getByRole('button', { name: '儲存 PIN' }));
    expect(await screen.findByText('family page')).toBeInTheDocument();
    expect(pins.pin).toBe('2468');
  });
});
