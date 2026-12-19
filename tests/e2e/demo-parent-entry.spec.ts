import { expect, test } from '@playwright/test';
import { DEMO_URL, GAME_E2E_URL } from './support/game';

test.describe('demo page: parent-area entry', () => {
  test('a signed-out parent reaches the login page by mouse or keyboard', async ({ page }) => {
    await page.goto(DEMO_URL);
    const entry = page.getByRole('link', { name: '家長區' });
    await expect(entry).toBeVisible();
    await entry.click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}login`);
    await expect(page.getByRole('heading', { name: '家長登入' })).toBeVisible();

    await page.goto(DEMO_URL);
    await entry.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`${GAME_E2E_URL}login`);
  });

  for (const [width, height] of [
    [1440, 900],
    [1366, 657],
    [768, 1024],
  ] as const) {
    test(`${width}×${height}: in the village toolbar, on screen, without adding height`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(DEMO_URL);
      await expect(page.locator('.village-map')).toBeAttached();
      const entry = page.locator('.village-hud').getByRole('link', { name: '家長區' });
      await expect(entry).toBeInViewport({ ratio: 1 });
      const [linkBox, pauseBox] = await Promise.all([
        entry.boundingBox(),
        page.getByRole('button', { name: '暫停' }).boundingBox(),
      ]);
      expect(Math.round(linkBox?.y ?? -1)).toBe(Math.round(pauseBox?.y ?? -2));
      const withEntry = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.evaluate(() => document.querySelector('[data-demo-pill]')?.remove());
      const without = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(withEntry).toBeLessThanOrEqual(without);
    });
  }

  test('phone, touch, reduced motion: big enough, no overflow, hidden once a task starts', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(DEMO_URL);
    const entry = page.getByRole('link', { name: '家長區' });
    await expect(entry).toBeVisible();
    const box = await entry.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // A child playing the demo never sees it.
    await page.getByTestId('primary-button').tap();
    await expect(page.getByTestId('demo-progress')).toBeVisible();
    await expect(entry).toHaveCount(0);

    await page.goto(DEMO_URL);
    await entry.tap();
    await expect(page).toHaveURL(`${GAME_E2E_URL}login`);
    await context.close();
  });
});
