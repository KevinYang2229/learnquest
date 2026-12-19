import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEMO_URL } from './support/game';

// V01 ACCEPTANCE-CHECKLIST G3 engineering evidence (ADR-030).
declare global {
  interface Window {
    /** Test-only switch for document.hidden (installed by an init script below). */
    __setHidden?: (hidden: boolean) => void;
  }
}
test.use({ reducedMotion: 'reduce' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Moves focus with Tab only (no pointer, no programmatic focus) until `target` has it. */
async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  await expect(target).toBeEnabled();
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function tabPress(page: Page, target: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

async function fontSize(target: Locator): Promise<number> {
  await expect(target).toBeVisible();
  return target.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
}

test('the whole demo can be finished with Tab, Enter and Space only', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(DEMO_URL);
  const submit = page.getByTestId('submit-answer');
  const status = page.getByRole('status');

  await tabPress(page, button(page, '兔子村長'));
  await tabPress(page, button(page, '接受任務'));
  await tabPress(page, page.getByTestId('group-option-1'), 'Space');
  await tabPress(page, submit);
  await expect(page.getByTestId('feedback')).toContainText('蘋果比較多');
  await tabPress(page, button(page, '回到村莊'));

  await tabPress(page, button(page, '松鼠'));
  await expect(status).toContainText('松鼠');
  await tabPress(page, button(page, '接受任務'));
  for (const n of [1, 2, 3]) {
    const add = button(page, '放一個到第 ' + n + ' 籃');
    await tabTo(page, add);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
    await expect(page.getByTestId('basket-count-' + (n - 1))).toContainText('4 顆');
  }
  await tabPress(page, submit);
  await tabPress(page, button(page, '回到村莊'));

  await tabPress(page, button(page, '貓頭鷹'));
  await tabPress(page, button(page, '接受任務'));
  await tabPress(page, button(page, '第 1 籃右移'));
  await tabPress(page, button(page, '第 2 籃右移'));
  await expect(page.getByTestId('order-position-0')).toContainText('2 顆');
  await tabPress(page, submit);
  await tabPress(page, button(page, '看看成果'));
  await expect(page.getByRole('heading', { name: /你完成了/ })).toBeFocused();

  // The HUD stays reachable by keyboard: pause opens and Escape returns focus.
  await tabPress(page, button(page, '再玩一次'));
  await tabPress(page, button(page, '暫停'));
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, '暫停')).toBeFocused();
});

test('child-facing text is at least 20px and HUD targets at least 48px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  await expect(button(page, '兔子村長')).toBeEnabled();
  expect(await fontSize(page.getByTestId('village-quest'))).toBeGreaterThanOrEqual(20);
  for (const name of ['暫停', '開啟音效', '開啟音樂', '兔子村長', '開始冒險']) {
    const box = await button(page, name).boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0), name).toBeGreaterThanOrEqual(48);
  }
  await button(page, '開始冒險').click();
  expect(await fontSize(page.getByRole('heading', { name: /哪一籃/ }))).toBeGreaterThanOrEqual(20);
  await button(page, '提示').click();
  expect(await fontSize(page.getByTestId('hints'))).toBeGreaterThanOrEqual(20);
  await button(page, '知道了').click();
  await page.getByTestId('group-option-0').click();
  await page.getByTestId('submit-answer').click();
  expect(await fontSize(page.getByTestId('feedback'))).toBeGreaterThanOrEqual(20);
});

test('backgrounding the tab stops sound and music, and nothing resumes by itself', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    window.__setHidden = (value) => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const contexts: AudioContext[] = [];
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
        const count = () => {
          document.documentElement.dataset.running = String(
            contexts.filter((c) => c.state === 'running').length,
          );
        };
        this.addEventListener('statechange', count);
        count();
      }
    };
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  const root = page.locator('html');
  await expect(button(page, '小橋')).toBeEnabled();
  await expect(root).not.toHaveAttribute('data-running');
  await button(page, '開啟音效').click();
  await expect(button(page, '關閉音效')).toBeVisible();
  await button(page, '開啟音樂').click();
  await expect(root).toHaveAttribute('data-running', '2', { timeout: 15000 });

  await page.evaluate(() => window.__setHidden?.(true));
  await expect(root).toHaveAttribute('data-running', '0');
  await page.evaluate(() => window.__setHidden?.(false));
  await page.waitForTimeout(500);
  await expect(root).toHaveAttribute('data-running', '0');
  await expect(button(page, '開啟音效')).toBeVisible();
  await expect(button(page, '開啟音樂')).toBeVisible();
});

