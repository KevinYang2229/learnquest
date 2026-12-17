import { CONSENT_POLICY_VERSION } from '@learnopia/contracts';
import { expect, test, type Page } from '@playwright/test';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  deleteTestUsers,
  signedInParent,
  supabaseConfigured,
  useSession,
} from './support/supabase';

// Real stack: game E2E build → deployed Edge Function `api` → learnquest DEV database.
const SLUG = `e2e-play-${crypto.randomUUID().slice(0, 8)}`;
const LEVEL = {
  schemaVersion: 1,
  levelId: SLUG,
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
    {
      id: 't2',
      type: 'compare',
      skill: 'compare_quantity',
      prompt: '哪一籃比較多？',
      objects: 8,
      targets: 2,
      groups: [3, 5],
      pick: 'more',
      hints: ['一個一個數數看'],
    },
  ],
};
const SCORING = {
  levelId: SLUG,
  rules: { t1: { expectedCounts: [4, 4, 4] }, t2: { expectedIndex: 1 } },
};

let levelUuid = '';
let versionId = '';

async function distribute(page: Page, counts: readonly number[]) {
  for (const [index, times] of counts.entries()) {
    for (let i = 0; i < times; i += 1) {
      await page.getByRole('button', { name: `放一個到第 ${index + 1} 籃` }).click();
    }
  }
  await page.getByTestId('submit-answer').click();
}

async function solveBoth(page: Page) {
  await expect(page.getByTestId('play-progress')).toHaveText('第 1 / 2 題');
  await distribute(page, [4, 4, 4]);
  await expect(page.getByTestId('feedback')).toContainText('答對了');
  await page.getByTestId('next-task').click();
  await expect(page.getByTestId('play-progress')).toHaveText('第 2 / 2 題');
  await page.getByTestId('group-option-1').click();
  await page.getByTestId('submit-answer').click();
  await expect(page.getByTestId('feedback')).toContainText('答對了');
  await page.getByRole('button', { name: '看看成果' }).click();
}

test.describe('T08 child mode: map, progress and rewards (DEV Supabase + Edge API)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');

  test.beforeAll(async () => {
    const admin = adminClient();
    const level = await admin
      .from('levels')
      .insert({ slug: SLUG, grade: 3, access_tier: 'free' })
      .select('id')
      .single();
    if (level.error) throw level.error;
    levelUuid = level.data.id;
    const version = await admin
      .from('level_versions')
      .insert({
        level_id: levelUuid,
        version: 1,
        status: 'published',
        public_payload: LEVEL,
        private_scoring: SCORING,
        published_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (version.error) throw version.error;
    versionId = version.data.id;
    const current = await admin
      .from('levels')
      .update({ current_version_id: versionId })
      .eq('id', levelUuid);
    if (current.error) throw current.error;
  });

  test.afterAll(async () => {
    await deleteTestUsers(); // families → children → sessions → attempts, hints, rewards
    const admin = adminClient();
    if (levelUuid) {
      await admin.from('levels').update({ current_version_id: null }).eq('id', levelUuid);
      if (versionId) await admin.from('level_versions').delete().eq('id', versionId);
      await admin.from('levels').delete().eq('id', levelUuid);
    }
  });

  test('map → level → leave and resume → first reward → replay earns nothing', async ({ page }) => {
    test.setTimeout(90_000);
    const parent = await signedInParent('play');
    const consent = await parent.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    if (consent.error) throw consent.error;
    const family = await parent.db.from('families').select('id').single();
    if (family.error) throw family.error;
    const child = await parent.db
      .from('children')
      .insert({ family_id: family.data.id, nickname: '小兔', grade: 3 })
      .select('id')
      .single();
    if (child.error) throw child.error;

    // Parent area → child mode (short-lived child token from the Edge API).
    await useSession(page, parent.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('button', { name: '讓 小兔 開始遊玩' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}play/map`);
    await expect(page.getByTestId('player-name')).toHaveText('小兔 的冒險');
    await expect(page.getByTestId('total-stars')).toHaveText('⭐ 我的星星：0');
    const card = page.getByTestId(`map-level-${SLUG}`);
    await expect(card).toContainText('還沒完成');

    // First visit: a wrong answer, then solve task 1 and leave for the map.
    await card.click();
    await page.getByRole('button', { name: '開始冒險' }).click();
    await distribute(page, [5, 4, 3]);
    await expect(page.getByTestId('feedback')).toContainText('↻');
    await page.getByRole('button', { name: '提示' }).click();
    await expect(page.getByTestId('hints')).toContainText('每個籃子要一樣多');
    await page.getByRole('button', { name: '從第 1 籃拿出一個' }).click();
    await page.getByRole('button', { name: '放一個到第 3 籃' }).click();
    await page.getByTestId('submit-answer').click();
    await expect(page.getByTestId('feedback')).toContainText('答對了');
    await page.getByRole('button', { name: '回地圖' }).click();
    await expect(card).toContainText('還沒完成');

    // Coming back resumes at task 2 (server-recorded progress).
    await card.click();
    await expect(page.getByRole('heading', { name: '歡迎回來！' })).toBeVisible();
    await expect(page.getByText('從第 2 題繼續')).toBeVisible();
    await page.getByRole('button', { name: '繼續冒險' }).click();
    await expect(page.getByTestId('play-progress')).toHaveText('第 2 / 2 題');
    await page.getByTestId('group-option-1').click();
    await page.getByTestId('submit-answer').click();
    await expect(page.getByTestId('feedback')).toContainText('答對了');
    await page.getByRole('button', { name: '看看成果' }).click();

    await expect(page).toHaveURL(`${GAME_E2E_URL}play/result`);
    await expect(page.getByTestId('stars-awarded')).toHaveText('第一次完成，得到 ⭐ 10 顆星！');
    await expect(page.getByTestId('result-total')).toHaveText('我的星星：10');

    // Replay: a new session, completed again, but no second reward (T08 acceptance).
    await page.getByRole('button', { name: '再玩一次' }).click();
    await expect(page.getByRole('heading', { name: '準備好了嗎？' })).toBeVisible();
    await page.getByRole('button', { name: '開始冒險' }).click();
    await solveBoth(page);
    await expect(page.getByTestId('replay-note')).toBeVisible();
    await expect(page.getByTestId('result-total')).toHaveText('我的星星：10');

    await page.getByRole('button', { name: '回地圖' }).click();
    await expect(card).toContainText('已完成 · ⭐ 10');
    await expect(page.getByTestId('total-stars')).toHaveText('⭐ 我的星星：10');

    const ledger = await adminClient()
      .from('reward_ledger')
      .select('amount, reason')
      .eq('child_id', child.data.id);
    expect(ledger.data).toEqual([{ amount: 10, reason: 'first_completion' }]);
    const sessions = await adminClient()
      .from('sessions')
      .select('status')
      .eq('child_id', child.data.id);
    expect(sessions.data?.map((s) => s.status)).toEqual(['completed', 'completed']);

    // Leaving child mode drops the token: /play needs the parent area again.
    await page.getByRole('button', { name: '離開兒童模式' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
    await page.goto(`${GAME_E2E_URL}play/map`);
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
  });

  test('without a child token, /play goes back to the parent area', async ({ page }) => {
    await page.goto(`${GAME_E2E_URL}play/level/${SLUG}`);
    await expect(page).not.toHaveURL(/\/play\//);
  });
});
