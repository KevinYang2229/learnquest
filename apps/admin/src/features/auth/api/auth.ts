import { z } from 'zod';
import type { StaffDb } from '@/services/supabase';

export type AuthResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        'invalid_email' | 'invalid_credentials' | 'login_limit' | 'rate_limited' | 'unavailable';
    };

/**
 * Staff sign-in by password or e-mail link. Accounts are never created here (shouldCreateUser:
 * false): staff are invited and granted roles by an operator.
 */
export interface StaffAuth {
  signIn: (email: string, password: string) => Promise<AuthResult>;
  setPassword: (password: string) => Promise<boolean>;
  sendLink: (email: string, redirectTo: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  accessToken: () => Promise<string | null>;
}

export function createStaffAuth(db: StaffDb): StaffAuth {
  return {
    async signIn(email, password) {
      if (!z.email().safeParse(email).success) return { ok: false, reason: 'invalid_email' };
      if (!password) return { ok: false, reason: 'invalid_credentials' };
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (!error) return { ok: true };
      if (error.status === 429) return { ok: false, reason: 'login_limit' };
      return {
        ok: false,
        reason:
          error.status && error.status >= 400 && error.status < 500
            ? 'invalid_credentials'
            : 'unavailable',
      };
    },
    async setPassword(password) {
      const { error } = await db.auth.updateUser({ password });
      return !error;
    },
    async sendLink(email, redirectTo) {
      if (!z.email().safeParse(email).success) return { ok: false, reason: 'invalid_email' };
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
      if (error?.status === 429 || error?.code === 'over_email_send_rate_limit') {
        return { ok: false, reason: 'rate_limited' };
      }
      // Same answer for unknown addresses: no account probing.
      return error && error.status !== 400 && error.status !== 422
        ? { ok: false, reason: 'unavailable' }
        : { ok: true };
    },
    async signOut() {
      await db.auth.signOut();
    },
    async accessToken() {
      const { data } = await db.auth.getSession();
      return data.session?.access_token ?? null;
    },
  };
}
