import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { deleteLevels, grantStaff } from '../support/content-admin';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  signedInParent,
  supabaseConfigured,
  useSession,
  type SignedInParent,
} from './support/supabase';

// Every step waits on the deployed Edge API / dev database (slow from CI runners).
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });

// Real stack: admin production build (:4174) → deployed Edge Function `api` → DEV database.
const ADMIN_URL = 'http://localhost:4174';
const SLUG = `e2e-admin-${crypto.randomUUID().slice(0, 8)}`;
const CONTENT = {
  schemaVersion: 1,
  levelId: SLUG,
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把12顆蘋果平均放進3個籃子',
      objects: 12,
      targets: 3,
      hints: ['每個籃子要一樣多'],
    },
  ],
};
const SCORING = { levelId: SLUG, rules: { t1: { expectedCounts: [4, 4, 4] } } };

let author: SignedInParent;
let reviewer: SignedInParent;

async function pageAs(browser: Browser, who: SignedInParent): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await useSession(page, who.session);
  return page;
}

async function levelRow() {
  const { data, error } = await adminClient()
    .from('levels')
    .select('id, current_version_id')
    .eq('slug', SLUG)
    .maybeSingle();
  if (error) throw error;
  return data;
}

test.describe('T10 content review (admin app + DEV Supabase + Edge API)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    author = await signedInParent('editor');
    reviewer = await signedInParent('reviewer');
    await grantStaff(adminClient(), {
      authorId: author.session.user.id,
      reviewerId: reviewer.session.user.id,
    });
  });

  test.afterAll(async () => {
    const level = await levelRow();
    await deleteTestUsers();
    if (level) await deleteLevels(adminClient(), [level.id]);
  });

  test('a signed-in account without a staff role has no access', async ({ browser }) => {
    const parent = await signedInParent('not-staff');
    const page = await pageAs(browser, parent);
    await page.goto(`${ADMIN_URL}/admin/levels`);
    await expect(page.getByTestId('not-staff')).toBeVisible();
  });

  test('editor drafts and submits; only another reviewer can publish', async ({ browser }) => {
    // Two pages, the deployed API and 24 answers in the canvas game: on CI's software renderer each
    // answer redraws the scene (about 1–1.5 s), which left 60 s with no margin.
    test.setTimeout(150_000);
    const editor = await pageAs(browser, author);
    await editor.goto(`${ADMIN_URL}/admin/levels`);
    await expect(editor.getByTestId('staff-roles')).toHaveText('你的角色：編輯');
    await editor.getByLabel(/關卡代號/).fill(SLUG);
    await editor.getByRole('button', { name: '建立關卡' }).click();
    await expect(editor.getByTestId('versions-empty')).toBeVisible();

    await editor.getByRole('button', { name: '新增草稿' }).click();
    await editor.getByRole('button', { name: '改用 JSON 編輯' }).click();
    // Broken scoring first: the editor shows the validation issue and nothing is saved.
    await editor.getByLabel(/教材內容/).fill(JSON.stringify(CONTENT));
    await editor
      .getByLabel(/判分規則/)
      .fill(JSON.stringify({ ...SCORING, rules: { t1: { expectedCounts: [5, 4, 4] } } }));
    await editor.getByRole('button', { name: '儲存草稿' }).click();
    await expect(editor.getByTestId('draft-issues')).toContainText('：');
    await editor.getByLabel(/判分規則/).fill(JSON.stringify(SCORING));
    await editor.getByRole('button', { name: '儲存草稿' }).click();

    const card = editor.getByTestId('version-1');
    await expect(card.getByTestId('version-status')).toHaveText('草稿');
    await card.getByRole('button', { name: '送出審核' }).click();
    await expect(card.getByTestId('version-status')).toHaveText('審核中');
    await expect(card.getByRole('button', { name: '核准並發布' })).toHaveCount(0);
    expect((await levelRow())?.current_version_id).toBeNull();

    const review = await pageAs(browser, reviewer);
    await review.goto(editor.url());
    const reviewCard = review.getByTestId('version-1');
    await expect(reviewCard.getByTestId('content-preview')).toContainText(
      '把12顆蘋果平均放進3個籃子',
    );
    await expect(card.getByRole('button', { name: '遊戲試玩' })).toHaveCount(0);
    const childRequests: string[] = [];
    review.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/v1\/(child-sessions|sessions|levels)(\/|$)/.test(path)) childRequests.push(path);
    });
    await reviewCard.getByRole('button', { name: '遊戲試玩' }).click();
    const game = review.frameLocator('iframe[title="關卡試玩"]');
    await game.getByRole('button', { name: '開始冒險' }).click();
    await expect(game.getByTestId('game-stage').locator('canvas')).toBeVisible();
    await game.getByRole('button', { name: '提示', exact: true }).click();
    await expect(game.getByRole('dialog')).toContainText('每個籃子要一樣多');
    await game.getByRole('button', { name: '知道了' }).click();
    const answer = async (counts: number[]) => {
      for (const [i, count] of counts.entries()) {
        for (let n = 0; n < count; n++)
          await game.getByRole('button', { name: `放一個到第 ${i + 1} 籃` }).press('Enter');
      }
      await game.getByTestId('submit-answer').click();
    };
    await answer([3, 4, 5]);
    await expect(game.getByTestId('feedback')).toContainText('↻');
    await game.getByRole('button', { name: '重新開始' }).click();
    await answer([4, 4, 4]);
    await expect(game.getByTestId('feedback')).toContainText('答對了');
    await game.getByTestId('next-task').click();
    await expect(game.getByText('試玩完成', { exact: true })).toBeVisible();
    await game.getByRole('button', { name: '返回審核' }).click();
    await expect(review.getByRole('dialog')).toHaveCount(0);
    expect(childRequests).toEqual([]);
    expect((await levelRow())?.current_version_id).toBeNull();
    const publish = reviewCard.getByRole('button', { name: '核准並發布' });
    await expect(publish).toBeDisabled();
    await reviewCard.getByLabel(/教師已確認/).check();
    await reviewCard.getByLabel(/素材授權/).check();
    await reviewCard.getByLabel(/實機試玩/).check();
    await publish.click();
    await expect(reviewCard.getByTestId('version-status')).toHaveText('已發布');
    await expect(review.getByTestId('level-summary')).toContainText('上線中：第 1 版');
    expect((await levelRow())?.current_version_id).not.toBeNull();

    // Archiving takes the level off the game map again.
    await reviewCard.getByRole('button', { name: '封存（從地圖下架）' }).click();
    await expect(reviewCard.getByTestId('version-status')).toHaveText('已封存');
    expect((await levelRow())?.current_version_id).toBeNull();
  });

  test('signed-out visitors land on the staff sign-in page', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/`);
    await expect(page).toHaveURL(`${ADMIN_URL}/admin/login`);
    await expect(page.getByLabel('工作人員電子信箱')).toBeVisible();
  });
});
