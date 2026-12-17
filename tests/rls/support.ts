import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '../../supabase/types/database';

const envSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20, 'Set SUPABASE_SECRET_KEY in .env.local (dev project)'),
});

export const env = envSchema.parse(process.env);

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** Service-role client: test setup/cleanup only, bypasses RLS. */
export const admin = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, noSession);

export type Db = SupabaseClient<Database>;

export function anonClient(): Db {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, noSession);
}

export interface TestParent {
  userId: string;
  db: Db;
}

const created: string[] = [];

/** A fake parent (example.com, confirmed by the admin API: no e-mail is sent). */
export async function createParent(label: string): Promise<TestParent> {
  const email = `rls-${label}-${crypto.randomUUID()}@example.com`;
  const password = `${crypto.randomUUID()}Aa1!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  created.push(data.user.id);
  const db = anonClient();
  const signIn = await db.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { userId: data.user.id, db };
}

/** Deletes every user created by this run; families/children/consents cascade. */
export async function cleanup(): Promise<void> {
  for (const id of created.splice(0)) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw error;
  }
}
