// Bundles each Edge function with its workspace packages (contracts, learning) into one ESM file,
// so Deno runs exactly the code that the tests exercise (BACKEND-ARCHITECTURE: no copied scoring
// implementation). Third-party packages are imported by Deno as pinned `npm:` specifiers, using the
// exact versions locked in package.json, which keeps the deploy file small (ADR-022).
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
const NPM_EXTERNALS = ['zod', '@supabase/supabase-js'];

const pinned = Object.fromEntries(
  NPM_EXTERNALS.map((name) => {
    const version = pkg.dependencies[name];
    if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
      throw new Error(`${name} must be pinned to an exact version, got ${String(version)}`);
    }
    return [name, `npm:${name}@${version}`];
  }),
);

/** @type {import('esbuild').Plugin} */
const npmSpecifiers = {
  name: 'deno-npm-specifiers',
  setup(b) {
    b.onResolve({ filter: /^(zod|@supabase\/supabase-js)(\/.*)?$/ }, (args) => {
      const [, name, subpath = ''] = /^(zod|@supabase\/supabase-js)(\/.*)?$/.exec(args.path);
      return { path: `${pinned[name]}${subpath}`, external: true };
    });
  },
};

await build({
  entryPoints: ['api/index.ts'],
  outfile: 'dist/api/index.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  conditions: ['worker', 'browser'],
  plugins: [npmSpecifiers],
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
