import { describe, expect, it } from 'vitest';
import { GAME_EVENT_NAMES, type GameEventName } from './game-events';

describe('game event contract', () => {
  it('lists every event exactly once', () => {
    expect(new Set(GAME_EVENT_NAMES).size).toBe(GAME_EVENT_NAMES.length);
  });

  it('covers all keys of GameEvents', () => {
    // Compile-time exhaustiveness: adding an event without listing it fails typecheck.
    const all: Record<GameEventName, true> = {
      'level:ready': true,
      'interaction:state': true,
      'task:submit': true,
      'scene:dispose': true,
      'task:start': true,
      'interaction:action': true,
      'task:feedback': true,
      'level:complete': true,
    };
    expect([...GAME_EVENT_NAMES].sort()).toEqual(Object.keys(all).sort());
  });
});
