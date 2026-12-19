import { expect, test, type Page } from '@playwright/test';

const apps = [
  { name: 'marketing', url: 'http://localhost:3100/' },
  { name: 'game', url: 'http://localhost:4173/' },
  { name: 'admin', url: 'http://localhost:4174/' },
] as const;

const viewports = [375, 768, 1024, 1440] as const;
const BRAND_RGB = 'rgb(98, 84, 181)';

/** Collects text of all same-origin stylesheets loaded by the page. */
async function stylesheetText(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const hrefs = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    ).map((l) => l.href);
    const inline = Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '');
    const fetched = await Promise.all(hrefs.map(async (h) => (await fetch(h)).text()));
    return [...inline, ...fetched].join('\n');
  });
}

for (const app of apps) {
  test.describe(`${app.name} shared UI smoke`, () => {
    test('primary Button uses brand token, 48px touch target and a single Tailwind build', async ({
      page,
    }) => {
      await page.goto(app.url);
      const button = page.getByTestId('primary-button');
      await expect(button).toBeVisible();
      await expect(button).toHaveCSS('background-color', BRAND_RGB);
      await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(button).toHaveCSS('min-height', '48px');
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);

      // Tailwind preflight's universal reset must be present exactly once (no duplicate imports).
      const css = await stylesheetText(page);
      // Webpack and Turbopack may order the same selector list differently.
      const preflight = Array.from(css.matchAll(/([^{}]+)\{\s*box-sizing:\s*border-box/g)).filter(
        ([, list]) => {
          const selectors = list
            ?.replaceAll('::', ':')
            .split(',')
            .map((item) => item.trim());
          return ['*', ':before', ':after', ':backdrop'].every((selector) =>
            selectors?.includes(selector),
          );
        },
      );
      expect(preflight, 'Tailwind preflight must be included exactly once').toHaveLength(1);
    });

    test('keyboard focus shows a visible brand outline', async ({ page }) => {
      await page.goto(app.url);
      const button = page.getByTestId('primary-button');
      await button.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await expect(button).toHaveCSS('outline-style', 'solid');
      await expect(button).toHaveCSS('outline-color', BRAND_RGB);
      await expect(button).toHaveCSS('outline-width', '3px');
    });

    test('reduced motion disables Button transitions', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(app.url);
      const transition = await page.getByTestId('primary-button').evaluate((el) => {
        const s = getComputedStyle(el);
        return { property: s.transitionProperty, duration: s.transitionDuration };
      });
      const durationSeconds = Number.parseFloat(transition.duration);
      expect(transition.property === 'none' || durationSeconds < 0.001).toBe(true);
    });

    for (const width of viewports) {
      test(`no horizontal overflow at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(app.url);
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      });
    }
  });
}
