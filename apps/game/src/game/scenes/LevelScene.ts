import type { InteractionAction, LevelTask } from '@learnquest/contracts';
import {
  createInteraction,
  createSceneScope,
  reduceInteraction,
  reopenInteraction,
  toResponse,
  toSnapshot,
  type InteractionState,
  type ScenePort,
  type SceneScope,
} from '@learnquest/game-core';
import * as Phaser from 'phaser';
import { GAME_WIDTH, SCENE_KEYS } from '@/game/config/constants';
import { toCssHex, type PhaserTheme } from '@/game/config/phaser-theme';
import { createTemplateView, type HitArea, type TemplateView } from './templates';

export interface LevelData {
  levelId: string;
}

interface ActiveTask {
  task: LevelTask;
  state: InteractionState;
  view: TemplateView;
  /** clientEventId of the pending submission; reused if the same answer is resent. */
  pendingEventId: string | null;
}

/**
 * Generic level scene. Owns the interaction state for the current task (Phaser owns object
 * manipulation); React receives read-only snapshots and sends intents through the port.
 */
export class LevelScene extends Phaser.Scene {
  private scope: SceneScope | undefined;
  private levelId = '';
  private active: ActiveTask | null = null;
  private prompt: Phaser.GameObjects.Text | undefined;
  private dirty = false;
  /**
   * `game.loop.frame` from which the last render's game objects take input. Phaser hit-tests DOM
   * pointer events at once, but objects made interactive during a step join the hit list only in
   * the next step's preUpdate; the frame counter grows after each step.
   */
  private inputReadyFrame = 0;

  constructor(
    private readonly port: ScenePort,
    private readonly theme: PhaserTheme,
    private readonly market = false,
  ) {
    super(SCENE_KEYS.level);
  }

  init(data: LevelData): void {
    this.levelId = data.levelId;
    this.active = null;
    this.dirty = false;
  }

  create(): void {
    const scope = createSceneScope(this, this.port);
    this.scope = scope;
    if (!this.market) this.cameras.main.setBackgroundColor(this.theme.surface);
    this.input.dragDistanceThreshold = 12;
    this.prompt = this.add
      .text(GAME_WIDTH / 2, 50, '', {
        color: toCssHex(this.theme.ink),
        fontSize: '36px',
        fontStyle: 'bold',
        wordWrap: { width: GAME_WIDTH - 80 },
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    scope.listen('task:start', ({ task }) => this.startTask(task));
    scope.listen('interaction:action', ({ taskId, action }) => {
      if (this.active?.task.id === taskId) this.apply(action);
    });
    scope.listen('task:feedback', ({ taskId, clientEventId, correct }) => {
      const active = this.active;
      if (!active || active.task.id !== taskId || active.pendingEventId !== clientEventId) return;
      active.pendingEventId = null;
      if (!correct) this.setState(reopenInteraction(active.state));
    });
    scope.listen('level:complete', () => {
      this.clearTask();
      this.prompt?.setText('完成！');
    });
    // On shutdown Phaser's display list has already destroyed every game object:
    // only drop references here, never call methods on destroyed objects.
    scope.track(() => {
      this.active = null;
      this.prompt = undefined;
      this.dirty = false;
    });

    this.port.emit('level:ready', { levelId: this.levelId });
  }

  override update(): void {
    if (!this.dirty || !this.active) return;
    this.dirty = false;
    this.renderActive();
  }

  /**
   * Logical-coordinate hit areas of the current task (E2E diagnostics). Empty until what is drawn
   * matches the state and can be tapped, so a test never taps a stale or not yet live object.
   */
  hitAreas(): HitArea[] {
    if (!this.active || this.dirty || this.game.loop.frame < this.inputReadyFrame) return [];
    return this.active.view.hitAreas();
  }

  private renderActive(): void {
    if (!this.active) return;
    this.active.view.render(this.active.state);
    // Rendered in step N (frame reads N): step N+1 inserts the objects, after which frame reads
    // N+2. Outside a step (a new task) one step would do; waiting one more is harmless.
    this.inputReadyFrame = this.game.loop.frame + 2;
  }

  private startTask(task: LevelTask): void {
    this.clearTask();
    const view = createTemplateView(
      {
        scene: this,
        market: this.market,
        theme: this.theme,
        dispatch: (action) => this.apply(action),
        invalidate: () => {
          this.dirty = true;
        },
      },
      task,
    );
    this.active = { task, state: createInteraction(task), view, pendingEventId: null };
    this.prompt?.setText(this.market ? '' : task.prompt);
    this.renderActive();
    this.publish();
  }

  private apply(action: InteractionAction): void {
    const active = this.active;
    if (!active) return;
    const next = reduceInteraction(active.state, action);
    if (next === active.state) return;
    this.setState(next);
    if (action.type === 'submit' && next.status === 'submitted') {
      active.pendingEventId = crypto.randomUUID();
      this.port.emit('task:submit', {
        taskId: active.task.id,
        clientEventId: active.pendingEventId,
        response: toResponse(next),
      });
    }
  }

  private setState(state: InteractionState): void {
    if (!this.active || state === this.active.state) return;
    this.active.state = state;
    this.dirty = true;
    this.publish();
  }

  private publish(): void {
    if (!this.active) return;
    this.port.emit('interaction:state', {
      taskId: this.active.task.id,
      state: toSnapshot(this.active.state),
    });
  }

  private clearTask(): void {
    this.active?.view.destroy();
    this.active = null;
    this.prompt?.setText('');
  }

  /** Active cleanups for this run (diagnostics/tests). */
  get trackedCount(): number {
    return this.scope?.size ?? 0;
  }
}
