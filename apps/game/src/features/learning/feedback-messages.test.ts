import type { LevelTask } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { DEMO_LEVEL } from './demo/demo-level';
import { feedbackMessage } from './feedback-messages';

function taskOfType(type: LevelTask['type']): LevelTask {
  const task = DEMO_LEVEL.tasks.find((t) => t.type === type);
  if (!task) throw new Error(`demo level has no ${type} task`);
  return task;
}
const compare = taskOfType('compare');
const distribute = taskOfType('distribute');
const order = taskOfType('order');

describe('feedbackMessage', () => {
  it('gives a specific, encouraging message per task type and code', () => {
    expect(feedbackMessage(compare, 'relation')).toContain('比較多');
    expect(feedbackMessage(distribute, 'relation')).toContain('一樣多');
    expect(feedbackMessage(order, 'relation')).toContain('由少到多');
    expect(feedbackMessage(distribute, 'quantity')).toContain('數一數');
    expect(feedbackMessage(distribute, 'correct')).toContain('答對了');
    expect(feedbackMessage(distribute, 'unknown')).toContain('提示');
  });

  it('never reveals numeric answers', () => {
    for (const task of DEMO_LEVEL.tasks) {
      for (const code of ['correct', 'quantity', 'relation', 'operation', 'unknown'] as const) {
        expect(feedbackMessage(task, code)).not.toMatch(/\d/);
      }
    }
  });
});
