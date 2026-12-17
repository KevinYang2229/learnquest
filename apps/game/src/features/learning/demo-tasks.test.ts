import { parseLevel } from '@learnopia/contracts';
import { describe, expect, it } from 'vitest';
import { DEMO_LEVEL_ID, DEMO_TASKS } from './demo-tasks';

describe('public demo tasks', () => {
  it('are valid public level content (schema + semantic checks)', () => {
    const result = parseLevel({
      schemaVersion: 1,
      levelId: DEMO_LEVEL_ID,
      grade: 3,
      tasks: DEMO_TASKS,
    });
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });

  it('cover every template type', () => {
    expect(new Set(DEMO_TASKS.map((t) => t.type))).toEqual(
      new Set(['distribute', 'compare', 'order']),
    );
  });
});
