import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_URL } from './support/game';

// V01 G4 on-device measure mode (ADR-031).
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

function bundleText(dir: string): string {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|html)$/.test(entry.name))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    .join('\n');
}

test('measure mode is opt-in and absent from the production bundle', async ({ page }) => {
  await page.goto(DEMO_URL);
  await expect(button(page, '小橋')).toBeEnabled();
  await expect(page.getByTestId('measure-panel')).toHaveCount(0);
  expect(bundleText('apps/game/dist-e2e')).toContain('量測模式');
  expect(bundleText('apps/game/dist')).not.toContain('量測模式');
});

test('measure mode reports load, per-scene frame times and copies a report', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL + '?measure=1');
  const panel = page.getByTestId('measure-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('measure-load')).toContainText(/\d+(\.\d+)? (KB|MB)/);
  await expect(page.getByTestId('measure-reduced')).toHaveText('開');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByTestId('measure-reduced')).toHaveText('關');

  await expect(page.getByTestId('measure-scene-village')).toBeVisible();
  await expect(page.getByTestId('measure-scene-village').locator('td').first()).toHaveText(
    /^\d+\.\d$/,
  );
  // Collapse so the panel never covers the game, then play into the first task.
  await button(page, '收合').click();
  await expect(panel).toHaveCount(0);
  await button(page, '開始冒險').click();
  await expect(page.getByTestId('group-option-1')).toBeVisible();
  await button(page, '量測').click();
  await expect(page.getByTestId('measure-scene-compare')).toBeVisible();

  for (const name of ['複製結果', '重設', '收合']) {
    const box = await button(page, name).boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0), name).toBeGreaterThanOrEqual(48);
  }
  await button(page, '複製結果').click();
  await expect(page.getByRole('status').filter({ hasText: '已複製' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('場景｜幀數｜平均 ms');
  expect(copied).toMatch(/村莊｜\d+｜/);
  expect(copied).toMatch(/比較｜\d+｜/);

  await button(page, '重設').click();
  await expect(page.getByTestId('measure-scene-village')).toHaveCount(0);
  await expect(page.getByTestId('measure-scene-compare')).toBeVisible();
});
