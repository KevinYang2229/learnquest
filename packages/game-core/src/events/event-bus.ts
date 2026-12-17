export type Handler<P> = (payload: P) => void;
export type Unsubscribe = () => void;

/** Members are function properties (not methods): they never use `this` and may be passed around. */
export interface EventBus<E extends object> {
  readonly on: <K extends keyof E>(event: K, handler: Handler<E[K]>) => Unsubscribe;
  readonly once: <K extends keyof E>(event: K, handler: Handler<E[K]>) => Unsubscribe;
  readonly emit: <K extends keyof E>(event: K, payload: E[K]) => void;
  /** Number of handlers for one event, or for all events when omitted. */
  readonly listenerCount: (event?: keyof E) => number;
  /** Removes every handler; afterwards `on` is a no-op and `emit` is ignored. */
  readonly dispose: () => void;
  readonly disposed: boolean;
}

export interface EventBusOptions {
  /** Called when a handler throws; other handlers still run. Defaults to console.error. */
  onError?: (error: unknown, event: PropertyKey) => void;
}

const noop: Unsubscribe = () => undefined;

/** Framework-free typed event bus (no Phaser, no React). */
export function createEventBus<E extends object>(options: EventBusOptions = {}): EventBus<E> {
  const handlers = new Map<keyof E, Set<Handler<never>>>();
  const onError =
    options.onError ?? ((error, event) => console.error(`[event-bus] ${String(event)}`, error));
  let disposed = false;

  function on<K extends keyof E>(event: K, handler: Handler<E[K]>): Unsubscribe {
    if (disposed) return noop;
    let set = handlers.get(event);
    if (!set) {
      set = new Set();
      handlers.set(event, set);
    }
    const stored = handler as Handler<never>;
    set.add(stored);
    return () => {
      const current = handlers.get(event);
      if (!current) return;
      current.delete(stored);
      if (current.size === 0) handlers.delete(event);
    };
  }

  return {
    on,
    once(event, handler) {
      const off = on(event, (payload) => {
        off();
        handler(payload);
      });
      return off;
    },
    emit(event, payload) {
      if (disposed) return;
      const set = handlers.get(event);
      if (!set) return;
      // Snapshot so handlers may (un)subscribe while being called.
      for (const handler of [...set] as Handler<E[typeof event]>[]) {
        try {
          handler(payload);
        } catch (error) {
          onError(error, event);
        }
      }
    },
    listenerCount(event) {
      if (event !== undefined) return handlers.get(event)?.size ?? 0;
      let total = 0;
      for (const set of handlers.values()) total += set.size;
      return total;
    },
    dispose() {
      disposed = true;
      handlers.clear();
    },
    get disposed() {
      return disposed;
    },
  };
}
