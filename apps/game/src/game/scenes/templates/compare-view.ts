import { PAPER, toCssHex } from '@/game/config/phaser-theme';
import { bindTapOrDrag, makeZone } from './gestures';
import { dotGrid, rowLayout } from './layout';
import type { HitArea, TemplateContext, TemplateView } from './types';

const STAR = { x: 640, y: 150, r: 40 };

/** compare: drag the star onto a group, or tap a group, to choose it. */
export function createCompareView(ctx: TemplateContext, groups: number[]): TemplateView {
  const { scene, theme, dispatch, invalidate } = ctx;
  const cards = rowLayout(groups.length, { top: 250, bottom: 690, maxItemWidth: 300 });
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
    staticLayer.add(zone);
    dotGrid(groups[index] ?? 0, { ...rect, h: rect.h - 40 }, 22).forEach((dot) => {
      staticLayer.add(
        scene.add.circle(dot.x, dot.y, dot.r, theme.brand).setStrokeStyle(2, theme.ink),
      );
    });
  });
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
            scene.add.rectangle(rect.x, rect.y, rect.w, rect.h).setStrokeStyle(10, theme.brand),
          );
          dynamicLayer.add(
            scene.add
              .star(rect.x, rect.y - rect.h / 2 + 4, 5, 14, 30, theme.brand)
              .setStrokeStyle(3, theme.ink),
          );
        }
      }
      const star = scene.add
        .star(STAR.x, STAR.y, 5, 18, STAR.r, theme.brand)
        .setStrokeStyle(3, theme.ink);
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
