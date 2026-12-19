import { expect, test, type Page } from '@playwright/test';
import { TEMPLATES_URL } from './support/game';

interface Diagnostics {
  activeGames: number;
  listenerCount: number;
  disposedChannels: number;
  sceneListenersAtTeardown: number[];
}

async function readDiagnostics(page: Page): Promise<Diagnostics> {
  return page.evaluate(() => {
    const diag = window.__LEARNQUEST_DIAG__;
    if (!diag) throw new Error('Diagnostics are missing: is this the --mode e2e build?');
    return {
      activeGames: diag.activeGames(),
      listenerCount: diag.listenerCount(),
      disposedChannels: diag.disposedChannels(),
      sceneListenersAtTeardown: diag.sceneListenersAtTeardown(),
    };
  });
}

test.describe('React ⇄ Phaser bridge', () => {
  test('scene becomes ready and reports through the typed bus', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(TEMPLATES_URL);
    await page.getByRole('button', { name: '進入關卡' }).click();
    await expect(page.getByTestId('level-status')).toHaveText('關卡 template-demo 已就緒');
    await expect(page.locator('[data-testid="game-stage"] canvas')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('leaving and re-entering a level leaves no listeners, games or canvases behind', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(TEMPLATES_URL);

    const cycles = 5;
    for (let i = 0; i < cycles; i += 1) {
      await page.getByRole('button', { name: '進入關卡' }).click();
      await expect(page.getByTestId('level-status')).toHaveText('關卡 template-demo 已就緒');
      const live = await readDiagnostics(page);
      expect(live.activeGames).toBe(1);
      expect(live.listenerCount).toBeGreaterThan(0);

      await page.getByRole('button', { name: '離開關卡' }).click();
      await expect(page.getByTestId('game-stage')).toHaveCount(0);
      await expect.poll(async () => (await readDiagnostics(page)).activeGames).toBe(0);
      expect((await readDiagnostics(page)).listenerCount).toBe(0);
    }

    await expect(page.locator('canvas')).toHaveCount(0);
    // React StrictMode is off in production builds, so exactly one channel per cycle.
    const final = await readDiagnostics(page);
    expect(final.disposedChannels).toBe(cycles);
    // Each scene released its own listeners before the bus was disposed.
    expect(final.sceneListenersAtTeardown).toEqual(Array.from({ length: cycles }, () => 0));
    expect(errors).toEqual([]);
  });
});
