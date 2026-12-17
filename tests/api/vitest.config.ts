import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Runs the Edge API handler in-process against the DEV Supabase project in .env.local.
export default defineConfig({
  test: {
    name: 'api',
    include: ['tests/api/**/*.test.ts'],
    env: loadEnv('test', process.cwd(), 'SUPABASE_'),
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