/** Walks to the mushroom ring (where sparkles appear) and waits until the player arrives. */
async function visitRing(page: Page) {
  const message = page.locator('.village-message');
  await button(page, '蘑菇圈').click();
  await expect(message).toHaveAttribute('data-walking', 'true');
  await expect(message).toHaveAttribute('data-walking', 'false', { timeout: 15000 });
}

const village = (page: Page) => page.evaluate(() => window.__LEARNQUEST_DIAG__?.village());

test('leaving the village releases its game, tweens and listeners', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(DEMO_URL);
  await expect(button(page, '蘑菇圈')).toBeEnabled();
  await expect.poll(async () => (await village(page))?.active).toBe(1);
  // Leave right after the sparkle burst starts so teardown has live tweens to release.
  await visitRing(page);
  await button(page, '開始冒險').click();
  await expect(page.getByTestId('village-stage')).toHaveCount(0);
  await expect.poll(async () => (await village(page))?.active).toBe(0);
  expect((await village(page))?.teardowns).toEqual([{ tweens: 0, sceneListeners: 0 }]);

  // Coming back mounts exactly one new village; leaving again releases it too.
  await page.getByTestId('group-option-1').click();
  await page.getByTestId('submit-answer').click();
  await button(page, '回到村莊').click();
  await expect.poll(async () => (await village(page))?.active).toBe(1);
  await expect(page.locator('canvas')).toHaveCount(1);
  await button(page, '松鼠').click();
  await button(page, '接受任務').click();
  await expect.poll(async () => (await village(page))?.active).toBe(0);
  expect((await village(page))?.teardowns).toEqual([
    { tweens: 0, sceneListeners: 0 },
    { tweens: 0, sceneListeners: 0 },
  ]);
  expect(errors).toEqual([]);
});

test('sparkles stay within the cap, and low-effects devices get none', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(DEMO_URL);
  await expect(button(page, '蘑菇圈')).toBeEnabled();
  expect((await village(page))?.effects).toBe('full');
  await visitRing(page);
  await expect.poll(async () => (await village(page))?.sparkles.bursts).toBe(1);
  // Standing still never repeats the burst (no flashing loop), and it fades away.
  await page.waitForTimeout(1500);
  expect((await village(page))?.sparkles).toEqual({ live: 0, peak: 6, bursts: 1 });

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, get: () => 1 });
  });
  await page.reload();
  await expect(button(page, '蘑菇圈')).toBeEnabled();
  expect((await village(page))?.effects).toBe('low');
  await visitRing(page);
  await page.waitForTimeout(500);
  expect((await village(page))?.sparkles).toEqual({ live: 0, peak: 0, bursts: 0 });
});

// Hints open in a dialog so they are never below the one-screen task layout.
for (const [width, height] of [
  [375, 553],
  [390, 664],
  [844, 390],
  [1280, 720],
] as const) {
  test(`hints stay on screen at ${width}x${height} and can be read again`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(DEMO_URL);
    await button(page, '開始冒險').click();
    const hud = button(page, '提示');
    await hud.click();
    const dialog = page.getByRole('dialog', { name: '村長的提示' });
    const hints = page.getByTestId('hints');
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(hints.getByRole('listitem')).toHaveCount(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await button(page, '再一個提示').click();
    await expect(hints.getByRole('listitem')).toHaveCount(2);
    await expect(button(page, '再一個提示')).toHaveCount(0);
    await expect(dialog).toBeInViewport({ ratio: 1 });
    for (const name of ['知道了']) {
      const box = await button(page, name).boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48);
    }
    await button(page, '知道了').click();
    await expect(dialog).toBeHidden();
    // Reopening only shows the hints again; it never adds one.
    const reread = button(page, '看提示');
    await expect(reread).toBeFocused();
    await reread.press('Enter');
    await expect(hints.getByRole('listitem')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(reread).toBeFocused();

    // Clicks on dialog buttons drawn over the board never answer the question underneath.
    await button(page, '暫停').click();
    await button(page, '繼續冒險').click();
    for (const option of ['group-option-0', 'group-option-1']) {
      await expect(page.getByTestId(option)).toHaveAttribute('aria-pressed', 'false');
    }
  });
}
