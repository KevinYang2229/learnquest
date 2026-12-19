import { CONSENT_POLICY_VERSION } from '@learnquest/contracts';
import { expect as baseExpect, test } from '@playwright/test';
import { deleteLevels, grantStaff, publishVersion } from '../support/content-admin';
import { GAME_E2E_URL } from './support/game';
import {
  adminClient,
  BACKEND_EXPECT_TIMEOUT,
  deleteTestUsers,
  signedInParent,
  supabaseConfigured,
  useSession,
  type SignedInParent,
} from './support/supabase';

// Every step waits on the deployed Edge API / dev database (slow from CI runners).
const expect = baseExpect.configure({ timeout: BACKEND_EXPECT_TIMEOUT });

// Real stack: game E2E build → deployed Edge Function `api` → learnquest DEV database.
const SLUG = `e2e-report-${crypto.randomUUID().slice(0, 8)}`;
const LEVEL = {
  schemaVersion: 1,
  levelId: SLUG,
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把12顆水果平均放進3個籃子',
      objects: 12,
      targets: 3,
      hints: ['每個籃子要一樣多'],
    },
    {
      id: 't2',
      type: 'compare',
      skill: 'division_equal_groups',
      prompt: '哪一籃比較多？',
      objects: 8,
      targets: 2,
      groups: [3, 5],
      pick: 'more',
      hints: ['一個一個數數看'],
    },
  ],
};
const SCORING = {
  levelId: SLUG,
  rules: { t1: { expectedCounts: [4, 4, 4] }, t2: { expectedIndex: 1 } },
};
const RESPONSE: Record<'t1' | 't2', { kind: string; counts?: number[]; selectedIndex?: number }> = {
  t1: { kind: 'distribute', counts: [4, 4, 4] },
  t2: { kind: 'compare', selectedIndex: 1 },
};

let levelUuid = '';
let versionId = '';

async function parentWithChild(label: string, nickname: string) {
  const parent = await signedInParent(label);
  const consent = await parent.db.rpc('accept_consent', {
    p_policy_version: CONSENT_POLICY_VERSION,
  });
  if (consent.error) throw consent.error;
  const family = await parent.db.from('families').select('id').single();
  if (family.error) throw family.error;
  const child = await parent.db
    .from('children')
    .insert({ family_id: family.data.id, nickname, grade: 3 })
    .select('id')
    .single();
  if (child.error) throw child.error;
  return { parent, familyId: family.data.id, childId: child.data.id };
}

/**
 * Server-side play history (service role, as the Edge API would record it): five first
 * attempts, all correct, but one made after a hint. Hinted attempts are not evidence, so the
 * report must say "insufficient" (4 of 5) instead of "initial mastery".
 */
async function seedHistory(familyId: string, childId: string) {
  const admin = adminClient();
  const plan: { task: 't1' | 't2'; hints: number }[][] = [
    [
      { task: 't1', hints: 0 },
      { task: 't2', hints: 0 },
    ],
    [
      { task: 't1', hints: 0 },
      { task: 't2', hints: 1 },
    ],
    [{ task: 't1', hints: 0 }],
  ];
  for (const steps of plan) {
    const session = await admin
      .from('sessions')
      .insert({
        family_id: familyId,
        child_id: childId,
        level_id: levelUuid,
        version_id: versionId,
        status: 'abandoned',
      })
      .select('id')
      .single();
    if (session.error) throw session.error;
    for (const step of steps) {
      if (step.hints > 0) {
        const hint = await admin.from('hint_events').insert({
          session_id: session.data.id,
          task_id: step.task,
          event_id: crypto.randomUUID(),
          hint_index: 0,
        });
        if (hint.error) throw hint.error;
      }
      const attempt = await admin.from('attempts').insert({
        session_id: session.data.id,
        task_id: step.task,
        client_event_id: crypto.randomUUID(),
        response: RESPONSE[step.task],
        correct: true,
        error_code: null,
        hints: step.hints,
        is_first: true,
        context_key: step.task === 't1' ? 'distribute' : 'compare',
      });
      if (attempt.error) throw attempt.error;
    }
  }
}

test.describe('T09 parent report (DEV Supabase + Edge API)', () => {
  test.skip(!supabaseConfigured, 'SUPABASE_* not set in .env.local');

  let familyA: { parent: SignedInParent; familyId: string; childId: string };

  test.beforeAll(async () => {
    const admin = adminClient();
    const level = await admin
      .from('levels')
      .insert({ slug: SLUG, grade: 3, access_tier: 'free' })
      .select('id')
      .single();
    if (level.error) throw level.error;
    levelUuid = level.data.id;
    // Content goes live only through review (T10): author drafts, another reviewer publishes.
    const author = await signedInParent('author');
    const reviewer = await signedInParent('reviewer');
    const staff = { authorId: author.session.user.id, reviewerId: reviewer.session.user.id };
    await grantStaff(admin, staff);
    versionId = await publishVersion(admin, staff, levelUuid, LEVEL, SCORING);
    familyA = await parentWithChild('report-a', '小兔');
    await seedHistory(familyA.familyId, familyA.childId);
  });

  test.afterAll(async () => {
    await deleteTestUsers(); // families → children → sessions → attempts, hints
    await deleteLevels(adminClient(), [levelUuid]);
  });

  test('a parent opens the report: hinted attempts are excluded and shown as such', async ({
    page,
  }) => {
    await useSession(page, familyA.parent.session);
    await page.goto(`${GAME_E2E_URL}parent/children`);
    await page.getByRole('link', { name: '查看 小兔 的學習報告' }).click();
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/report/${familyA.childId}`);
    await expect(page.getByRole('heading', { name: '小兔 的學習報告' })).toBeVisible();

    const practice = page.getByTestId('practice');
    await expect(practice).toContainText('開始關卡3 次');
    await expect(practice).toContainText('作答5 次');
    await expect(practice).toContainText('提示1 次');

    const card = page.getByTestId('skill-card');
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('heading')).toHaveText('除法（平均分配）');
    await expect(card.getByTestId('skill-status')).toHaveText('資料不足');
    await expect(card).toContainText('未用提示的首次作答目前 4 題，滿 5 題才會判斷');
    await expect(card.getByTestId('skill-with-hints')).toHaveText('1 題');
    await expect(page.getByText(/不是正式評量或診斷/)).toBeVisible();

    // Keyboard: the back link is reachable and works.
    await page.getByRole('link', { name: '回家長中心' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`${GAME_E2E_URL}parent/children`);
  });

  test('another family sees one neutral message, never the report', async ({ page }) => {
    const other = await parentWithChild('report-b', '小熊');
    await useSession(page, other.parent.session);
    await page.goto(`${GAME_E2E_URL}parent/report/${familyA.childId}`);
    await expect(page.getByTestId('report-forbidden')).toHaveText('找不到這位兒童的報告。');
    await expect(page.getByTestId('skill-card')).toHaveCount(0);

    // Their own child without play: insufficient data, said plainly.
    await page.goto(`${GAME_E2E_URL}parent/report/${other.childId}`);
    await expect(page.getByTestId('report-empty')).toContainText('資料不足');
  });

  test('a signed-out visitor is sent to the login page', async ({ page }) => {
    await page.goto(`${GAME_E2E_URL}parent/report/${familyA.childId}`);
    await expect(page).toHaveURL(/\/login$/);
  });
});
