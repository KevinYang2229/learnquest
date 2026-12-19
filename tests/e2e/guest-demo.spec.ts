import { expect, test } from '@playwright/test';
import { DEMO_URL, GAME_E2E_URL, drag, hitAreas, tap } from './support/game';

const PROD_GAME = 'http://localhost:4173';
const MARKETING = 'http://localhost:3100/';

test.describe('T05 guest demo', () => {
  test('a guest completes the whole level without login and nothing is stored', async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    const foreignRequests: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (!r.url().startsWith(GAME_E2E_URL)) foreignRequests.push(r.url());
    });

    await page.goto(DEMO_URL);
    await expect(page.getByText('試玩不需要登入，也不會保存任何紀錄。')).toBeVisible();
    await page.getByRole('button', { name: '開始冒險' }).click();
    const progress = page.getByTestId('demo-progress');
    const feedback = page.getByTestId('feedback');
    await expect(progress).toHaveText('第 1 / 3 題');

    // 1) compare: wrong pick on the canvas → encouraging feedback + hint → retry by dragging
    await tap(page, 'group-0');
    await page.getByTestId('submit-answer').click();
    await expect(feedback).toContainText('再比一比，哪一組比較多？');
    await expect(page.getByTestId('next-task')).toHaveCount(0);
    await page.getByRole('button', { name: '提示' }).click();
    await expect(page.getByTestId('hints')).toContainText('一個一個數數看每一籃');
    await page.getByRole('button', { name: '知道了' }).click();
    await drag(page, 'star', 'group-1');
    await expect(page.getByTestId('group-option-1')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('submit-answer').click();
    await expect(feedback).toContainText('答對了');
    await page.getByTestId('next-task').click();

    // 2) distribute with DOM controls (keyboard/switch path): unequal first, then fix
    await expect(progress).toHaveText('第 2 / 3 題');
    await expect(feedback).toBeEmpty();
    const place = (n: number) => page.getByRole('button', { name: `放一個到第 ${n} 籃` });
    for (const [basket, times] of [
      [1, 5],
      [2, 4],
      [3, 3],
    ] as const) {
      for (let i = 0; i < times; i += 1) await place(basket).click();
    }
    await page.getByTestId('submit-answer').click();
    await expect(feedback).toContainText('每個籃子都一樣多了嗎？');
    await page.getByRole('button', { name: '從第 1 籃拿出一個' }).click();
    await place(3).click();
    await page.getByTestId('submit-answer').click();
    await expect(feedback).toContainText('答對了');
    await page.getByTestId('next-task').click();

    // 3) order on the canvas: drag then tap-to-swap → 2,3,1 (ascending 2 < 3 < 4)
    await expect(progress).toHaveText('第 3 / 3 題');
    await drag(page, 'card-0', 'card-2');
    await tap(page, 'card-0');
    await tap(page, 'card-1');
    await page.getByTestId('submit-answer').click();
    await expect(feedback).toContainText('答對了');
    await page.getByTestId('next-task').click();

    await expect(page.getByRole('heading', { name: '你完成了 3 個任務！' })).toBeVisible();
    await expect(page.getByText('試玩不會保存紀錄。')).toBeVisible();
    await expect.poll(async () => (await hitAreas(page)).length).toBe(0);

    const storage = await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
    }));
    expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
    expect(await context.cookies()).toEqual([]);
    expect(foreignRequests, 'guest demo must not call any API').toEqual([]);

    await page.getByRole('button', { name: '再玩一次' }).click();
    await expect(page.getByRole('button', { name: '開始冒險' })).toBeVisible();
    await expect(page.getByTestId('game-stage')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('feedback is announced politely and is not colour-only', async ({ page }) => {
    await page.goto(DEMO_URL);
    await page.getByRole('button', { name: '開始冒險' }).click();
    await tap(page, 'group-0');
    await page.getByTestId('submit-answer').click();
    const status = page.getByTestId('feedback');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveText(/^↻ /);
  });
});

test.describe('T05 routing (production build)', () => {
  test('/ redirects to /demo and /demo survives a refresh', async ({ page }) => {
    await page.goto(`${PROD_GAME}/`);
    await expect(page).toHaveURL(`${PROD_GAME}/demo`);
    await page.reload();
    await expect(page.getByRole('button', { name: '開始冒險' })).toBeVisible();
  });

  test('the developer template playground is not shipped to production', async ({ page }) => {
    await page.goto(`${PROD_GAME}/__templates`);
    await expect(page.getByRole('heading', { name: '找不到這一頁' })).toBeVisible();
  });

  test('marketing 免費試玩 opens the game demo', async ({ page }) => {
    await page.goto(MARKETING);
    const cta = page.getByRole('link', { name: '免費試玩' });
    await expect(cta).toHaveAttribute('href', `${PROD_GAME}/demo`);
    await cta.click();
    await expect(page).toHaveURL(`${PROD_GAME}/demo`);
    await expect(page.getByRole('button', { name: '開始冒險' })).toBeVisible();
  });
});
