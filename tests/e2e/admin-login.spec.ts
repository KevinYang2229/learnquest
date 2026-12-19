import { expect, test } from '@playwright/test';
import {
  adminClient,
  deleteTestUsers,
  signedInParent,
  supabaseConfigured,
  useSession,
} from './support/supabase';

test('T10 staff sign-in distinguishes a mail limit from a connection failure', async ({ page }) => {
  test.skip(!supabaseConfigured, 'Admin requires Supabase configuration');
  let attempts = 0;
  await page.route('**/auth/v1/otp**', async (route) => {
    attempts += 1;
    await route.fulfill({
      status: 429,
      json: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' },
    });
  });
  await page.goto('http://localhost:4174/admin/login');
  await page.getByRole('button', { name: /改用登入連結/ }).click();
  await page.getByLabel('工作人員電子信箱').fill('staff@example.com');
  await page.getByRole('button', { name: '寄送登入連結' }).click();
  await expect(page.getByRole('alert')).toContainText('已達寄送上限');
  await page.getByRole('link', { name: /前往教材管理/ }).click();
  await expect(page.getByLabel('工作人員電子信箱')).toHaveValue('');
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(attempts).toBe(1);
});

test('T10 staff can set a password and sign in from a fresh browser without email', async ({
  page,
  browser,
}) => {
  test.skip(!supabaseConfigured, 'Requires DEV Supabase');
  test.setTimeout(60000);
  const password = crypto.randomUUID() + 'Aa1!';
  const fresh = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  try {
    const staff = await signedInParent('staff-password');
    const { error } = await adminClient()
      .from('staff_roles')
      .insert({ user_id: staff.session.user.id, role: 'editor' });
    if (error) throw error;
    await useSession(page, staff.session);
    await page.goto('http://localhost:4174/admin/levels');
    await page.getByText('設定登入密碼').click();
    await page.getByLabel('新密碼', { exact: true }).fill(password);
    await page.getByLabel('確認新密碼').fill('mismatch');
    await page.getByRole('button', { name: '儲存密碼' }).click();
    await expect(page.getByText('兩次輸入的密碼不同。')).toBeVisible();
    await page.getByLabel('確認新密碼').fill(password);
    await page.getByRole('button', { name: '儲存密碼' }).click();
    await expect(page.getByText(/密碼已設定/)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: '登出' }).click();
    await expect(page).toHaveURL(/admin\/login$/);
    let mailRequests = 0;
    await fresh.route('**/auth/v1/otp**', async (route) => {
      mailRequests++;
      await route.abort();
    });
    await fresh.goto('http://localhost:4174/admin/login');
    await fresh.getByLabel('工作人員電子信箱').fill(staff.session.user.email ?? '');
    await fresh.getByLabel('密碼', { exact: true }).fill(password);
    await fresh.getByRole('button', { name: '密碼登入' }).tap();
    await expect(fresh.getByTestId('staff-roles')).toContainText('編輯', { timeout: 15000 });
    expect(mailRequests).toBe(0);
  } finally {
    await fresh.close();
    await deleteTestUsers();
  }
});
