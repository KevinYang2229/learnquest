import * as Phaser from 'phaser';

export interface ZoneTag {
  kind: string;
  index: number;
}

const ZONE_KEY = 'lp-zone';

/**
 * Per-scene guard.
 * - Once a drag starts, every tap is suppressed until the next pointer down. Without it,
 *   releasing a drag over another object (e.g. a card higher in the same container) would
 *   also count as a tap on that object.
 * - A tap needs the press to start on the same object, on the canvas itself. Phaser listens
 *   on window and hit-tests presses on DOM elements drawn over the canvas (e.g. a dialog button
 *   above a basket); without this, that click would also select the basket underneath.
 */
interface Guard {
  suppressTaps: boolean;
  pressed: Set<Phaser.GameObjects.GameObject>;
}
const dragGuards = new WeakMap<Phaser.Scene, Guard>();

function guardFor(scene: Phaser.Scene): Guard {
  let guard = dragGuards.get(scene);
  if (!guard) {
    const created: Guard = { suppressTaps: false, pressed: new Set() };
    const reset = () => {
      created.suppressTaps = false;
    };
    // Phaser emits object-level up events before the scene-level one, so taps are decided first.
    const release = () => {
      created.pressed.clear();
    };
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, reset);
    scene.input.on(Phaser.Input.Events.POINTER_UP, release);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.off(Phaser.Input.Events.POINTER_DOWN, reset);
      scene.input.off(Phaser.Input.Events.POINTER_UP, release);
      dragGuards.delete(scene);
    });
    dragGuards.set(scene, created);
    guard = created;
  }
  return guard;
}

/** True when the press began on the game canvas, not on DOM drawn over it. */
function onCanvas(obj: Phaser.GameObjects.GameObject, pointer: Phaser.Input.Pointer): boolean {
  return pointer.downElement === obj.scene.game.canvas;
}

/** Calls `onTap` only for a press and release that both land on `obj`. */
function onTapOf(obj: Phaser.GameObjects.GameObject, guard: Guard, onTap: () => void): void {
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
    if (onCanvas(obj, pointer)) guard.pressed.add(obj);
  });
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    if (guard.pressed.has(obj) && !guard.suppressTaps) onTap();
  });
}

/** Marks a game object as a drop zone and tap target identified by `tag`. */
export function makeZone(obj: Phaser.GameObjects.Rectangle, tag: ZoneTag, onTap: () => void): void {
  obj.setData(ZONE_KEY, tag);
  const guard = guardFor(obj.scene);
  obj.setInteractive({ dropZone: true, useHandCursor: true });
  onTapOf(obj, guard, onTap);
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
  // A drag that began on DOM over the canvas is ignored: the object stays put and drops nothing.
  let foreign = false;
  obj.setInteractive({ draggable: true, useHandCursor: true });
  obj.on(Phaser.Input.Events.GAMEOBJECT_DRAG_START, (pointer: Phaser.Input.Pointer) => {
    foreign = !onCanvas(obj, pointer);
    if (foreign) return;
    guard.suppressTaps = true;
    originX = obj.x;
    originY = obj.y;
    // Draw above siblings while dragging (depth has no effect inside a container).
    obj.parentContainer?.bringToTop(obj);
  });
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DRAG,
    (_pointer: Phaser.Input.Pointer, x: number, y: number) => {
      if (!foreign) obj.setPosition(x, y);
    },
  );
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DROP,
    (_pointer: Phaser.Input.Pointer, target: Phaser.GameObjects.GameObject) => {
      const tag = zoneTag(target);
      if (tag && !foreign) handlers.onDrop(tag);
    },
  );
  obj.on(
    Phaser.Input.Events.GAMEOBJECT_DRAG_END,
    (_pointer: Phaser.Input.Pointer, _x: number, _y: number, dropped: boolean) => {
      if (foreign) {
        foreign = false;
        return;
      }
      if (!dropped) obj.setPosition(originX, originY);
    },
  );
  onTapOf(obj, guard, handlers.onTap);
}
