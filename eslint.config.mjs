import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Deep imports into workspace packages are forbidden: use public exports only.
const deepImportPatterns = [
  {
    group: ['@learnquest/*/*', '!@learnquest/ui/styles.css'],
    message: 'Import workspace packages through their public exports only (MODULE-DEPENDENCIES).',
  },
  {
    group: ['**/apps/*/**', '**/packages/*/**'],
    message: 'No relative paths across apps/packages; use @learnquest/* public exports.',
  },
];

const supabase = ['@supabase/*'];
const phaser = ['phaser', 'phaser/*'];
const react = ['react', 'react/*', 'react-dom', 'react-dom/*'];

/** Builds a no-restricted-imports rule for one module (MODULE-DEPENDENCIES table). */
function boundary(files, forbidden, reason) {
  return {
    files,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [...deepImportPatterns, { group: forbidden, message: reason }],
        },
      ],
    },
  };
}

export default tseslint.config(
  {
    ignores: [
      'backup/**',
      'docs/**',
      'contracts/**',
      'content/**',
      '**/dist/**',
      '**/dist-e2e/**',
      '**/dist-staging/**',
      '**/.next/**',
      '**/next-env.d.ts',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-imports': ['error', { patterns: deepImportPatterns }],
    },
  },
  {
    // Plain JS config files are not part of any tsconfig: lint them without type information.
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['**/*.tsx'],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ['apps/marketing/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/marketing' } },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
  boundary(
    ['packages/contracts/**'],
    [...react, ...phaser, ...supabase, '@learnquest/*'],
    'contracts may only depend on contract primitives (e.g. Zod).',
  ),
  boundary(
    ['packages/learning/**'],
    [...react, ...phaser, ...supabase, '@learnquest/ui', '@learnquest/game-core'],
    'learning is pure functions: contracts only.',
  ),
  boundary(
    ['packages/game-core/**'],
    [...react, ...supabase, '@learnquest/ui', '@learnquest/learning'],
    'game-core may depend on contracts and Phaser only.',
  ),
  boundary(
    ['packages/ui/**'],
    [...phaser, ...supabase, '@learnquest/game-core', '@learnquest/learning'],
    'ui may depend on React, CSS and public contracts only.',
  ),
  boundary(
    ['apps/marketing/**', 'apps/admin/**'],
    [...phaser, '@learnquest/game-core', '@learnquest/learning'],
    'marketing/admin may depend on ui and contracts only.',
  ),
  boundary(
    ['supabase/functions/**'],
    [...react, ...phaser, '@learnquest/ui', '@learnquest/game-core'],
    'Edge functions may depend on contracts, learning and server SDKs only.',
  ),
  boundary(
    ['apps/game/**'],
    ['@learnquest/learning'],
    'game must not bundle learning/private scoring; official scoring runs on Edge only.',
  ),
  {
    // ADR-019: the only cross-app relative import. The parity test compares the public demo
    // grader (apps/game) with the official grader (packages/learning), which apps may not import.
    files: ['tests/integration/demo-grader-parity.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            deepImportPatterns[0],
            {
              regex: '(^|/)(apps|packages)/(?!game/src/features/learning/demo/[a-z-]+$)',
              message: 'Only the public demo folder of apps/game may be imported here.',
            },
          ],
        },
      ],
    },
  },
);
