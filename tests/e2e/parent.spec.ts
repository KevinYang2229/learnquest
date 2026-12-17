import { createClient, type Session } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { GAME_E2E_URL } from './support/game';

// Real backend: the learnquest DEV project from .env.local. Skipped (never "passed") without it.
try {
  process.loadEnvFile('.env.local');
} catch {
  // no local env file: the suite below is skipped
}
const url = process.env.SUPABASE_URL ?? '';
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
const configured = url !== '' && publishable !== '' && secret !== '';

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;
const createdUsers: string[] = [];

async function signedInSession(label: string): Promise<Session> {
  const admin = createClient(url, secret, noSession);
  const email = `e2e-${label}-${crypto.randomUUID()}@example.com`;
  const password = `${crypto.randomUUID()}Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  createdUsers.push(created.data.user.id);
  const client = createClient(url, publishable, noSession);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

/** Puts the parent session where supabase-js keeps it, before the app boots. */
async function useSession(page: Page, session: Session): Promise<void> {
  const key = `sb-${new URL(url).hostname.split('.')[0] ?? ''}-auth-token`;
  await page.addInitScript(([storageKey, value]) => localStorage.setItem(storageKey, value), [
    key,
    JSON.stringify(session),
  ] as const);
}

test.describe('T06 parent area (DEV Supabase)', () => {
  test.skip(!configured, 'SUPABASE_* not set in .env.local');

  test.afterAll(async () => {
    const admin = createClient(url, secret, noSession);
    for (const id of createdUsers.splice(0)) await admin.auth.admin.deleteUser(id);
  });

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
