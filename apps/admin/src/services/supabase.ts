import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '../../../../supabase/types/database';

/**
 * Browser Supabase client for staff sign-in only (public URL and publishable key; never a
 * service role / secret key). Content is read and written through the Edge API, never directly.
 */
const publicConfigSchema = z.object({
  VITE_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  VITE_SUPABASE_ANON_KEY: z
    .string()
    .min(20)
    .refine((key) => !key.startsWith('sb_secret_'), 'secret keys must never reach the browser'),
});

export type StaffDb = SupabaseClient<Database>;

let client: StaffDb | null | undefined;

export function getSupabase(): StaffDb | null {
  if (client !== undefined) return client;
  const parsed = publicConfigSchema.safeParse({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  });
  client = parsed.success
    ? createClient<Database>(parsed.data.VITE_SUPABASE_URL, parsed.data.VITE_SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          flowType: 'pkce',
          detectSessionInUrl: true,
        },
      })
    : null;
  return client;
}
