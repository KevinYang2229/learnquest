import { CONSENT_POLICY_VERSION } from '@learnquest/contracts';
import { expect as baseExpect, test } from '@playwright/test';
import { deleteLevels, grantStaff, publishVersion } from '../support/content-admin';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  presetParentPin,
  signedInParent,
  supabaseConfigured,
  unlockParentArea,
  useSession,
  type SignedInParent,
} from './support/supabase';

// Every step waits on the deployed Edge API / dev database (slow from CI runners).
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });

// Real stack: game E2E build → deployed Edge Function `api` (sandbox provider) → DEV database.
// Nothing is charged: the sandbox provider has no card data and no external account.
const SLUG = `e2e-premium-${crypto.randomUUID().slice(0, 8)}`;
const LEVEL = {
  schemaVersion: 1,
  levelId: SLUG,
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把6顆蘋果平均放進2個籃子',
      objects: 6,
      targets: 2,
      hints: ['一樣多'],
    },
  ],
};
const SCORING = { levelId: SLUG, rules: { t1: { expectedCounts: [3, 3] } } };

let levelUuid = '';
const families: string[] = [];

async function parentWithChild(label: string): Promise<SignedInParent> {
  const parent = await signedInParent(label);
  const consent = await parent.db.rpc('accept_consent', {
    p_policy_version: CONSENT_POLICY_VERSION,
  });
  if (consent.error) throw consent.error;
  const family = await parent.db.from('families').select('id').single();
  if (family.error) throw family.error;
  families.push(family.data.id);
  // Child mode locks the parent area until the family PIN is entered (ADR-035).
  await presetParentPin(family.data.id);
  const child = await parent.db
    .from('children')
    .insert({ family_id: family.data.id, nickname: '小鹿', grade: 3 })
    .select('id')
    .single();
  if (child.error) throw child.error;
  return parent;
}

test.describe('T12 billing sandbox (DEV Supabase + Edge API)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');

  test.beforeAll(async () => {
    const admin = adminClient();
    const level = await admin
      .from('levels')
      .insert({ slug: SLUG, grade: 3, access_tier: 'premium' })
      .select('id')
      .single();
    if (level.error) throw level.error;
    levelUuid = level.data.id;
    const author = await signedInParent('author');
    const reviewer = await signedInParent('reviewer');
    const staff = { authorId: author.session.user.id, reviewerId: reviewer.session.user.id };
    await grantStaff(admin, staff);
    await publishVersion(admin, staff, levelUuid, LEVEL, SCORING);
  });

  test.afterAll(async () => {
    const admin = adminClient();
    // Processed provider events carry no family link: remove them by subscription first.
    const subs = await admin.from('subscriptions').select('external_id').in('family_id', families);
    const ids = (subs.data ?? []).map((s) => s.external_id);
    if (ids.length > 0) await admin.from('payment_events').delete().in('external_id', ids);
    await deleteTestUsers();
    await deleteLevels(admin, [levelUuid]);
  });

  test('parent confirms the price, pays in the sandbox, the child plays premium, then cancels', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const parent = await parentWithChild('billing');
    await useSession(page, parent.session);

    // Before paying: the premium level is visible but locked, with no price in child mode.
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('button', { name: '讓 小鹿 開始遊玩' }).click();
    const card = page.getByTestId(`map-level-${SLUG}`);
    await expect(card).toBeDisabled();
    await expect(card).toHaveAccessibleName(/需要家長開通/);
    await expect(page.getByText(/NT\$/)).toHaveCount(0);

    await page.goto(`${GAME_E2E_URL}parent/children`);
    await unlockParentArea(page);
    await page.getByTestId('billing-link').click();
    await expect(page.getByTestId('billing-price')).toContainText('月費 NT$299');
    await expect(page.getByTestId('sandbox-notice')).toContainText('不會實際扣款');
    await page.getByRole('button', { name: '確認 NT$299／月，前往付款' }).click();
    await expect(page.getByTestId('sandbox-checkout')).toBeVisible();
    await page.getByRole('button', { name: '模擬付款成功' }).click();
    await expect(page.getByTestId('checkout-result')).toContainText('付款完成');
    await expect(page.getByTestId('billing-status')).toHaveText('訂閱中');

    // The server now opens the premium level for this family's child.
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('button', { name: '讓 小鹿 開始遊玩' }).click();
    await expect(card).toBeEnabled();
    await card.click();
    await page.getByRole('button', { name: '開始冒險' }).click();
    await expect(page.getByTestId('play-progress')).toHaveText('第 1 / 1 題');

    // Cancelling takes two steps and keeps premium until the period ends.
    await page.goto(`${GAME_E2E_URL}parent/billing`);
    await unlockParentArea(page);
    await page.getByRole('button', { name: '取消訂閱' }).click();
    await page.getByRole('button', { name: '確定取消訂閱' }).click();
    await expect(page.getByTestId('billing-status')).toHaveText('已取消續訂');
    await expect(page.getByTestId('billing-period')).toContainText('學習紀錄都會保留');
  });

  test('another family stays locked and cannot complete this family’s checkout', async ({
    page,
  }) => {
    const other = await parentWithChild('billing-other');
    await useSession(page, other.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('button', { name: '讓 小鹿 開始遊玩' }).click();
    await expect(page.getByTestId(`map-level-${SLUG}`)).toBeDisabled();
    // A made-up checkout id is answered like someone else's: "not found", nothing changes.
    await page.goto(`${GAME_E2E_URL}parent/billing/sandbox/${crypto.randomUUID()}`);
    await unlockParentArea(page);
    await page.getByRole('button', { name: '模擬付款成功' }).click();
    await expect(page.getByTestId('sandbox-error')).toHaveText('找不到這筆付款。');
    await page.goto(`${GAME_E2E_URL}parent/billing`);
    await expect(page.getByTestId('billing-status')).toHaveText(
      '目前使用免費方案，可玩所有免費關卡。',
    );
  });
});
