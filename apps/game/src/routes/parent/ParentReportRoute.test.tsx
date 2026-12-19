import type { ChildReportResponse } from '@learnquest/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { BillingApi } from '@/features/billing/api/billing-api';
import type { ParentAuth } from '@/features/auth/api/auth';
import type { FamilyApi } from '@/features/parent/api/family';
import { ApiFailure } from '@/services/api/client';
import { parentLockStore } from '@/features/parent/model/parent-lock';
import { FakePinApi } from '@/testing/fake-pin-api';
import { ParentReportRoute } from './ParentReportRoute';
import { ParentServicesContext, type ParentServices } from './parent-services';

const CHILD = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';

const REPORT: ChildReportResponse = {
  childId: CHILD,
  from: '2026-11-17T12:00:00.000Z',
  to: '2026-12-17T12:00:00.000Z',
  practice: { sessionsStarted: 3, levelsCompleted: 1, attempts: 8, hintsUsed: 2 },
  skills: [
    {
      skill: 'division_equal_groups',
      status: 'insufficient',
      sample: { size: 3, correct: 3, contexts: 2 },
      firstAttempts: { total: 5, correct: 4, withHints: 2 },
      retries: 3,
      errorTags: { quantity: 0, relation: 2, operation: 0, unknown: 0 },
    },
    {
      skill: 'add_compare',
      status: 'initial_mastery',
      sample: { size: 5, correct: 4, contexts: 2 },
      firstAttempts: { total: 5, correct: 4, withHints: 0 },
      retries: 0,
      errorTags: { quantity: 0, relation: 0, operation: 0, unknown: 0 },
    },
  ],
};

function services(loadReport: ParentServices['loadReport'], signedIn = true): ParentServices {
  const auth: ParentAuth = {
    sendLink: vi.fn(() => Promise.resolve({ ok: true as const })),
    signOut: vi.fn(() => Promise.resolve()),
    currentUserId: () => Promise.resolve(signedIn ? 'parent-1' : null),
    currentEmail: () => Promise.resolve('parent@example.com'),
    accessToken: () => Promise.resolve(signedIn ? 'parent-jwt' : null),
    onChange: () => () => undefined,
  };
  const family = {} as FamilyApi;
  return {
    auth,
    family,
    startChildSession: vi.fn(),
    loadReport,
    billing: {} as BillingApi,
    pins: new FakePinApi('2468'),
  };
}

function renderRoute(value: ParentServices, state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/parent/report/:childId', element: <ParentReportRoute /> },
      { path: '/parent/children', element: <p>children page</p> },
      { path: '/login', element: <p>login page</p> },
    ],
    { initialEntries: [{ pathname: `/parent/report/${CHILD}`, state }] },
  );
  render(
    <ParentServicesContext.Provider value={value}>
      <RouterProvider router={router} />
    </ParentServicesContext.Provider>,
  );
}

describe('ParentReportRoute', () => {
  it('stays behind the parent PIN after child mode and loads nothing (ADR-035)', async () => {
    parentLockStore.lock('parent-1');
    const loadReport = vi.fn(() => Promise.resolve(REPORT));
    renderRoute(services(loadReport), { nickname: '小兔' });
    expect(await screen.findByRole('heading', { name: '請家長輸入 PIN' })).toBeInTheDocument();
    expect(screen.queryByTestId('practice')).not.toBeInTheDocument();
    expect(loadReport).not.toHaveBeenCalled();
    parentLockStore.unlock();
  });

  it('shows practice apart from skill observations, with insufficient data labelled', async () => {
    const loadReport = vi.fn(() => Promise.resolve(REPORT));
    renderRoute(services(loadReport), { nickname: '小兔' });

    expect(await screen.findByRole('heading', { name: '小兔 的學習報告' })).toBeInTheDocument();
    // The parent gate (ADR-035) checks the lock before the report loads.
    expect(within(await screen.findByTestId('practice')).getByText('8 次')).toBeInTheDocument();
    expect(loadReport).toHaveBeenCalledWith(CHILD);

    const [division, compare] = screen.getAllByTestId('skill-card');
    if (!division || !compare) throw new Error('two skill cards expected');
    expect(within(division).getByRole('heading', { name: '除法（平均分配）' })).toBeInTheDocument();
    expect(within(division).getByTestId('skill-status')).toHaveTextContent('資料不足');
    expect(within(division).getByText(/目前 3 題，滿 5 題才會判斷/)).toBeInTheDocument();
    expect(within(division).getByTestId('skill-with-hints')).toHaveTextContent('2 題');
    expect(within(division).getByText(/數量關係 2 次/)).toBeInTheDocument();
    expect(within(compare).getByTestId('skill-status')).toHaveTextContent('初步掌握');
    expect(screen.getByText(/不是正式評量或診斷/)).toBeInTheDocument();
  });

  it('says so when there is no data yet', async () => {
    renderRoute(services(() => Promise.resolve({ ...REPORT, skills: [] })));
    expect(await screen.findByTestId('report-empty')).toHaveTextContent('資料不足');
    expect(screen.getByRole('heading', { name: '學習報告' })).toBeInTheDocument();
  });

  it('shows one neutral message for another family’s child', async () => {
    renderRoute(services(() => Promise.reject(new ApiFailure('forbidden', 403))));
    expect(await screen.findByTestId('report-forbidden')).toBeInTheDocument();
    expect(screen.queryByTestId('skill-card')).not.toBeInTheDocument();
  });

  it('sends a signed-out parent to /login', async () => {
    renderRoute(services(vi.fn(), false));
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('retries after a failure and returns to the parent area', async () => {
    const user = userEvent.setup();
    const loadReport = vi
      .fn<ParentServices['loadReport']>()
      .mockRejectedValueOnce(new ApiFailure('network', 0))
      .mockResolvedValueOnce(REPORT);
    renderRoute(services(loadReport));
    await user.click(await screen.findByRole('button', { name: '重試' }));
    expect(await screen.findAllByTestId('skill-card')).toHaveLength(2);
    await user.click(screen.getByRole('link', { name: '回家長中心' }));
    expect(await screen.findByText('children page')).toBeInTheDocument();
  });
});
