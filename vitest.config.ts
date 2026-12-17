import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/game', 'apps/admin', 'tests/integration'],
    passWithNoTests: false,
  },
});
