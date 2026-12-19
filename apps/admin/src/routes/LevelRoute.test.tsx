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

  it('invalid JSON content shows the validation issues and is never sent', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({
      roles: ['editor'],
      detail: { level: { ...summary, inReview: 0, drafts: 1 }, versions: [draft] },
    });
    await user.click(await screen.findByRole('button', { name: '編輯草稿' }));
    await user.click(screen.getByRole('button', { name: '改用 JSON 編輯' }));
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

  it('a level without versions starts an empty form; JSON shows the level skeleton', async () => {
    const user = userEvent.setup();
    renderRoute({ roles: ['editor'], detail: { level: summary, versions: [] } });
    expect(await screen.findByTestId('versions-empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '新增草稿' }));
    expect(screen.getByText('還沒有題目，請按「新增一題」。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(screen.getByTestId('draft-issues')).toHaveTextContent('至少要有一題。');
    await user.click(screen.getByRole('button', { name: '改用 JSON 編輯' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>(/教材內容/).value).toContain(
      '"levelId": "equal-groups-01"',
    );
  });

  it('an author writes a level with the form; answers are derived and saved as contract JSON (ADR-038)', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({ roles: ['editor'], detail: { level: summary, versions: [] } });
    await user.click(await screen.findByRole('button', { name: '新增草稿' }));

    await user.click(screen.getByRole('button', { name: '新增一題' }));
    const first = screen.getByRole('group', { name: '第 1 題' });
    await user.type(within(first).getByLabelText(/題目/), '把12顆蘋果平均放進3個籃子');
    await user.type(within(first).getByLabelText('物品數量'), '12');
    await user.type(within(first).getByLabelText('籃子數'), '3');
    await user.type(within(first).getByLabelText(/提示/), '先一籃放一顆{Enter}每籃要一樣多');
    expect(within(first).getByTestId('task-answer')).toHaveTextContent('每籃依序 4, 4, 4 個');

    await user.click(screen.getByRole('button', { name: '新增一題' }));
    const second = screen.getByRole('group', { name: '第 2 題' });
    await user.selectOptions(within(second).getByLabelText('題型'), '比較多少');
    await user.type(within(second).getByLabelText(/題目/), '哪一籃最少？');
    await user.type(within(second).getByLabelText(/各組數量/), '6, 2, 9');
    await user.click(within(second).getByRole('radio', { name: '最少的一組' }));
    expect(within(second).getByTestId('task-answer')).toHaveTextContent('第 2 組（2 個）');

    await user.click(screen.getByRole('button', { name: '第 2 題上移' }));
    expect(
      within(screen.getByRole('group', { name: '第 1 題' })).getByLabelText(/題目/),
    ).toHaveValue('哪一籃最少？');

    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(api.saveDraft).toHaveBeenCalledWith(LEVEL_ID, {
      publicPayload: {
        schemaVersion: 1,
        levelId: 'equal-groups-01',
        grade: 3,
        tasks: [
          {
            id: 't2',
            type: 'compare',
            skill: 'division_equal_groups',
            prompt: '哪一籃最少？',
            objects: 17,
            targets: 3,
            groups: [6, 2, 9],
            pick: 'fewer',
            hints: [],
          },
          {
            id: 't1',
            type: 'distribute',
            skill: 'division_equal_groups',
            prompt: '把12顆蘋果平均放進3個籃子',
            objects: 12,
            targets: 3,
            hints: ['先一籃放一顆', '每籃要一樣多'],
          },
        ],
      },
      privateScoring: {
        levelId: 'equal-groups-01',
        rules: { t2: { expectedIndex: 1 }, t1: { expectedCounts: [4, 4, 4] } },
      },
    });
  });

  it('form issues name the task in plain words; an existing draft opens in the form', async () => {
    const user = userEvent.setup();
    const { api } = renderRoute({
      roles: ['editor'],
      detail: { level: { ...summary, inReview: 0, drafts: 1 }, versions: [draft] },
    });
    await user.click(await screen.findByRole('button', { name: '編輯草稿' }));
    const first = screen.getByRole('group', { name: '第 1 題' });
    expect(within(first).getByLabelText(/題目/)).toHaveValue('把12顆水果平均放進3個籃子');
    const baskets = within(first).getByLabelText('籃子數');
    await user.clear(baskets);
    await user.type(baskets, '5');
    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(screen.getByTestId('draft-issues')).toHaveTextContent('第 1 題：12 個不能平均分成 5 籃');
    // Invalid form content cannot be turned into JSON either.
    await user.click(screen.getByRole('button', { name: '改用 JSON 編輯' }));
    expect(screen.queryByLabelText(/判分規則/)).not.toBeInTheDocument();
    expect(api.saveDraft).not.toHaveBeenCalled();

    await user.click(within(first).getByRole('checkbox', { name: '答案不是平均分' }));
    const counts = within(first).getByLabelText(/每籃答案/);
    expect(counts).toHaveValue('4, 4, 4');
    await user.clear(counts);
    await user.type(counts, '2, 2, 2, 3, 3');
    await user.click(screen.getByRole('button', { name: '改用 JSON 編輯' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>(/判分規則/).value).toContain(
      '"expectedCounts"',
    );
    await user.click(screen.getByRole('button', { name: '改用表單編輯' }));
    await user.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(api.saveDraft).toHaveBeenCalledWith(LEVEL_ID, {
      versionId: VERSION_ID,
      publicPayload: expect.objectContaining({
        tasks: [expect.objectContaining({ objects: 12, targets: 5 })],
      }) as unknown,
      privateScoring: {
        levelId: 'equal-groups-01',
        rules: { t1: { expectedCounts: [2, 2, 2, 3, 3] } },
      },
    });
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
