import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Runs against the DEV Supabase project in .env.local (never staging/production).
// Kept out of the default `pnpm test` because it needs network access and the secret key.
export default defineConfig({
  test: {
    name: 'rls',
    include: ['tests/rls/**/*.test.ts'],
    env: loadEnv('test', process.cwd(), 'SUPABASE_'),
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
