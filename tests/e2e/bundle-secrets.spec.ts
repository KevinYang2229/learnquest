import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// MODULE-DEPENDENCIES: browser bundles must never contain a secret / service role key.
const bundles = ['apps/game/dist', 'apps/game/dist-e2e', 'apps/admin/dist'];

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|html|css)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

test('browser bundles contain no secret Supabase key', () => {
  try {
    process.loadEnvFile('.env.local');
  } catch {
    // optional
  }
  const secret = process.env.SUPABASE_SECRET_KEY ?? '';
  for (const dir of bundles) {
    for (const file of files(dir)) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/sb_secret_[A-Za-z0-9_-]+/);
      if (secret !== '') expect(text.includes(secret), file).toBe(false);
    }
  }
});
