import { expect as baseExpect, test } from '@playwright/test';
import { GAME_E2E_URL } from './support/game';
import {
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  signedInParent,
  supabaseConfigured,
  useSession,
} from './support/supabase';

// Every step waits on the deployed Edge API / dev database (slow from CI runners).
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });

const signedInSession = async (label: string) => (await signedInParent(label)).session;

test.describe('T06 parent area (DEV Supabase)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');

  test.afterAll(deleteTestUsers);

  test('signed-out visitors are sent to /login, which asks for an e-mail', async ({ page }) => {
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await expect(page).toHaveURL(`${GAME_E2E_URL}login`);
    await expect(page.getByLabel('家長電子信箱')).toBeVisible();
  });

  test('consent → child profile; another family never sees it', async ({ browser }) => {
    const pageA = await browser.newPage();
    await useSession(pageA, await signedInSession('a'));
    await pageA.goto(`${GAME_E2E_URL}parent/children`);

    await expect(pageA.getByRole('heading', { name: '家長同意' })).toBeVisible();
    await expect(pageA.getByLabel('暱稱')).toHaveCount(0);
    await pageA.getByRole('checkbox').check();
    await pageA.getByRole('button', { name: '同意並繼續' }).click();

    await expect(pageA.getByTestId('children-empty')).toBeVisible();
    await pageA.getByLabel('暱稱').fill('小兔');
    await pageA.getByLabel('小三').check();
    await pageA.getByRole('button', { name: '新增' }).click();
    await expect(pageA.getByTestId('children-list')).toContainText('小兔（小三）');

    // Survives a reload (data comes from the server, not local state).
    await pageA.reload();
    await expect(pageA.getByTestId('children-list')).toContainText('小兔（小三）');

    const pageB = await browser.newPage();
    await useSession(pageB, await signedInSession('b'));
    await pageB.goto(`${GAME_E2E_URL}parent/children`);
    await pageB.getByRole('checkbox').check();
    await pageB.getByRole('button', { name: '同意並繼續' }).click();
    await expect(pageB.getByTestId('children-empty')).toBeVisible();
    await expect(pageB.getByText('小兔')).toHaveCount(0);

    await pageA.close();
    await pageB.close();
  });
});
