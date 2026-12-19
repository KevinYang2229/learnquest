import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { z } from 'zod';

// MODULE-DEPENDENCIES: browser bundles must never contain a secret / service role key.
const bundles = ['apps/game/dist', 'apps/game/dist-e2e', 'apps/admin/dist'];
// Staging is built on demand (ADR-029); check it whenever it exists.
const optionalBundles = ['apps/game/dist-staging'];
const shipped = [...bundles, ...optionalBundles.filter((dir) => existsSync(dir))];

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|html|css|json|txt)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Drops quotes and whitespace so minified literals, JSON strings and source compare alike. */
function squash(text: string): string {
  return text.replace(/[\s"'`\\]/g, '');
}

const ScoringFixture = z.object({
  levelId: z.string().min(1),
  rules: z.record(z.string(), z.unknown()),
});

/** Server-only answer keys (content/fixtures and content/t11 *scoring.json): what must never ship. */
function privateAnswers(): { file: string; levelId: string; needles: string[] }[] {
  return ['content/fixtures', 'content/t11']
    .flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)))
    .filter((file) => file.endsWith('scoring.json'))
    .map((file) => {
      const fixture = ScoringFixture.parse(JSON.parse(readFileSync(file, 'utf8')));
      const needles = Object.entries(fixture.rules).map(([taskId, rule]) =>
        squash(`${taskId}:${JSON.stringify(rule)}`),
      );
      needles.push(squash(`levelId:${fixture.levelId},rules:`));
      return { file, levelId: fixture.levelId, needles };
    });
}

test('browser bundles contain no secret Supabase key', () => {
  try {
    process.loadEnvFile('.env.local');
  } catch {
    // optional
  }
  const secret = process.env.SUPABASE_SECRET_KEY ?? '';
  for (const dir of shipped) {
    for (const file of files(dir)) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/sb_secret_[A-Za-z0-9_-]+/);
      if (secret !== '') expect(text.includes(secret), file).toBe(false);
    }
  }
});

// ACCEPTANCE-CHECKLIST G3: public assets and bundles contain no private answers.
// The guest demo answer key is public by design (ADR-019) and uses its own task ids.
test('browser bundles and public assets contain no private answer keys', () => {
  const answers = privateAnswers();
  expect(answers.length).toBeGreaterThan(0);
  for (const dir of [...shipped, 'apps/game/public', 'apps/admin/public']) {
    if (!existsSync(dir)) continue;
    for (const file of files(dir)) {
      const text = squash(readFileSync(file, 'utf8'));
      for (const { file: source, needles } of answers) {
        for (const needle of needles) {
          expect(text.includes(needle), `${file} leaks ${needle} from ${source}`).toBe(false);
        }
      }
    }
  }
});
