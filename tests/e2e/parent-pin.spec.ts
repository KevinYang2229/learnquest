import { CONSENT_POLICY_VERSION, PARENT_PIN_MAX_ATTEMPTS } from '@learnquest/contracts';
import { expect as baseExpect, test } from '@playwright/test';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  presetParentPin,
  signedInParent,
  supabaseConfigured,
  TEST_PARENT_PIN,
  useSession,
} from './support/supabase';

// Real stack: game E2E build → deployed Edge Function `api` → DEV database (ADR-035).
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });

async function parentWithChild(label: string, nickname: string) {
  const parent = await signedInParent(label);
  const consent = await parent.db.rpc('accept_consent', {
    p_policy_version: CONSENT_POLICY_VERSION,
  });
  if (consent.error) throw consent.error;
  const familyId = consent.data;
  const child = await parent.db
    .from('children')
    .insert({ family_id: familyId, nickname, grade: 3 })
    .select('id')
    .single();
  if (child.error) throw child.error;
  return { parent, familyId, childId: child.data.id };
}

test.describe('parent PIN guards the parent area after child mode (ADR-035)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');
  test.afterAll(deleteTestUsers);

  test('first PIN before child mode; leaving, reloading or typing a URL needs the PIN', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { parent, familyId, childId } = await parentWithChild('pin-first', '小兔');
    await useSession(page, parent.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);

    // No PIN yet: child mode waits for one, entered twice.
    await page.getByRole('button', { name: '讓 小兔 開始遊玩' }).click();
    await expect(page.getByRole('heading', { name: '先設定家長 PIN' })).toBeVisible();
    await page.getByLabel('家長 PIN', { exact: true }).fill(TEST_PARENT_PIN);
    await page.getByLabel('再輸入一次').fill(TEST_PARENT_PIN);
    await page.getByRole('button', { name: '儲存並開始遊玩' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}play/map`);
    const stored = await adminClient()
      .from('family_pins')
      .select('pin_hash')
      .eq('family_id', familyId)
      .single();
    expect(stored.data?.pin_hash).toMatch(/^\$2[aby]\$/);

    // The child leaves child mode: the parent area is locked.
    await page.getByRole('button', { name: '離開兒童模式' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
    const unlock = page.getByTestId('pin-unlock');
    await expect(unlock).toBeVisible();
    await expect(page.getByTestId('children-list')).toHaveCount(0);

    // Keyboard: type and press Enter.
    await page.getByLabel('家長 PIN', { exact: true }).fill('0000');
    await page.getByLabel('家長 PIN', { exact: true }).press('Enter');
    await expect(page.getByTestId('pin-notice')).toHaveText(
      `PIN 不正確，還可以再試 ${PARENT_PIN_MAX_ATTEMPTS - 1} 次。`,
    );

    // A reload or a typed parent URL lands on the same lock.
    await page.reload();
    await expect(unlock).toBeVisible();
    await page.goto(`${GAME_E2E_URL}parent/report/${childId}`);
    await expect(unlock).toBeVisible();
    await expect(page.getByTestId('practice')).toHaveCount(0);
    await page.goto(`${GAME_E2E_URL}parent/billing`);
    await expect(unlock).toBeVisible();

    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByLabel('家長 PIN', { exact: true }).fill(TEST_PARENT_PIN);
    await page.getByRole('button', { name: '解鎖' }).click();
    await expect(page.getByTestId('children-list')).toContainText('小兔');
    await page.reload();
    await expect(page.getByTestId('children-list')).toContainText('小兔');
  });

  test('phone, reduced motion: the PIN screen fits and locks after too many wrong PINs', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const { parent, familyId } = await parentWithChild('pin-phone', '小熊');
    await presetParentPin(familyId);
    await useSession(page, parent.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('button', { name: '讓 小熊 開始遊玩' }).tap();
    await expect(page).toHaveURL(`${GAME_E2E_URL}play/map`);
    await page.getByRole('button', { name: '離開兒童模式' }).tap();

    const input = page.getByLabel('家長 PIN', { exact: true });
    const submit = page.getByRole('button', { name: '解鎖' });
    await expect(input).toBeInViewport();
    await expect(submit).toBeInViewport();
    for (const target of [input, submit, page.getByRole('button', { name: '忘記 PIN' })]) {
      const box = await target.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Wait for each attempt's own notice: an earlier one is still on screen.
    for (let remaining = PARENT_PIN_MAX_ATTEMPTS - 1; remaining > 0; remaining -= 1) {
      await input.fill('0000');
      await submit.tap();
      await expect(page.getByTestId('pin-notice')).toContainText(`還可以再試 ${remaining} 次`);
    }
    await input.fill('0000');
    await submit.tap();
    await expect(page.getByTestId('pin-notice')).toContainText('輸入錯誤太多次');
    await expect(input).toBeDisabled();
    await expect(submit).toBeDisabled();
    await context.close();
  });
});
