import { CONSENT_POLICY_VERSION, childSessionResponseSchema } from '@learnquest/contracts';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { deleteLevels, grantStaff, publishVersion } from '../support/content-admin';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  presetParentPin,
  signedInParent,
  supabaseConfigured,
  useSession,
} from './support/supabase';

// Real stack: game E2E build → deployed Edge Function `api` → learnquest DEV database.
// Every step waits on the Edge API, so all assertions get the backend timeout.
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });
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
    // Content goes live only through review (T10): author drafts, another reviewer publishes.
    const author = await signedInParent('author');
    const reviewer = await signedInParent('reviewer');
    const staff = { authorId: author.session.user.id, reviewerId: reviewer.session.user.id };
    await grantStaff(admin, staff);
    await publishVersion(admin, staff, levelUuid, LEVEL, SCORING);
  });

  test.afterAll(async () => {
    await deleteTestUsers(); // families → children → sessions → attempts, hints, rewards
    await deleteLevels(adminClient(), [levelUuid]);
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
    await presetParentPin(family.data.id); // ADR-035: child mode needs a family PIN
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
    // ADR-033: the hint button is in the top row (no scrolling) and hints open in a dialog.
    const hint = page.getByRole('button', { name: '提示', exact: true });
    await expect(hint).toBeInViewport({ ratio: 1 });
    await hint.click();
    await expect(page.getByRole('dialog', { name: '提示' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('hints')).toContainText('每個籃子要一樣多');
    await page.getByRole('button', { name: '知道了' }).click();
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

    // Leaving child mode drops the token: /play needs the parent area again, which is locked
    // behind the family PIN (ADR-035).
    await page.getByRole('button', { name: '離開兒童模式' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
    await expect(page.getByTestId('pin-unlock')).toBeVisible();
    await page.goto(`${GAME_E2E_URL}play/map`);
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
    await expect(page.getByTestId('pin-unlock')).toBeVisible();
  });

  test('the child token is renewed in the background and used for the next request (ADR-028)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const parent = await signedInParent('renew');
    const consent = await parent.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    if (consent.error) throw consent.error;
    const family = await parent.db.from('families').select('id').single();
    if (family.error) throw family.error;
    await presetParentPin(family.data.id); // ADR-035: child mode needs a family PIN
    const child = await parent.db
      .from('children')
      .insert({ family_id: family.data.id, nickname: '小熊', grade: 3 })
      .select('id')
      .single();
    if (child.error) throw child.error;

    // The page clock runs normally; fastForward jumps it to just before the 15-minute expiry.
    await page.clock.install();
    await useSession(page, parent.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);
    const issued = page.waitForResponse(
      (r) => r.url().endsWith('/child-sessions') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '讓 小熊 開始遊玩' }).click();
    const first = childSessionResponseSchema.parse(await (await issued).json());
    await expect(page).toHaveURL(`${GAME_E2E_URL}play/map`);
    // Tokens carry whole-second iat/exp: let a real second pass so the renewed token differs.
    await new Promise((resolve) => setTimeout(resolve, 1_100));

    const renewed = page.waitForResponse(
      (r) => r.url().endsWith('/child-sessions') && r.request().method() === 'POST',
    );
    await page.clock.fastForward('13:30');
    const response = await renewed;
    expect(response.status()).toBe(200);
    const second = childSessionResponseSchema.parse(await response.json());
    expect(second.scopedToken).not.toBe(first.scopedToken);

    // Still in child mode, and the next call carries the renewed token.
    await expect(page).toHaveURL(`${GAME_E2E_URL}play/map`);
    const next = page.waitForRequest((r) => r.url().endsWith('/sessions') && r.method() === 'POST');
    await page.getByTestId(`map-level-${SLUG}`).click();
    expect((await next).headers()['authorization']).toBe(`Bearer ${second.scopedToken}`);
    await expect(page.getByRole('button', { name: '開始冒險' })).toBeVisible();
  });

  test('without a child token, /play goes back to the parent area', async ({ page }) => {
    await page.goto(`${GAME_E2E_URL}play/level/${SLUG}`);
    await expect(page).not.toHaveURL(/\/play\//);
  });
});
