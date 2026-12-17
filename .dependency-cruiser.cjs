/**
 * Dependency rules complementing ESLint no-restricted-imports (MODULE-DEPENDENCIES, ADR-014).
 * Checked by `pnpm deps:check` in CI.
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment:
        'Every import must resolve (catches imports of workspace packages not declared as deps).',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-undeclared',
      severity: 'error',
      comment: 'Every package import must be declared in the importing package.json.',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies are forbidden.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-cross-app',
      severity: 'error',
      comment: 'An app must not import another app source.',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/([^/]+)/', pathNot: '^apps/$1/' },
    },
    {
      name: 'packages-not-to-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'contracts-standalone',
      severity: 'error',
      comment: 'contracts must not depend on other internal packages.',
      from: { path: '^packages/contracts/' },
      to: { path: '^packages/', pathNot: '^packages/contracts/' },
    },
    {
      name: 'learning-only-contracts',
      severity: 'error',
      from: { path: '^packages/learning/' },
      to: { path: '^packages/(ui|game-core)/' },
    },
    {
      name: 'game-core-no-ui-or-learning',
      severity: 'error',
      from: { path: '^packages/game-core/' },
      to: { path: '^packages/(ui|learning)/' },
    },
    {
      name: 'ui-no-game-core-or-learning',
      severity: 'error',
      from: { path: '^packages/ui/' },
      to: { path: '^packages/(game-core|learning)/' },
    },
    {
      name: 'apps-no-learning',
      severity: 'error',
      comment: 'Official scoring runs on Edge; browser apps must not bundle learning.',
      from: { path: '^apps/' },
      to: { path: '^packages/learning/' },
    },
    {
      name: 'marketing-admin-no-game-core',
      severity: 'error',
      from: { path: '^apps/(marketing|admin)/' },
      to: { path: '^packages/game-core/' },
    },
    {
      name: 'no-private-fixtures-in-browser',
      severity: 'error',
      comment: 'content/fixtures are test-only and must not enter app bundles.',
      from: { path: '^(apps|packages/(ui|game-core))/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^content/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|dist-e2e|dist-staging|\\.next|node_modules)/' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
    combinedDependencies: false,
  },
};
