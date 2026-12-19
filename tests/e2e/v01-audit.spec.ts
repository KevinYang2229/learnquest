import { expect, test, type Page } from '@playwright/test';
import { DEMO_URL } from './support/game';

test.use({ hasTouch: true, reducedMotion: 'no-preference' });

// A browser scheduling sample, not a count of GPU-presented frames.
async function sample(page: Page, scene: string, interact: () => Promise<void>) {
  const [metrics] = await Promise.all([
    page.evaluate(async () => {
      const times: number[] = [];
      await new Promise<void>((resolve) => {
        function frame(time: number) {
          times.push(time);
          if (time - (times[0] ?? time) >= 4000) resolve();
          else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      const intervals = times
        .slice(1)
        .map((t, i) => t - (times[i] ?? t))
        .sort((a, b) => a - b);
      const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const buttons = Array.from(document.querySelectorAll('button'))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      return {
        samples: intervals.length,
        mean,
        p95: intervals[Math.ceil(intervals.length * 0.95) - 1],
        worst: intervals.at(-1),
        hz: 1000 / mean,
        minTarget: Math.min(...buttons.map((r) => Math.min(r.width, r.height))),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    }),
    interact(),
  ]);
  expect(metrics.samples).toBeGreaterThan(0);
  expect(metrics.overflow, scene).toBeLessThanOrEqual(0);
  expect(metrics.minTarget, scene).toBeGreaterThanOrEqual(48);
  return { scene, ...metrics };
}

for (const [width, height] of [
  [375, 812],
  [1440, 900],
] as const) {
  test('V01 preview audit ' + width + 'x' + height, async ({ page, browser }, info) => {
    test.setTimeout(120000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const submit = page.getByTestId('submit-answer');
    const next = page.getByTestId('next-task');
    await page.goto(DEMO_URL);
    await expect(button('風車')).toBeEnabled({ timeout: 20000 });
    const initial = await page.evaluate(() => {
      const entries = performance
        .getEntries()
        .filter((e): e is PerformanceResourceTiming => e instanceof PerformanceResourceTiming);
      return {
        transfer: entries.reduce((sum, e) => sum + e.transferSize, 0),
        resources: entries.map((e) => ({ path: new URL(e.name).pathname, bytes: e.transferSize })),
      };
    });
    expect(initial.transfer).toBeGreaterThan(0);
    expect(initial.resources.some((e) => /\.(ogg|mp3)$/.test(e.path))).toBe(false);
    const scenes = [];
    scenes.push(await sample(page, 'village', () => button('風車').tap()));
    await expect(page.getByRole('status')).toContainText('麵粉', { timeout: 20000 });
    await button('開始冒險').tap();
    await expect(page.getByTestId('group-option-1')).toBeEnabled();
    scenes.push(await sample(page, 'compare', () => page.getByTestId('group-option-1').tap()));
    await submit.tap();
    await next.tap();
    await expect(page.getByTestId('pool-count')).toContainText('12');
    scenes.push(
      await sample(page, 'distribute', async () => {
        for (let i = 1; i <= 3; i++) {
          const add = button('放一個到第 ' + i + ' 籃');
          for (let j = 0; j < 4; j++) await add.press('Enter');
        }
      }),
    );
    await submit.tap();
    await next.tap();
    await expect(button('第 1 籃右移')).toBeEnabled();
    scenes.push(
      await sample(page, 'order', async () => {
        await button('第 1 籃右移').tap();
        await button('第 2 籃右移').tap();
      }),
    );
    await submit.tap();
    await next.tap();
    await button('再玩一次').tap();
    await expect(button('兔子村長')).toBeEnabled();
    await expect(page.locator('canvas')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => window.__LEARNQUEST_DIAG__?.activeGames())).toBe(0);
    await expect
      .poll(() => page.evaluate(() => window.__LEARNQUEST_DIAG__?.listenerCount()))
      .toBe(0);
    expect(
      await page.evaluate(() => window.__LEARNQUEST_DIAG__?.sceneListenersAtTeardown()),
    ).toEqual([0]);
    expect(errors).toEqual([]);
    const report = JSON.stringify({ browser: browser.version(), width, height, initial, scenes });
    await info.attach('v01-audit.json', { body: report, contentType: 'application/json' });
    console.log(report);
  });
}
