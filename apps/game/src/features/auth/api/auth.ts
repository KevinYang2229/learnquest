import { AuthError } from '@supabase/supabase-js';
import { z } from 'zod';
import type { ParentDb } from '@/services/supabase';

export const emailSchema = z.email();
export type AuthFailure = 'rate_limited' | 'invalid_email' | 'unavailable';

export type AuthResult = { ok: true } | { ok: false; reason: AuthFailure };

/**
 * Parent e-mail sign-in with a magic link (PAGE-INVENTORY /login: 信箱驗證). The link returns to
 * `redirectTo` in the same browser (PKCE); children never sign in with e-mail.
 */
export interface ParentAuth {
  sendLink: (email: string, redirectTo: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  currentUserId: () => Promise<string | null>;
  /** The signed-in parent's e-mail, to send a confirmation link (家長重新驗證). */
  currentEmail: () => Promise<string | null>;
  /** The parent's current access token (JWT) for Edge API calls, or null when signed out. */
  accessToken: () => Promise<string | null>;
  onChange: (listener: (userId: string | null) => void) => () => void;
}

function toFailure(error: unknown): AuthFailure {
  if (error instanceof AuthError) {
    if (error.status === 429 || error.code === 'over_email_send_rate_limit') return 'rate_limited';
    if (error.code === 'validation_failed' || error.code === 'email_address_invalid') {
      return 'invalid_email';
    }
  }
  return 'unavailable';
}

export function createParentAuth(db: ParentDb): ParentAuth {
  return {
    async sendLink(email, redirectTo) {
      if (!emailSchema.safeParse(email).success) return { ok: false, reason: 'invalid_email' };
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: redirectTo },
      });
      return error ? { ok: false, reason: toFailure(error) } : { ok: true };
    },
    async signOut() {
      await db.auth.signOut();
    },
    async currentUserId() {
      const { data } = await db.auth.getSession();
      return data.session?.user.id ?? null;
    },
    async currentEmail() {
      const { data } = await db.auth.getSession();
      return data.session?.user.email ?? null;
    },
    async accessToken() {
      const { data } = await db.auth.getSession();
      return data.session?.access_token ?? null;
    },
    onChange(listener) {
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        listener(session?.user.id ?? null);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
