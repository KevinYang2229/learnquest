import type { OrderDirection } from '@learnopia/contracts';

import { PAPER, toCssHex } from '@/game/config/phaser-theme';
import { bindTapOrDrag, makeZone } from './gestures';
import { dotGrid, rowLayout } from './layout';
import type { HitArea, TemplateContext, TemplateView } from './types';

/**
 * order: drag a card onto another position to swap them, or tap two cards to swap.
 * Positions are drop zones; cards sit on top of them.
 */
export function createOrderView(
  ctx: TemplateContext,
  groupCount: number,
  direction: OrderDirection,
): TemplateView {
  const { scene, theme, dispatch, invalidate } = ctx;
  const slots = rowLayout(groupCount, { top: 220, bottom: 640, maxItemWidth: 220 });
  const staticLayer = scene.add.container(0, 0);
  const dynamicLayer = scene.add.container(0, 0);
  let held: number | null = null;
  let hits: HitArea[] = [];

  const swap = (a: number, b: number) => {
    held = null;
    dispatch({ type: 'swap', a, b });
    invalidate();
  };
  const tapPosition = (position: number) => {
    if (held === null) {
      held = position;
    } else if (held === position) {
      held = null;
    } else {
      swap(held, position);
      return;
    }
    invalidate();
  };

  slots.forEach((rect, position) => {
    const zone = scene.add
      .rectangle(rect.x, rect.y, rect.w + 8, rect.h + 8, theme.surface)
      .setStrokeStyle(2, theme.ink, 0.25);
    makeZone(zone, { kind: 'slot', index: position }, () => tapPosition(position));
    staticLayer.add(zone);
    staticLayer.add(
      scene.add
        .text(rect.x, rect.y + rect.h / 2 + 30, String(position + 1), {
          color: toCssHex(theme.ink),
          fontSize: '28px',
        })
        .setOrigin(0.5),
    );
  });
  staticLayer.add(
    scene.add
      .text(640, 150, direction === 'ascending' ? '由少排到多  →' : '由多排到少  →', {
        color: toCssHex(theme.ink),
        fontSize: '32px',
        fontStyle: 'bold',
      })
      .setOrigin(0.5),
  );

  return {
    render(state) {
      if (state.kind !== 'order') return;
      if (state.status !== 'interact') held = null;
      dynamicLayer.removeAll(true);
      hits = [];
      state.sequence.forEach((group, position) => {
        const rect = slots[position];
        if (!rect) return;
        const card = scene.add.container(rect.x, rect.y);
        const isHeld = held === position;
        const bg = scene.add
          .rectangle(0, 0, rect.w, rect.h, PAPER)
          .setStrokeStyle(isHeld ? 8 : 3, theme.brand);
        card.add(bg);
        dotGrid(state.groups[group] ?? 0, { x: 0, y: 0, w: rect.w, h: rect.h }, 20).forEach(
          (dot) => {
            card.add(
              scene.add.circle(dot.x, dot.y, dot.r, theme.brand).setStrokeStyle(2, theme.ink),
            );
          },
        );
        card.setSize(rect.w, rect.h);
        if (state.status === 'interact') {
          bindTapOrDrag(card, {
            onTap: () => tapPosition(position),
            onDrop: (zone) => {
              if (zone.kind === 'slot' && zone.index !== position) swap(position, zone.index);
            },
          });
        }
        dynamicLayer.add(card);
        hits.push({ id: `card-${position}`, ...rect });
      });
    },
    hitAreas: () => hits,
    destroy() {
      staticLayer.destroy(true);
      dynamicLayer.destroy(true);
    },
  };
}
