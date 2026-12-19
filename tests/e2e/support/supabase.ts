import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import type { Database } from '../../../supabase/types/database';

// Real backend: the learnquest DEV project from .env.local. Suites skip (never "pass") without it.
try {
  process.loadEnvFile('.env.local');
} catch {
  // no local env file: suites using this module are skipped
}
export const supabaseUrl = process.env.SUPABASE_URL ?? '';
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
export const supabaseConfigured = supabaseUrl !== '' && publishable !== '' && secret !== '';

/**
 * Assertion timeout for steps that wait on the deployed Edge API. CI runners are far from the
 * dev project and may hit a cold start, so Playwright's 5 s default is too tight there.
 */
export const BACKEND_EXPECT_TIMEOUT = 15_000;

// CI sets REQUIRE_SUPABASE=1: a missing value there is a broken pipeline, not a reason to skip.
if (process.env.REQUIRE_SUPABASE === '1' && !supabaseConfigured) {
  throw new Error('REQUIRE_SUPABASE=1 but SUPABASE_URL/PUBLISHABLE_KEY/SECRET_KEY are not all set');
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;
const createdUsers: string[] = [];

/** Service-role client for test setup and checks only (never shipped to a browser). */
export function adminClient(): SupabaseClient<Database> {
  return createClient<Database>(supabaseUrl, secret, noSession);
}

export interface SignedInParent {
  session: Session;
  db: SupabaseClient<Database>;
}

/** Creates a confirmed test parent (admin API, no e-mail) and signs in with a password. */
export async function signedInParent(label: string): Promise<SignedInParent> {
  const admin = adminClient();
  const email = `e2e-${label}-${crypto.randomUUID()}@example.com`;
  const password = `${crypto.randomUUID()}Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  createdUsers.push(created.data.user.id);
  const db = createClient<Database>(supabaseUrl, publishable, noSession);
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { session: data.session, db };
}

/** Puts the parent session where supabase-js keeps it, before the app boots. */
export async function useSession(page: Page, session: Session): Promise<void> {
  const key = `sb-${new URL(supabaseUrl).hostname.split('.')[0] ?? ''}-auth-token`;
  await page.addInitScript(([storageKey, value]) => localStorage.setItem(storageKey, value), [
    key,
    JSON.stringify(session),
  ] as const);
}

/** Deletes the test users (families, children, sessions and rewards cascade). */
export async function deleteTestUsers(): Promise<void> {
  const admin = adminClient();
  for (const id of createdUsers.splice(0)) await admin.auth.admin.deleteUser(id);
}

/** The family PIN the E2E helpers set and type (ADR-035). */
export const TEST_PARENT_PIN = '2468';

/** Gives the family a PIN through the service role, as if the parent had set it before. */
export async function presetParentPin(familyId: string, pin = TEST_PARENT_PIN): Promise<void> {
  const { error } = await adminClient().rpc('set_family_pin', {
    p_family_id: familyId,
    p_pin: pin,
    p_replace: true,
  });
  if (error) throw error;
}

/** After child mode the parent area asks for the family PIN: type it and unlock. */
export async function unlockParentArea(page: Page, pin = TEST_PARENT_PIN): Promise<void> {
  await page.getByLabel('家長 PIN').fill(pin);
  await page.getByRole('button', { name: '解鎖' }).click();
  await page.getByTestId('pin-unlock').waitFor({ state: 'detached' });
}
