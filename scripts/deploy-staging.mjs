// Deploys the V01 staging trial build (guest demo + V01 art, no backend) to a Cloudflare Pages
// preview branch, only behind Cloudflare Access (ADR-029). Usage:
//   node scripts/deploy-staging.mjs [--project learnquest-staging] [--branch mobile]
// Needs a wrangler login (`pnpm dlx wrangler@4.175.0 login`). Never deploys production.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const WRANGLER = 'wrangler@4.175.0';
const ACCESS_HOST = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com\//;

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(`--${name}`);
  const value = index >= 0 ? args[index + 1] : fallback;
  if (!value || !/^[a-z0-9-]+$/.test(value)) throw new Error(`--${name} must be a slug`);
  return value;
}
const project = option('project', 'learnquest-staging');
const branch = option('branch', 'mobile');
if (branch === 'main' || branch === 'production')
  throw new Error('Staging only: pick a preview branch');

/** True when an unauthenticated request is sent to the Cloudflare Access login, never the page. */
async function protectedByAccess(url) {
  const response = await fetch(url, { redirect: 'manual' });
  const location = response.headers.get('location') ?? '';
  return response.status >= 300 && response.status < 400 && ACCESS_HOST.test(location);
}

function run(command, commandArgs) {
  return execFileSync(command, commandArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

const branchUrl = `https://${branch}.${project}.pages.dev/`;
// Per-deployment URLs (<hash>.<project>.pages.dev) need the wildcard Access domain too.
const probeUrl = `https://access-probe-${Date.now()}.${project}.pages.dev/`;

for (const url of [branchUrl, probeUrl]) {
  if (!(await protectedByAccess(url))) {
    console.error(`Refusing to deploy: ${url} is not behind Cloudflare Access.`);
    console.error(
      `Add an Access application for ${branch}.${project}.pages.dev and *.${project}.pages.dev.`,
    );
    process.exit(1);
  }
}

if (run('git', ['status', '--porcelain', '--', 'apps/game', 'packages']).trim() !== '') {
  console.error('Refusing to deploy: apps/game or packages has uncommitted changes.');
  process.exit(1);
}

run('pnpm', ['--filter', '@learnquest/game', 'build:staging']);
if (!existsSync('apps/game/dist-staging/index.html')) throw new Error('staging build missing');

const output = run('pnpm', [
  'dlx',
  WRANGLER,
  'pages',
  'deploy',
  'apps/game/dist-staging',
  '--project-name',
  project,
  '--branch',
  branch,
]);
process.stdout.write(output);
const deployment = output.match(/https:\/\/([0-9a-f]{8})\.[a-z0-9-]+\.pages\.dev/);
if (!deployment?.[1]) throw new Error('Could not find the deployment URL in the wrangler output');

const deploymentUrl = `${deployment[0]}/`;
for (const url of [branchUrl, deploymentUrl]) {
  if (!(await protectedByAccess(url))) {
    console.error(
      `${url} answered without Cloudflare Access: deleting deployment ${deployment[1]}.`,
    );
    const listed = run('pnpm', [
      'dlx',
      WRANGLER,
      'pages',
      'deployment',
      'list',
      '--project-name',
      project,
      '--json',
    ]);
    /** @type {{ Id: string }[]} */
    const deployments = JSON.parse(listed.slice(listed.indexOf('[')));
    const id = deployments.find((d) => d.Id.startsWith(deployment[1]))?.Id;
    if (!id) throw new Error(`Delete deployment ${deployment[1]} by hand: it is NOT protected`);
    run('pnpm', [
      'dlx',
      WRANGLER,
      'pages',
      'deployment',
      'delete',
      id,
      '--project-name',
      project,
      '--force',
    ]);
    process.exit(1);
  }
}
console.log(`Deployed behind Cloudflare Access: ${branchUrl} (${deploymentUrl})`);
