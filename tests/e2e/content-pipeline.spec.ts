import { CONSENT_POLICY_VERSION } from '@learnquest/contracts';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { deleteLevels, grantStaff } from '../support/content-admin';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  presetParentPin,
  signedInParent,
  supabaseConfigured,
  useSession,
  unlockParentArea,
  type SignedInParent,
} from './support/supabase';

// The whole content pipeline on the real stack: admin app (:4174) → deployed Edge API → DEV
// database → game E2E build → child mode. What the reviewer approves is what the child plays.
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });
const ADMIN_URL = 'http://localhost:4174';
const tag = crypto.randomUUID().slice(0, 8);
const SLUG = `e2e-pipeline-${tag}`;
// Two tasks and a hint with a unique mark: the child's screen can only show them if the game
// played this exact published version.
const HINT = `後台發布的提示 ${tag}`;
const CONTENT = {
  schemaVersion: 1,
  levelId: SLUG,
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把12顆蘋果平均放進4個籃子',
      objects: 12,
      targets: 4,
      hints: [HINT],
    },
    {
      id: 't2',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把6顆蘋果平均放進2個籃子',
      objects: 6,
      targets: 2,
      hints: ['每個籃子要一樣多'],
    },
  ],
};

let editor: SignedInParent;
let reviewer: SignedInParent;

async function pageAs(browser: Browser, who: SignedInParent): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await useSession(page, who.session);
  return page;
}

// Child credentials live in memory only, so a reload drops them: go back the way a family does
// (parent area, PIN unlock, start child mode) to see the map as the server now serves it.
async function reopenMap(play: Page): Promise<void> {
  await play.goto(`${GAME_E2E_URL}parent/children`);
  await unlockParentArea(play);
  await play.getByRole('button', { name: '讓 小星 開始遊玩' }).click();
  await expect(play).toHaveURL(`${GAME_E2E_URL}play/map`);
  await expect(play.getByTestId('player-name')).toBeVisible();
}

async function levelId(): Promise<string | null> {
  const { data } = await adminClient().from('levels').select('id').eq('slug', SLUG).maybeSingle();
  return data?.id ?? null;
}

test.describe('content pipeline: admin → review → DEV database → child plays it', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');

  test.beforeAll(async () => {
    editor = await signedInParent('pipeline-editor');
    reviewer = await signedInParent('pipeline-reviewer');
    await grantStaff(adminClient(), {
      authorId: editor.session.user.id,
      reviewerId: reviewer.session.user.id,
    });
  });

  test.afterAll(async () => {
    const id = await levelId();
    await deleteTestUsers();
    if (id) await deleteLevels(adminClient(), [id]);
  });

  test('the published version is what the child plays; tier and archive reach the map', async ({
    browser,
  }) => {
    test.setTimeout(150_000);

    // 1. Editor: create the level, draft, submit (admin app).
    const edit = await pageAs(browser, editor);
    await edit.goto(`${ADMIN_URL}/admin/levels`);
    await edit.getByLabel(/關卡代號/).fill(SLUG);
    await edit.getByRole('button', { name: '建立關卡' }).click();
    await expect(edit.getByTestId('versions-empty')).toBeVisible();
    // Written with the task form (ADR-038): the author never sees JSON or scoring rules.
    await edit.getByRole('button', { name: '新增草稿' }).click();
    for (const [index, task] of CONTENT.tasks.entries()) {
      await edit.getByRole('button', { name: '新增一題' }).click();
      const form = edit.getByRole('group', { name: `第 ${index + 1} 題` });
      await form.getByLabel(/題目/).fill(task.prompt);
      await form.getByLabel('物品數量').fill(String(task.objects));
      await form.getByLabel('籃子數').fill(String(task.targets));
      await form.getByLabel(/提示/).fill(task.hints.join('\n'));
    }
    await edit.getByRole('button', { name: '儲存草稿' }).click();
    const card = edit.getByTestId('version-1');
    await card.getByRole('button', { name: '送出審核' }).click();
    await expect(card.getByTestId('version-status')).toHaveText('審核中');

    // 2. Another reviewer approves exactly what the preview shows.
    const review = await pageAs(browser, reviewer);
    await review.goto(edit.url());
    const reviewCard = review.getByTestId('version-1');
    await expect(reviewCard.getByTestId('content-preview')).toContainText(HINT);
    await reviewCard.getByLabel(/教師已確認/).check();
    await reviewCard.getByLabel(/素材授權/).check();
    await reviewCard.getByLabel(/實機試玩/).check();
    await reviewCard.getByRole('button', { name: '核准並發布' }).click();
    await expect(review.getByTestId('level-summary')).toContainText('上線中：第 1 版');

    // 3. A family: the child's map lists the level; playing it serves the published content.
    const parent = await signedInParent('pipeline-parent');
    const consent = await parent.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    if (consent.error) throw consent.error;
    await presetParentPin(consent.data);
    const child = await parent.db
      .from('children')
      .insert({ family_id: consent.data, nickname: '小星', grade: 3 })
      .select('id')
      .single();
    if (child.error) throw child.error;
    const play = await pageAs(browser, parent);
    await play.goto(`${GAME_E2E_URL}parent/children`);
    await play.getByRole('button', { name: '讓 小星 開始遊玩' }).click();
    await expect(play).toHaveURL(`${GAME_E2E_URL}play/map`);
    const mapCard = play.getByTestId(`map-level-${SLUG}`);
    await expect(mapCard).toBeEnabled();
    await mapCard.click();
    await play.getByRole('button', { name: '開始冒險' }).click();
    await expect(play.getByTestId('play-progress')).toHaveText('第 1 / 2 題');
    // Four baskets (targets: 4) and the reviewer-approved hint.
    await expect(play.getByRole('button', { name: '放一個到第 4 籃' })).toBeVisible();
    await play.getByRole('button', { name: '提示', exact: true }).click();
    await expect(play.getByTestId('hints')).toContainText(HINT);
    await play.getByRole('button', { name: '知道了' }).click();

    // 4. Editor moves it behind the subscription: the map locks it.
    await edit.reload();
    const settings = edit.getByTestId('level-settings');
    await expect(settings.getByRole('radio', { name: '小二' })).toBeDisabled();
    await settings.getByLabel('方案').selectOption('premium');
    await settings.getByRole('button', { name: '儲存設定' }).click();
    await expect(edit.getByTestId('level-summary')).toContainText('訂閱');
    await reopenMap(play);
    await expect(play.getByTestId(`map-level-${SLUG}`)).toBeDisabled();
    await expect(play.getByTestId(`map-level-${SLUG}`)).toContainText('需要家長開通');

    // 5. Reviewer archives it: it leaves the map.
    await review.reload();
    await review
      .getByTestId('version-1')
      .getByRole('button', { name: '封存（從地圖下架）' })
      .click();
    await expect(review.getByTestId('version-1').getByTestId('version-status')).toHaveText(
      '已封存',
    );
    await reopenMap(play);
    await expect(play.getByTestId(`map-level-${SLUG}`)).toHaveCount(0);
  });
});
