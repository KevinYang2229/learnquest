import { PAPER, toCssHex } from '@/game/config/phaser-theme';
import { fruitAt, trayAt } from './orchard';
import { bindTapOrDrag, makeZone } from './gestures';
import { compareGrid, rowLayout } from './layout';
import type { HitArea, TemplateContext, TemplateView } from './types';

/** compare: drag the star onto a group, or tap a group, to choose it. */
export function createCompareView(ctx: TemplateContext, groups: number[]): TemplateView {
  const { scene, theme, dispatch, invalidate } = ctx;
  const STAR = ctx.market ? { x: 640, y: 76, r: 60 } : { x: 640, y: 150, r: 40 };
  const cards = rowLayout(
    groups.length,
    ctx.market
      ? { top: 156, bottom: 692, maxItemWidth: 575, gap: 32 }
      : { top: 250, bottom: 690, maxItemWidth: 510 },
  );
  // Reserve the woven rim and keep apples clear of the rounded corners.
  const grids = compareGrid(
    groups,
    ctx.market ? cards.map((rect) => ({ ...rect, w: rect.w - 50, h: rect.h - 105 })) : cards,
  );
  const staticLayer = scene.add.container(0, 0);
  const dynamicLayer = scene.add.container(0, 0);
  let hits: HitArea[] = [];

  const choose = (group: number) => {
    dispatch({ type: 'select', group });
    invalidate();
  };

  cards.forEach((rect, index) => {
    const zone = scene.add
      .rectangle(rect.x, rect.y, rect.w, rect.h, PAPER)
      .setStrokeStyle(3, theme.ink, 0.3);
    makeZone(zone, { kind: 'group', index }, () => choose(index));
    zone.setAlpha(0.001);
    staticLayer.add(zone);
    staticLayer.add(trayAt(scene, rect));
    grids[index]?.forEach((dot) => {
      staticLayer.add(fruitAt(scene, dot));
    });
  });
  if (!ctx.market)
    staticLayer.add(
      scene.add
        .text(STAR.x + 70, STAR.y, '拖曳星星或點選一組', {
          color: toCssHex(theme.ink),
          fontSize: '30px',
        })
        .setOrigin(0, 0.5),
    );

  return {
    render(state) {
      if (state.kind !== 'compare') return;
      dynamicLayer.removeAll(true);
      hits = cards.map((rect, i) => ({ id: `group-${i}`, ...rect }));
      if (state.selected !== null) {
        const rect = cards[state.selected];
        if (rect) {
          dynamicLayer.add(
            ctx.market
              ? scene.add
                  .graphics()
                  .lineStyle(18, PAPER)
                  .strokeRoundedRect(rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h, 160)
                  .lineStyle(10, theme.brand)
                  .strokeRoundedRect(rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h, 160)
              : scene.add.rectangle(rect.x, rect.y, rect.w, rect.h).setStrokeStyle(10, theme.brand),
          );
          dynamicLayer.add(
            scene.add
              .star(rect.x, rect.y - rect.h / 2 + 4, 5, 14, 30, theme.brand)
              .setStrokeStyle(3, theme.ink),
          );
        }
      }
      const star = scene.add
        .star(STAR.x, STAR.y, 5, STAR.r * 0.5, STAR.r, theme.brand)
        .setStrokeStyle(ctx.market ? 8 : 3, ctx.market ? PAPER : theme.ink);
      if (state.status === 'interact') {
        bindTapOrDrag(star, {
          onTap: () => undefined,
          onDrop: (zone) => {
            if (zone.kind === 'group') choose(zone.index);
          },
        });
      }
      dynamicLayer.add(star);
      hits.push({ id: 'star', x: STAR.x, y: STAR.y, w: STAR.r * 2, h: STAR.r * 2 });
    },
    hitAreas: () => hits,
    destroy() {
      staticLayer.destroy(true);
      dynamicLayer.destroy(true);
    },
  };
}
