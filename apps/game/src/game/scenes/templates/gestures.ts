import * as Phaser from 'phaser';

export interface ZoneTag {
  kind: string;
  index: number;
}

const ZONE_KEY = 'lp-zone';

/**
 * Per-scene guard: once a drag starts, every tap is suppressed until the next pointer down.
 * Without it, releasing a drag over another object (e.g. a card higher in the same container)
 * would also count as a tap on that object.
 */
const dragGuards = new WeakMap<Phaser.Scene, { suppressTaps: boolean }>();

function guardFor(scene: Phaser.Scene): { suppressTaps: boolean } {
  let guard = dragGuards.get(scene);
  if (!guard) {
    const created = { suppressTaps: false };
    const reset = () => {
      created.suppressTaps = false;
    };
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, reset);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.off(Phaser.Input.Events.POINTER_DOWN, reset);
      dragGuards.delete(scene);
    });
    dragGuards.set(scene, created);
    guard = created;
  }
  return guard;
}

/** Marks a game object as a drop zone and tap target identified by `tag`. */
export function makeZone(obj: Phaser.GameObjects.Rectangle, tag: ZoneTag, onTap: () => void): void {
  obj.setData(ZONE_KEY, tag);
  const guard = guardFor(obj.scene);
  obj.setInteractive({ dropZone: true, useHandCursor: true });
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    if (!guard.suppressTaps) onTap();
  });
}

export function zoneTag(obj: Phaser.GameObjects.GameObject): ZoneTag | undefined {
  const tag: unknown = obj.getData(ZONE_KEY);
  if (typeof tag !== 'object' || tag === null) return undefined;
  const { kind, index } = tag as Partial<ZoneTag>;
  return typeof kind === 'string' && typeof index === 'number' ? { kind, index } : undefined;
}

export interface GestureHandlers {
  onTap: () => void;
  onDrop: (zone: ZoneTag) => void;
}

/**
 * Makes an object both tappable and draggable. A press that turns into a drag never also
 * counts as a tap; an object dropped outside any zone snaps back.
 */
export function bindTapOrDrag(
  obj: Phaser.GameObjects.Shape | Phaser.GameObjects.Container,
  handlers: GestureHandlers,
): void {
  const guard = guardFor(obj.scene);
  let originX = obj.x;
  let originY = obj.y;
  obj.setInteractive({ draggable: true, useHandCursor: true });
  obj.on(Phaser.Input.Events.GAMEOBJECT_DRAG_START, () => {
    guard.suppressTaps = true;
    originX = obj.x;
    originY = obj.y;
    // Draw above siblings while dragging (depth has no effect inside a container).
    obj.parentContainer?.bringToTop(obj);
  });
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DRAG,
    (_pointer: Phaser.Input.Pointer, x: number, y: number) => {
      obj.setPosition(x, y);
    },
  );
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DROP,
    (_pointer: Phaser.Input.Pointer, target: Phaser.GameObjects.GameObject) => {
      const tag = zoneTag(target);
      if (tag) handlers.onDrop(tag);
    },
  );
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DRAG_END,
    (_pointer: Phaser.Input.Pointer, _x: number, _y: number, dropped: boolean) => {
      if (!dropped) obj.setPosition(originX, originY);
    },
  );
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    if (!guard.suppressTaps) handlers.onTap();
  });
}
