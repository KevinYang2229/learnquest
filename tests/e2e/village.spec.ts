import { expect, test } from '@playwright/test';
import { DEMO_URL, touchTap } from './support/game';

test.use({ hasTouch: true, reducedMotion: 'reduce' });
for (const width of [375, 768, 1440]) {
  test(`V01 village and pause at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(DEMO_URL);
    await expect(page.getByRole('img')).toHaveJSProperty('naturalWidth', 1600);
    for (const name of ['小橋', '蘑菇圈', '風車']) {
      const place = page.getByRole('button', { name });
      await place.tap();
      await expect(place).toHaveAttribute('aria-pressed', 'true');
      expect((await place.boundingBox())?.height).toBeGreaterThanOrEqual(48);
      await expect(place.locator('span')).toHaveCSS('animation-name', 'none');
    }
    await page.getByRole('button', { name: '開始冒險' }).tap();
    await touchTap(page, 'group-1');
    const pause = page.getByRole('button', { name: '暫停' });
    await pause.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pause).toBeFocused();
    await expect(page.getByTestId('group-option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [375, 812],
  [844, 390],
] as const) {
  test(`村莊三任務：${width} × ${height} 可見題目、作答與回饋`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(DEMO_URL);
    await page.getByTestId('primary-button').click();
    const question = page.getByRole('heading', { name: /哪一籃/ });
    await expect(question).toBeVisible();
    const scene = page.locator('.market-scenery img');
    await expect(scene).toHaveJSProperty('naturalWidth', width > height ? 1600 : 900);
    const submit = page.getByTestId('submit-answer');
    await expect(submit).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('game-stage')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.market-question img')).toHaveCSS('animation-name', 'none');
    for (const name of ['提示', '暫停', '離開試玩']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await page.getByTestId('group-option-0').press('Enter');
    await submit.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('再比一比');
    await expect(page.getByTestId('egg-progress')).toHaveCount(0);
    await expect(page.locator('.market-host span')).toHaveCount(0);
    await page.getByRole('button', { name: '提示', exact: true }).tap();
    await expect(page.getByTestId('hints')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: '知道了' }).tap();
    await page.getByTestId('group-option-1').press('Space');
    await submit.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('蘋果比較多');
    await expect(page.getByTestId('egg-progress')).toHaveText('★☆☆');
    await expect(page.locator('.market-host span')).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.market-trail [data-done=true]')).toHaveCount(1);
    await expect(page.getByTestId('next-task')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('next-task').click();
    const checkScene = async (name: string) => {
      const art = width > height ? name : name + '-tall';
      await expect
        .poll(() =>
          scene.evaluate((el) =>
            el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0
              ? el.currentSrc
              : '',
          ),
        )
        .toContain('v01-' + art + '-v1');
      await expect(submit).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const sizes = await page
        .locator('.market-play li button')
        .evaluateAll((buttons) =>
          buttons.map((button) =>
            Math.min(button.getBoundingClientRect().height, button.getBoundingClientRect().width),
          ),
        );
      expect(sizes).toHaveLength(6);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(48);
    };
    await expect(page.getByTestId('pool-count')).toContainText('12');
    await checkScene('orchard');
    for (const n of [1, 2, 3]) {
      const place = page.getByRole('button', { name: '放一個到第 ' + n + ' 籃' });
      await place.tap();
      for (let i = 0; i < 3; i++) await place.press('Enter');
      await expect(page.getByTestId('basket-count-' + (n - 1))).toContainText('4 顆');
    }
    await submit.tap();
    await expect(page.getByTestId('egg-progress')).toHaveText('★★☆');
    await page.getByTestId('next-task').tap();
    await expect(page.getByTestId('order-position-0')).toContainText('4 顆');
    await checkScene('store');
    await page.getByRole('button', { name: '第 1 籃右移' }).tap();
    await page.getByRole('button', { name: '第 2 籃右移' }).press('Enter');
    await expect(page.getByTestId('order-position-0')).toContainText('2 顆');
    await submit.tap();
    await expect(page.getByTestId('egg-progress')).toHaveText('★★★');
    await page.getByTestId('next-task').tap();
    await expect(page.locator('.starling-reveal [data-form=bird]')).toHaveCSS(
      'animation-name',
      'none',
    );
    await expect(scene).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /你完成了/ })).toBeFocused();
    const stamps = page.getByRole('list', { name: '完成的任務' }).getByRole('listitem');
    await expect(stamps).toHaveCount(3);
    await expect(stamps.last()).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('button', { name: '再玩一次' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('walk to villagers, accept tasks in order and return without losing progress', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const map = page.getByTestId('village-stage');
  const submit = page.getByTestId('submit-answer');
  await expect(button('松鼠')).toBeEnabled();
  await button('松鼠').tap();
  await expect(page.getByRole('status')).toContainText('先去幫幫兔子村長');
  await expect(button('接受任務')).toHaveCount(0);
  await button('暫停').tap();
  await page.keyboard.press('Escape');
  const bounds = await map.boundingBox();
  if (!bounds) throw new Error('No map');
  await page.touchscreen.tap(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.4);
  await button('接受任務').tap();
  await expect(map).toHaveCount(0);
  await page.getByTestId('group-option-1').tap();
  await submit.tap();
  await button('回到村莊').tap();
  await expect(button('兔子村長')).toBeEnabled();
  await button('兔子村長').press('Enter');
  await expect(page.getByRole('status')).toContainText('下一站是松鼠');
  await button('松鼠').press('Enter');
  await button('接受任務').press('Enter');
  await expect(page.getByTestId('demo-progress')).toContainText('第 2 / 3');
  for (const n of [1, 2, 3])
    for (let i = 0; i < 4; i++) await button('放一個到第 ' + n + ' 籃').press('Enter');
  await submit.tap();
  await button('回到村莊').tap();
  await button('貓頭鷹').tap();
  await button('接受任務').tap();
  await button('第 1 籃右移').tap();
  await button('第 2 籃右移').tap();
  await submit.tap();
  await button('看看成果').tap();
  await expect(page.getByRole('heading', { name: /你完成了/ })).toBeVisible();
  await expect(page.getByText('小星仔孵出來了！')).toBeVisible();
  await button('再玩一次').tap();
  await expect(button('兔子村長')).toBeEnabled();
  await expect(page.getByRole('status')).toContainText('小星仔跟來了');
  for (const place of ['小橋', '蘑菇圈', '風車']) {
    await button(place).tap();
    await expect(page.getByRole('status')).toContainText('小星仔');
    await expect(page.locator('.village-message')).toHaveAttribute('data-walking', 'false');
  }
  await page.reload();
  await expect(page.getByRole('status')).toContainText('星星蛋');
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('walk animation pauses, resumes and releases its canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(DEMO_URL);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('風車').click();
  const message = page.locator('.village-message');
  await expect(message).toHaveAttribute('data-walking', 'true');
  await button('暫停').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await button('繼續探索').click();
  await expect(message).toContainText('麵粉', { timeout: 12000 });
  await button('開始冒險').click();
  await expect(page.getByTestId('village-stage')).toHaveCount(0);
  await expect(page.getByTestId('game-stage').locator('canvas')).toHaveCount(1);
});

test('terrain taps guide the player to the bridge and nearby villagers', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  await expect(page.getByRole('button', { name: '小橋' })).toBeEnabled();
  const canvas = page.getByTestId('village-stage').locator('canvas');
  for (const [x, y, label] of [
    [350, 580, '小橋'],
    [1170, 280, '貓頭鷹'],
    [510, 90, '松鼠'],
    [160, 265, '兔子村長'],
  ] as const) {
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('Missing village canvas');
    await canvas.tap({ position: { x: (bounds.width * x) / 1280, y: (bounds.height * y) / 720 } });
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('.village-message')).toHaveAttribute('data-walking', 'false');
  }
  await expect(page.getByRole('button', { name: '接受任務' })).toBeEnabled();
});

test('sound is opt-in, adjustable, and silenced when the page leaves', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      override createBufferSource() {
        const source = super.createBufferSource();
        const start = source.start.bind(source);
        source.start = (...args) => {
          document.documentElement.dataset.cue = String(source.buffer?.duration);
          start(...args);
        };
        return source;
      }
      override close() {
        document.documentElement.dataset.closed = 'yes';
        return super.close();
      }
    };
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('小橋').tap();
  await expect(page.getByRole('status')).toContainText('蝴蝶');
  const root = page.locator('html');
  await expect(root).not.toHaveAttribute('data-cue');
  await button('開啟音效').press('Enter');
  await expect(button('關閉音效')).toBeVisible();
  await button('小橋').tap();
  await expect(root).toHaveAttribute('data-cue', '3');
  await button('暫停').tap();
  const slider = page.getByRole('slider', { name: '音效音量' });
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('36');
  await page.keyboard.press('Escape');
  await button('開始冒險').tap();
  await touchTap(page, 'group-1');
  await page.getByTestId('submit-answer').tap();
  await expect(root).toHaveAttribute('data-cue', '0.68');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(root).toHaveAttribute('data-closed', 'yes');
  await button('暫停').tap();
  await expect(button('開啟音效')).toBeVisible();
  await expect(slider).toHaveValue('36');
});

test('village music loads on demand, loops independently and closes on exit', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      override createBufferSource() {
        const node = super.createBufferSource();
        const start = node.start.bind(node);
        node.start = (...args) => {
          if (node.loop && node.buffer && node.buffer.duration > 60) {
            const data = document.documentElement.dataset;
            data.music = String(Math.round(node.buffer.duration));
            data.playback = this.state;
            this.addEventListener('statechange', () => {
              data.playback = this.state;
            });
          }
          start(...args);
        };
        return node;
      }
    };
  });
  const tracks: string[] = [];
  page.on('request', (request) => {
    if (/\.(ogg|mp3)$/.test(request.url())) tracks.push(request.url());
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const root = page.locator('html');
  await expect(button('小橋')).toBeEnabled();
  expect(tracks).toHaveLength(0);
  await button('開啟音樂').tap();
  await expect(root).toHaveAttribute('data-music', '72', { timeout: 15000 });
  expect(tracks).toHaveLength(1);
  await expect(button('開啟音效')).toBeVisible();
  await button('暫停').tap();
  await expect(root).toHaveAttribute('data-playback', 'suspended');
  const slider = page.getByRole('slider', { name: '音樂音量' });
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('26');
  await expect(page.getByRole('slider', { name: '音效音量' })).toHaveValue('35');
  await button('繼續探索').tap();
  await expect(root).toHaveAttribute('data-playback', 'running');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(root).toHaveAttribute('data-playback', 'closed');
  await button('開啟音樂').press('Enter');
  await expect(root).toHaveAttribute('data-playback', 'running');
  await button('開始冒險').tap();
  await expect(root).toHaveAttribute('data-playback', 'closed');
});

test('village HUD keeps the map aligned after rotation and highlights the current task', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(DEMO_URL);
  await expect(page.getByRole('button', { name: '兔子村長' })).toBeEnabled();
  await expect(page.getByTestId('village-quest')).toContainText('找兔子村長');
  for (const [width, height] of [
    [844, 390],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    const stage = page.getByTestId('village-stage');
    await expect
      .poll(() =>
        stage.evaluate((el) => {
          const map = el.getBoundingClientRect(),
            canvas = el.querySelector('canvas')?.getBoundingClientRect();
          return canvas
            ? Math.max(
                Math.abs(canvas.width - map.width),
                Math.abs(canvas.height - map.height),
                Math.abs(canvas.x - map.x),
                Math.abs(canvas.y - map.y),
              )
            : Infinity;
        }),
      )
      .toBeLessThan(2);
    await expect(page.getByTestId('primary-button')).toBeInViewport({ ratio: 1 });
    const map = await stage.boundingBox();
    if (!map) throw new Error('Missing village stage');
    // Let Playwright wait for the rotated layout to settle before resolving the tap origin.
    await stage.tap({ position: { x: map.width * 0.2, y: map.height * 0.4 } });
    await expect(page.getByRole('button', { name: '接受任務' })).toBeVisible();
    await expect(page.getByTestId('primary-button')).toBeHidden();
    await page.getByRole('button', { name: '小橋' }).tap();
    await expect(page.getByRole('status')).toContainText('蝴蝶');
  }
});
