import { loadLevelWithScoring } from '@learnquest/contracts';
import { grade } from '@learnquest/learning';
import { describe, expect, it } from 'vitest';
import { readFixture } from '../support/content-fixtures';

/** Every fixture's own expected answer must grade as correct (content ⇄ scoring consistency). */
describe.each([
  ['equal-groups.json', 'scoring.json'],
  ['compare-order-01.json', 'compare-order-01.scoring.json'],
])('grading fixture %s', (levelFile, scoringFile) => {
  it('grades the authored answer of every task as correct', async () => {
    const loaded = loadLevelWithScoring(
      await readFixture(levelFile),
      await readFixture(scoringFile),
    );
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues));
    const { level, scoring } = loaded.value;
    for (const task of level.tasks) {
      const rule = scoring.rules[task.id];
      if (!rule) throw new Error(`missing rule ${task.id}`);
      const response =
        'expectedCounts' in rule
          ? { kind: 'distribute', counts: rule.expectedCounts }
          : 'expectedIndex' in rule
            ? { kind: 'compare', selectedIndex: rule.expectedIndex }
            : { kind: 'order', sequence: rule.expectedOrder };
      expect(grade(task, response, rule), task.id).toMatchObject({ ok: true, correct: true });
    }
  });
});
