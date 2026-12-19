import { readdir, readFile } from 'node:fs/promises';
import { loadLevelWithScoring } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';

/**
 * content/t11: the ten T11 levels from docs/03-learning/T11-LEVEL-PLAN.md (ADR-039). Unreviewed,
 * DEV-only content; like the fixtures it must never enter a browser bundle.
 */
const dir = new URL('../../content/t11/', import.meta.url);

async function read(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(name, dir), 'utf8')) as unknown;
}

const PLAN = [
  ['add-compare-01', 2, 4],
  ['add-compare-02', 2, 4],
  ['add-compare-03', 2, 4],
  ['add-compare-04', 2, 4],
  ['multiply-groups-01', 2, 4],
  ['multiply-groups-02', 2, 4],
  ['multiply-groups-03', 2, 4],
  ['division-share-01', 3, 4],
  ['division-share-02', 3, 4],
  ['division-share-03', 3, 4],
] as const;

describe('content/t11 (ADR-039)', () => {
  it('holds exactly the ten planned levels, each with its scoring file', async () => {
    const files = (await readdir(dir)).sort();
    expect(files).toEqual(
      PLAN.flatMap(([slug]) => [`${slug}.json`, `${slug}.scoring.json`]).sort(),
    );
  });

  it.each(PLAN)(
    '%s passes the release validation with the planned grade and size',
    async (slug, grade, tasks) => {
      const result = loadLevelWithScoring(
        await read(`${slug}.json`),
        await read(`${slug}.scoring.json`),
      );
      expect(result.ok, JSON.stringify(result)).toBe(true);
      if (!result.ok) return;
      expect(result.value.level.levelId).toBe(slug);
      expect(result.value.level.grade).toBe(grade);
      expect(result.value.level.tasks).toHaveLength(tasks);
    },
  );

  // 108 課綱 N-2-9：二年級的分裝與平分「不列除式，不用『除』的名稱」（除法在三年級 N-3-4）。
  it.each(PLAN.filter(([, grade]) => grade === 2))(
    '%s (grade 2) never shows a division sign or the word 除',
    async (slug) => {
      const text = JSON.stringify(await read(`${slug}.json`));
      expect(text).not.toMatch(/[÷除]/u);
    },
  );
});
