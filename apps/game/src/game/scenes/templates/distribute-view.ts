import { PAPER, toCssHex } from '@/game/config/phaser-theme';
import type { InteractionState } from '@learnopia/game-core';
import { bindTapOrDrag, makeZone } from './gestures';
import { dotGrid, rowLayout, type Rect } from './layout';
import type { HitArea, TemplateContext, TemplateView } from './types';

type Selection = { from: 'pool' } | { from: 'basket'; index: number } | null;

const POOL: Rect = { x: 640, y: 200, w: 1200, h: 190 };

/**
 * distribute: drag an object from the pool into a basket, between baskets, or back to the pool.
 * Tap alternative: tap a source (pool object / basket object) then a destination;
 * tapping a basket with nothing selected places one object from the pool.
 */
export function createDistributeView(ctx: TemplateContext, targets: number): TemplateView {
  const { scene, theme, dispatch, invalidate } = ctx;
  const baskets = rowLayout(targets, { top: 340, bottom: 690 });
  const staticLayer = scene.add.container(0, 0);
  const dynamicLayer = scene.add.container(0, 0);
  let selection: Selection = null;
  let hits: HitArea[] = [];

  const act = (action: Parameters<typeof dispatch>[0]) => {
    selection = null;
    dispatch(action);
    invalidate();
  };

  const poolZone = scene.add
    .rectangle(POOL.x, POOL.y, POOL.w, POOL.h, PAPER)
    .setStrokeStyle(3, theme.ink, 0.3);
  makeZone(poolZone, { kind: 'pool', index: 0 }, () => {
    if (selection?.from === 'basket') act({ type: 'remove', target: selection.index });
  });
  staticLayer.add(poolZone);

  baskets.forEach((rect, index) => {
    const zone = scene.add
      .rectangle(rect.x, rect.y, rect.w, rect.h, PAPER)
      .setStrokeStyle(4, theme.brand);
    makeZone(zone, { kind: 'basket', index }, () => tapBasket(index));
    staticLayer.add(zone);
  });

  function tapBasket(index: number) {
    if (selection?.from === 'basket' && selection.index !== index) {
      act({ type: 'move', from: selection.index, to: index });
    } else {
      act({ type: 'place', target: index });
    }
  }

  function dropOn(source: Exclude<Selection, null>, zone: { kind: string; index: number }) {
    if (zone.kind === 'basket') {
      act(
        source.from === 'pool'
          ? { type: 'place', target: zone.index }
          : { type: 'move', from: source.index, to: zone.index },
      );
    } else if (zone.kind === 'pool' && source.from === 'basket') {
      act({ type: 'remove', target: source.index });
    }
  }

  function draw(state: InteractionState) {
    if (state.kind !== 'distribute') return;
    dynamicLayer.removeAll(true);
    hits = [{ id: 'pool-zone', ...POOL }];
    const locked = state.status !== 'interact';
    const poolSelected = selection?.from === 'pool';

    dotGrid(state.pool, POOL, 18).forEach((dot, i) => {
      const token = scene.add
        .circle(dot.x, dot.y, dot.r, theme.brand)
        .setStrokeStyle(poolSelected ? 4 : 2, theme.ink);
      if (!locked) {
        bindTapOrDrag(token, {
          onTap: () => {
            selection = poolSelected ? null : { from: 'pool' };
            invalidate();
          },
          onDrop: (zone) => dropOn({ from: 'pool' }, zone),
        });
      }
      dynamicLayer.add(token);
      hits.push({ id: `pool-token-${i}`, x: dot.x, y: dot.y, w: dot.r * 2, h: dot.r * 2 });
    });

    baskets.forEach((rect, b) => {
      hits.push({ id: `basket-${b}`, ...rect });
      const count = state.counts[b] ?? 0;
      const selected = selection?.from === 'basket' && selection.index === b;
      const inner: Rect = { x: rect.x, y: rect.y - 20, w: rect.w, h: rect.h - 60 };
      dotGrid(count, inner, 16).forEach((dot, i) => {
        const token = scene.add
          .circle(dot.x, dot.y, dot.r, theme.brand)
          .setStrokeStyle(selected ? 4 : 2, theme.ink);
        if (!locked) {
          bindTapOrDrag(token, {
            onTap: () => {
              if (selection && !(selection.from === 'basket' && selection.index === b)) {
                tapBasket(b);
              } else {
                selection = selected ? null : { from: 'basket', index: b };
                invalidate();
              }
            },
            onDrop: (zone) => dropOn({ from: 'basket', index: b }, zone),
          });
        }
        dynamicLayer.add(token);
        hits.push({ id: `basket-${b}-dot-${i}`, x: dot.x, y: dot.y, w: dot.r * 2, h: dot.r * 2 });
      });
      dynamicLayer.add(
        scene.add
          .text(rect.x, rect.y + rect.h / 2 - 26, String(count), {
            color: toCssHex(theme.ink),
            fontSize: '32px',
            fontStyle: 'bold',
          })
          .setOrigin(0.5),
      );
    });
  }

  return {
    render(state) {
      if (state.status !== 'interact') selection = null;
      draw(state);
    },
    hitAreas: () => hits,
    destroy() {
      staticLayer.destroy(true);
      dynamicLayer.destroy(true);
    },
  };
}
