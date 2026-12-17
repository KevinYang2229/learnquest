import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from './event-bus';

interface Events {
  ping: { n: number };
  pong: { s: string };
}

describe('createEventBus', () => {
  it('delivers typed payloads and unsubscribes', () => {
    const bus = createEventBus<Events>();
    const handler = vi.fn();
    const off = bus.on('ping', handler);
    bus.emit('ping', { n: 1 });
    off();
    bus.emit('ping', { n: 2 });
    expect(handler).toHaveBeenCalledExactlyOnceWith({ n: 1 });
    expect(bus.listenerCount()).toBe(0);
  });

  it('once fires a single time and leaves no listener', () => {
    const bus = createEventBus<Events>();
    const handler = vi.fn();
    bus.once('pong', handler);
    bus.emit('pong', { s: 'a' });
    bus.emit('pong', { s: 'b' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('pong')).toBe(0);
  });

  it('counts listeners per event and in total', () => {
    const bus = createEventBus<Events>();
    bus.on('ping', () => undefined);
    bus.on('ping', () => undefined);
    bus.on('pong', () => undefined);
    expect(bus.listenerCount('ping')).toBe(2);
    expect(bus.listenerCount()).toBe(3);
  });

  it('lets handlers unsubscribe during emit without skipping others', () => {
    const bus = createEventBus<Events>();
    const second = vi.fn();
    const off = bus.on('ping', () => off());
    bus.on('ping', second);
    bus.emit('ping', { n: 1 });
    expect(second).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('ping')).toBe(1);
  });

  it('isolates handler errors', () => {
    const onError = vi.fn();
    const bus = createEventBus<Events>({ onError });
    const after = vi.fn();
    bus.on('ping', () => {
      throw new Error('boom');
    });
    bus.on('ping', after);
    bus.emit('ping', { n: 1 });
    expect(after).toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'ping');
  });

  it('ignores subscriptions and emits after dispose', () => {
    const bus = createEventBus<Events>();
    const handler = vi.fn();
    bus.on('ping', handler);
    bus.dispose();
    const off = bus.on('ping', handler);
    bus.emit('ping', { n: 1 });
    off();
    expect(handler).not.toHaveBeenCalled();
    expect(bus.listenerCount()).toBe(0);
    expect(bus.disposed).toBe(true);
  });
});
