import { loadLevelWithScoring, parseLevel } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { readFixture } from '../support/content-fixtures';

describe('content/fixtures', () => {
  it('equal-groups.json is valid public level content', async () => {
    const result = parseLevel(await readFixture('equal-groups.json'));
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });

  it('equal-groups.json and scoring.json are consistent and the answer is reachable', async () => {
    const result = loadLevelWithScoring(
      await readFixture('equal-groups.json'),
      await readFixture('scoring.json'),
    );
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });

  it('compare-order-01 public and private fixtures are consistent', async () => {
    const result = loadLevelWithScoring(
      await readFixture('compare-order-01.json'),
      await readFixture('compare-order-01.scoring.json'),
    );
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });

  it.each(['equal-groups.json', 'compare-order-01.json'])(
    '%s contains no private scoring fields',
    async (name) => {
      const raw = JSON.stringify(await readFixture(name));
      expect(raw).not.toMatch(/expectedCounts|expectedIndex|expectedOrder/);
    },
  );

  it('rejects path traversal in fixture names', async () => {
    await expect(readFixture('../../package.json')).rejects.toThrow('Invalid fixture name');
  });
});
