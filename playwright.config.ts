import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against production builds (`pnpm build` first).
 * marketing: next start :3100, game: vite preview :4173, admin: vite preview :4174.
 * game-e2e (:4175) is a separate `--mode e2e` build exposing read-only leak diagnostics.
 */
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI has no GPU: WebGL runs in SwiftShader and two parallel game pages starve the 4-vCPU runner
  // (clicks took ~2s and canvas specs timed out). One worker keeps CI deterministic.
  ...(process.env.CI ? { workers: 1 } : {}),
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @learnquest/marketing start',
      url: 'http://localhost:3100',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm --filter @learnquest/game preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm --filter @learnquest/admin preview',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        'pnpm --filter @learnquest/game build:e2e && pnpm --filter @learnquest/game preview:e2e',
      url: 'http://localhost:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
