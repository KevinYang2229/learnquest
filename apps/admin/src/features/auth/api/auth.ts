import { z } from 'zod';
import type { StaffDb } from '@/services/supabase';

export type AuthResult = { ok: true } | { ok: false; reason: 'invalid_email' | 'unavailable' };

/**
 * Staff sign-in with an e-mail magic link. Accounts are never created here (shouldCreateUser:
 * false): staff are invited and granted roles by an operator.
 */
export interface StaffAuth {
  sendLink: (email: string, redirectTo: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  accessToken: () => Promise<string | null>;
}

export function createStaffAuth(db: StaffDb): StaffAuth {
  return {
    async sendLink(email, redirectTo) {
      if (!z.email().safeParse(email).success) return { ok: false, reason: 'invalid_email' };
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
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
