import { devices, expect, test } from '@playwright/test';
import { TEMPLATES_URL, basketCount, drag, openTemplate, tap, touchTap } from './support/game';

test.describe('T03 interaction templates', () => {
  let errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(TEMPLATES_URL);
  });

  test.afterEach(() => {
    expect(errors, 'uncaught page errors').toEqual([]);
  });

  test('distribute: drag pool→basket, basket→basket, basket→pool', async ({ page }) => {
    await openTemplate(page, '分配');
    await drag(page, 'pool-token-0', 'basket-1');
    await expect(basketCount(page, 1)).toHaveText('第 2 籃：1 個');
    await expect(page.getByTestId('pool-count')).toHaveText('還沒放的：11 個');

    await drag(page, 'basket-1-dot-0', 'basket-2');
    await expect(basketCount(page, 1)).toHaveText('第 2 籃：0 個');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：1 個');

    await drag(page, 'basket-2-dot-0', 'pool-zone');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：0 個');
    await expect(page.getByTestId('pool-count')).toHaveText('還沒放的：12 個');
  });

  test('distribute: tap source then destination (click alternative to drag)', async ({ page }) => {
    await openTemplate(page, '分配');
    await tap(page, 'pool-token-3');
    await tap(page, 'basket-0');
    await expect(basketCount(page, 0)).toHaveText('第 1 籃：1 個');

    await tap(page, 'basket-0-dot-0');
    await tap(page, 'basket-2');
    await expect(basketCount(page, 0)).toHaveText('第 1 籃：0 個');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：1 個');

    await tap(page, 'basket-2-dot-0');
    await tap(page, 'pool-zone');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：0 個');

    // Shortcut: tapping a basket with nothing selected places one object.
    await tap(page, 'basket-1');
    await expect(basketCount(page, 1)).toHaveText('第 2 籃：1 個');
  });

  test('a hit area is reported only once Phaser can hit-test it', async ({ page }) => {
    // Phaser hit-tests a DOM press at once, but objects drawn in a step take input only from the
    // next step. Pressing the instant a new apple is reported must select it, not fall through to
    // the basket underneath (which would place a second apple there).
    await openTemplate(page, '分配');
    await tap(page, 'pool-token-3');
    await tap(page, 'basket-0');
    await expect(basketCount(page, 0)).toHaveText('第 1 籃：1 個');

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const probe = () => {
            const dot = window.__LEARNQUEST_DIAG__
              ?.hitAreas()
              .find((h) => h.id === 'basket-0-dot-0');
            const canvas = document.querySelector<HTMLCanvasElement>(
              '[data-testid="game-stage"] canvas',
            );
            if (!dot || !canvas) {
              requestAnimationFrame(probe);
              return;
            }
            const box = canvas.getBoundingClientRect();
            const at = {
              bubbles: true,
              clientX: box.x + (dot.x / 1280) * box.width,
              clientY: box.y + (dot.y / 720) * box.height,
            };
            canvas.dispatchEvent(new MouseEvent('mousedown', at));
            canvas.dispatchEvent(new MouseEvent('mouseup', at));
            resolve();
          };
          probe();
        }),
    );
    await tap(page, 'basket-2');
    await expect(basketCount(page, 0)).toHaveText('第 1 籃：0 個');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：1 個');
  });

  test('distribute: submit is enabled only when every object is placed', async ({ page }) => {
    await openTemplate(page, '分配');
    const submit = page.getByTestId('submit-answer');
    await expect(submit).toBeDisabled();
    for (let i = 0; i < 12; i += 1) {
      await page.getByRole('button', { name: `放一個到第 ${(i % 3) + 1} 籃` }).click();
    }
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByTestId('level-status')).toHaveText('已送出：每籃 4、4、4 個');
    await expect(page.getByRole('button', { name: '放一個到第 1 籃' })).toBeDisabled();
  });

  test('compare: drag the star or tap a group', async ({ page }) => {
    await openTemplate(page, '比較');
    await drag(page, 'star', 'group-1');
    await expect(page.getByTestId('group-option-1')).toHaveAttribute('aria-pressed', 'true');
    await tap(page, 'group-0');
    await expect(page.getByTestId('group-option-0')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('group-option-1')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('submit-answer').click();
    await expect(page.getByTestId('level-status')).toHaveText('已送出：選了第 1 組');
  });

  test('order: drag a card onto another position, or tap two cards to swap', async ({ page }) => {
    await openTemplate(page, '排序');
    await drag(page, 'card-0', 'card-2');
    await expect(page.getByTestId('order-position-0')).toContainText('第 3 組');
    await expect(page.getByTestId('order-position-2')).toContainText('第 1 組');

    await tap(page, 'card-0');
    await tap(page, 'card-1');
    await expect(page.getByTestId('order-position-0')).toContainText('第 2 組');
    await expect(page.getByTestId('order-position-1')).toContainText('第 3 組');

    await page.getByTestId('submit-answer').click();
    await expect(page.getByTestId('level-status')).toHaveText('已送出：順序 2 → 3 → 1');
  });

  test('order: keyboard only', async ({ page }) => {
    await openTemplate(page, '排序');
    const forward = page.getByRole('button', { name: '第 2 組往前' });
    await forward.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('order-position-0')).toContainText('第 2 組');
    await page.getByTestId('submit-answer').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('level-status')).toHaveText('已送出：順序 2 → 1 → 3');
  });

  for (const width of [375, 768]) {
    test(`no horizontal overflow with a task open at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openTemplate(page, '分配');
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }
});

test.describe('T03 templates on a touch tablet', () => {
  const tablet = devices['iPad (gen 7) landscape'];
  test.use({
    viewport: tablet.viewport,
    deviceScaleFactor: tablet.deviceScaleFactor,
    hasTouch: true,
    isMobile: tablet.isMobile,
  });

  test('tap alternative works with touch input', async ({ page }) => {
    await page.goto(TEMPLATES_URL);
    await openTemplate(page, '分配');
    await touchTap(page, 'pool-token-0');
    await touchTap(page, 'basket-2');
    await expect(basketCount(page, 2)).toHaveText('第 3 籃：1 個');

    await openTemplate(page, '比較');
    await touchTap(page, 'group-1');
    await expect(page.getByTestId('group-option-1')).toHaveAttribute('aria-pressed', 'true');

    await openTemplate(page, '排序');
    await touchTap(page, 'card-0');
    await touchTap(page, 'card-2');
    await expect(page.getByTestId('order-position-0')).toContainText('第 3 組');
  });
});
