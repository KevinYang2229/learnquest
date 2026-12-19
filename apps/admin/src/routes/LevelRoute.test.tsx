import type { AdminLevelDetailResponse, StaffRole } from '@learnquest/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { fakeServices, LEVEL_ID, summary, version, VERSION_ID } from '@/testing/fake-services';
import { AdminServicesContext } from './admin-services';
import { LevelRoute } from './LevelRoute';

function renderRoute(options: { roles?: StaffRole[]; detail?: AdminLevelDetailResponse }) {
  const fake = fakeServices(options);
  const router = createMemoryRouter(
    [
      { path: '/admin/levels/:levelId', element: <LevelRoute /> },
      { path: '/admin/levels', element: <p>levels page</p> },
    ],
    { initialEntries: [`/admin/levels/${LEVEL_ID}`] },
  );
  render(
    <AdminServicesContext.Provider value={fake.services}>
      <RouterProvider router={router} />
    </AdminServicesContext.Provider>,
  );
  return fake;
}

describe('LevelRoute review', () => {
  it('a reviewer publishes only after confirming every release check', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({ roles: ['reviewer'] });
    const card = await screen.findByTestId('version-1');
    expect(within(card).getByTestId('content-preview')).toHaveTextContent(
      '把12顆水果平均放進3個籃子',
    );
    const publish = within(card).getByRole('button', { name: '核准並發布' });
    expect(publish).toBeDisabled();
    await user.click(within(card).getByLabelText(/教師已確認/));
    await user.click(within(card).getByLabelText(/素材授權/));
    expect(publish).toBeDisabled();
    await user.click(within(card).getByLabelText(/實機試玩/));
    await user.click(publish);
    expect(api.publish).toHaveBeenCalledWith(LEVEL_ID, VERSION_ID);
    expect(api.getLevel).toHaveBeenCalledTimes(2);
  });

  it('the author of a version in review sees no review controls', async () => {
    renderRoute({
      roles: ['editor', 'reviewer'],
      detail: { level: summary, versions: [version({ authoredByMe: true })] },
    });
    const card = await screen.findByTestId('version-1');
    expect(within(card).getByTestId('same-author')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: '核准並發布' })).not.toBeInTheDocument();
  });

  it('a rejection needs a note', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({ roles: ['reviewer'] });
    const card = await screen.findByTestId('version-1');
    const reject = within(card).getByRole('button', { name: '退回修改' });
    expect(reject).toBeDisabled();
    await user.type(within(card).getByLabelText('退回意見（給作者）'), '提示太直接');
    await user.click(reject);
    expect(api.reject).toHaveBeenCalledWith(VERSION_ID, '提示太直接');
  });

  it('editors cannot review: no publish controls for an editor', async () => {
    renderRoute({ roles: ['editor'] });
    const card = await screen.findByTestId('version-1');
    expect(within(card).queryByRole('button', { name: '核准並發布' })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '以此版本建立新草稿' })).toBeInTheDocument();
  });
});

describe('LevelRoute drafts', () => {
  const draft = version({
    status: 'draft',
    authoredByMe: true,
    reviewNote: '請改提示',
    submittedAt: null,
  });

  it('the author edits and submits their draft and sees the reviewer note', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({
      roles: ['editor'],
      detail: { level: { ...summary, inReview: 0, drafts: 1 }, versions: [draft] },
    });
    const card = await screen.findByTestId('version-1');
    expect(within(card).getByTestId('review-note')).toHaveTextContent('請改提示');
    await user.click(within(card).getByRole('button', { name: '送出審核' }));
    expect(api.submit).toHaveBeenCalledWith(VERSION_ID);
  });

  it('invalid content shows the validation issues and is never sent', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({
      roles: ['editor'],
      detail: { level: { ...summary, inReview: 0, drafts: 1 }, versions: [draft] },
    });
    await user.click(await screen.findByRole('button', { name: '編輯草稿' }));
    const scoring = screen.getByLabelText(/判分規則/);
    await user.clear(scoring);
    await user.click(scoring);
    await user.paste('{"levelId":"equal-groups-01","rules":{"t1":{"expectedCounts":[5,4,4]}}}');
    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(screen.getByTestId('draft-issues')).toHaveTextContent('rules.t1.expectedCounts');
    expect(api.saveDraft).not.toHaveBeenCalled();

    await user.clear(scoring);
    await user.click(scoring);
    await user.paste('{"levelId":"equal-groups-01","rules":{"t1":{"expectedCounts":[4,4,4]}}}');
    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(api.saveDraft).toHaveBeenCalledWith(LEVEL_ID, {
      versionId: VERSION_ID,
      publicPayload: draft.publicPayload,
      privateScoring: draft.privateScoring,
    });
  });

  it('a level without versions starts from an empty skeleton', async () => {
    const user = userEvent.setup();
    renderRoute({ roles: ['editor'], detail: { level: summary, versions: [] } });
    expect(await screen.findByTestId('versions-empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '新增草稿' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>(/教材內容/).value).toContain(
      '"levelId": "equal-groups-01"',
    );
  });
});

describe('LevelRoute settings (ADR-036)', () => {
  it('an editor changes the access tier; the grade is locked once a version is in review', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({ roles: ['editor'] });
    const form = await screen.findByTestId('level-settings');
    const grade2 = within(form).getByRole('radio', { name: '小二' });
    expect(grade2).toBeDisabled();
    expect(form).toHaveTextContent('年級不能再改');
    const save = within(form).getByRole('button', { name: '儲存設定' });
    expect(save).toBeDisabled();

    await user.selectOptions(within(form).getByLabelText('方案'), 'premium');
    await user.click(save);
    expect(api.updateSettings).toHaveBeenCalledWith(LEVEL_ID, { grade: 3, accessTier: 'premium' });
    expect(api.getLevel).toHaveBeenCalledTimes(2);
  });

  it('with drafts only, the grade can change; a failure is reported', async () => {
    const user = userEvent.setup();
    const detail: AdminLevelDetailResponse = {
      level: { ...summary, inReview: 0, drafts: 1 },
      versions: [version({ status: 'draft', submittedAt: null, authoredByMe: true })],
    };
    const { api } = renderRoute({ roles: ['editor'], detail });
    const form = await screen.findByTestId('level-settings');
    api.updateSettings.mockRejectedValueOnce(new Error('offline'));
    await user.click(within(form).getByRole('radio', { name: '小二' }));
    await user.click(within(form).getByRole('button', { name: '儲存設定' }));
    expect(api.updateSettings).toHaveBeenCalledWith(LEVEL_ID, { grade: 2, accessTier: 'free' });
    expect(await within(form).findByRole('status')).toHaveTextContent('無法儲存');
  });

  it('reviewers do not see the settings', async () => {
    renderRoute({ roles: ['reviewer'] });
    await screen.findByTestId('version-1');
    expect(screen.queryByTestId('level-settings')).not.toBeInTheDocument();
  });
});
