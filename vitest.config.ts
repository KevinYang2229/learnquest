import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/game', 'apps/admin', 'supabase/functions', 'tests/integration'],
    passWithNoTests: false,
  },
});
