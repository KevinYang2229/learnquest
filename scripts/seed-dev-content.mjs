// Puts a content set into the DEV project's review queue, the way an editor would:
// through the deployed Edge API (same validation as the admin app), as a dedicated seed editor.
// It never publishes: a human reviewer approves each level in the admin app (T10: 未審核不可發布).
// Usage:
//   node --env-file=.env.local scripts/seed-dev-content.mjs --project-ref <dev ref> \
//     [--set fixtures|t11] [--grant-reviewer <your staff e-mail>]
// --set t11 sends the ten T11 levels (content/t11, ADR-039): DEV-only internal testing, not for
// real families until reviewed. Default: content/fixtures.
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY of the DEV project. Re-runnable:
// a level already in review or live is left alone.
import { readdir, readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const SEED_EDITOR = 'seed-editor@example.com';
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const SETS = ['fixtures', 't11'];
const set = option('set') ?? 'fixtures';
if (!SETS.includes(set)) throw new Error(`--set must be one of: ${SETS.join(', ')}`);
const FIXTURES = new URL(`../content/${set}/`, import.meta.url);

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY) {
  throw new Error(
    'Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY (.env.local)',
  );
}
const projectRef = option('project-ref');
const host = new URL(SUPABASE_URL).hostname;
if (!projectRef || host !== `${projectRef}.supabase.co`) {
  throw new Error(`Refusing to seed ${host}: pass --project-ref matching the DEV project`);
}
const API = `${SUPABASE_URL}/functions/v1/api/v1`;
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, noSession);

async function findUser(email) {
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function grant(userId, role) {
  const { error } = await admin.from('staff_roles').upsert({ user_id: userId, role });
  if (error) throw error;
}

/** The seed editor signs in like staff do; a fresh random password each run, never stored. */
async function seedEditorToken() {
  const password = `${crypto.randomUUID()}Aa1!`;
  let user = await findUser(SEED_EDITOR);
  if (user) {
    const { error } = await admin.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: SEED_EDITOR,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    user = data.user;
  }
  await grant(user.id, 'editor');
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, noSession);
  const { data, error } = await client.auth.signInWithPassword({ email: SEED_EDITOR, password });
  if (error) throw error;
  return { userId: user.id, token: data.session.access_token };
}

async function call(token, method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${json.code ?? ''}`);
  return json;
}

/** Each public level of the set with the scoring file of the same levelId. */
async function fixturePairs() {
  const files = (await readdir(FIXTURES)).filter((f) => /^[a-z0-9-]+(\.scoring)?\.json$/.test(f));
  const docs = await Promise.all(
    files.map(async (f) => JSON.parse(await readFile(new URL(f, FIXTURES), 'utf8'))),
  );
  const scoring = new Map(docs.filter((d) => 'rules' in d).map((d) => [d.levelId, d]));
  return docs
    .filter((d) => 'tasks' in d)
    .map((level) => {
      const rules = scoring.get(level.levelId);
      if (!rules) throw new Error(`No scoring fixture for ${level.levelId}`);
      return { level, scoring: rules };
    });
}

const reviewerEmail = option('grant-reviewer');
const editor = await seedEditorToken();
if (reviewerEmail) {
  const reviewer = await findUser(reviewerEmail);
  if (!reviewer)
    throw new Error('No account with that e-mail: sign in to the admin app once first');
  if (reviewer.id === editor.userId) throw new Error('The reviewer must not be the seed editor');
  await grant(reviewer.id, 'reviewer');
  console.log('Reviewer role granted.');
}

const { levels } = await call(editor.token, 'GET', '/admin/levels');
for (const { level, scoring } of await fixturePairs()) {
  const slug = level.levelId;
  const existing = levels.find((l) => l.slug === slug);
  if (existing && (existing.publishedVersion !== null || existing.inReview > 0)) {
    console.log(`${slug}: already in review or live, left alone.`);
    continue;
  }
  const levelId =
    existing?.levelId ??
    (
      await call(editor.token, 'POST', '/admin/levels', {
        slug,
        grade: level.grade,
        accessTier: 'free',
      })
    ).levelId;
  const draft = await call(editor.token, 'POST', `/admin/levels/${levelId}/drafts`, {
    publicPayload: level,
    privateScoring: scoring,
  });
  await call(editor.token, 'POST', `/admin/versions/${draft.versionId}/submit`);
  console.log(`${slug}: version ${draft.version} submitted for review.`);
}
console.log('Next: a reviewer opens the admin app (/admin/levels) and approves each level.');
