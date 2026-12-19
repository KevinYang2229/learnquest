import type { InteractionAction } from '@learnquest/contracts';
import type { InteractionState } from '@learnquest/game-core';
import type * as Phaser from 'phaser';
import type { PhaserTheme } from '@/game/config/phaser-theme';
import type { Rect } from './layout';

/** Logical-coordinate rect of an interactive object, exposed for E2E diagnostics only. */
export interface HitArea extends Rect {
  id: string;
}

export interface TemplateContext {
  scene: Phaser.Scene;
  market: boolean;
  theme: PhaserTheme;
  dispatch: (action: InteractionAction) => void;
  /**
   * Requests a redraw on the next frame. Views never redraw synchronously inside an input
   * handler, because redrawing destroys the object whose event is being processed.
   */
  invalidate: () => void;
}

/** Renders one task template from state and turns gestures into InteractionActions. */
export interface TemplateView {
  render(state: InteractionState): void;
  hitAreas(): HitArea[];
  destroy(): void;
}
