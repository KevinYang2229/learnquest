import { expect, type Locator, type Page } from '@playwright/test';

export const GAME_E2E_URL = 'http://localhost:4175/';
/** Developer template playground (only in dev and the --mode e2e build). */
export const TEMPLATES_URL = `${GAME_E2E_URL}__templates`;
export const DEMO_URL = `${GAME_E2E_URL}demo`;
const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;

export interface HitArea {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

declare global {
  interface Window {
    __LEARNQUEST_DIAG__?: {
      activeGames(): number;
      listenerCount(): number;
      disposedChannels(): number;
      sceneListenersAtTeardown(): number[];
      hitAreas(): HitArea[];
      village(): {
        active: number;
        effects: 'full' | 'low' | null;
        sparkles: { live: number; peak: number; bursts: number };
        teardowns: { tweens: number; sceneListeners: number }[];
      };
    };
  }
}

export async function hitAreas(page: Page): Promise<HitArea[]> {
  return page.evaluate(() => window.__LEARNQUEST_DIAG__?.hitAreas() ?? []);
}

/** Screen position of a logical hit area, via the canvas bounding box (FIT scaling). */
export async function point(page: Page, id: string): Promise<{ x: number; y: number }> {
  // Polls until the scene reports the area as tappable (drawn for the current state and live
  // for Phaser's input), then uses that same reading.
  let area: HitArea | undefined;
  await expect
    .poll(
      async () => {
        area = (await hitAreas(page)).find((h) => h.id === id);
        return area !== undefined;
      },
      { message: id },
    )
    .toBe(true);
  const box = await page.locator('[data-testid="game-stage"] canvas').boundingBox();
  if (!area || !box) throw new Error(`No hit area or canvas for ${id}`);
  return {
    x: box.x + (area.x / LOGICAL_WIDTH) * box.width,
    y: box.y + (area.y / LOGICAL_HEIGHT) * box.height,
  };
}

export async function tap(page: Page, id: string): Promise<void> {
  const p = await point(page, id);
  await page.mouse.click(p.x, p.y);
}

export async function touchTap(page: Page, id: string): Promise<void> {
  const p = await point(page, id);
  await page.touchscreen.tap(p.x, p.y);
}

export async function drag(page: Page, fromId: string, toId: string): Promise<void> {
  const from = await point(page, fromId);
  const to = await point(page, toId);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 20, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

export async function openTemplate(page: Page, label: '分配' | '比較' | '排序'): Promise<void> {
  if (!(await page.getByRole('button', { name: '離開關卡' }).isVisible())) {
    await page.getByRole('button', { name: '進入關卡' }).click();
    await expect(page.getByTestId('level-status')).toHaveText('關卡 template-demo 已就緒');
  }
  await page.getByRole('group', { name: '互動模板' }).getByRole('button', { name: label }).click();
  const expected = { 分配: 'pool-token-0', 比較: 'star', 排序: 'card-0' }[label];
  await expect.poll(async () => (await hitAreas(page)).some((h) => h.id === expected)).toBe(true);
}

export function basketCount(page: Page, index: number): Locator {
  return page.getByTestId(`basket-count-${index}`);
}
