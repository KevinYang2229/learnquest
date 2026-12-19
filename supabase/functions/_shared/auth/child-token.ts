import { z } from 'zod';

/**
 * Short-lived child token (SECURITY-PRIVACY): HS256 JWT signed with CHILD_TOKEN_SIGNING_KEY,
 * audience "learnquest-child", scope "play", 15 minutes. It never contains or grants the parent's
 * Supabase JWT, and parent endpoints never accept it.
 */
export const CHILD_TOKEN_TTL_SECONDS = 15 * 60;
const ISSUER = 'learnquest';
const AUDIENCE = 'learnquest-child';

export interface ChildClaims {
  childId: string;
  familyId: string;
  expiresAt: Date;
}

export interface ChildTokens {
  sign: (subject: {
    childId: string;
    familyId: string;
  }) => Promise<{ token: string; expiresAt: Date }>;
  verify: (token: string) => Promise<ChildClaims | null>;
}

const headerSchema = z.strictObject({ alg: z.literal('HS256'), typ: z.literal('JWT') });
const claimsSchema = z.strictObject({
  iss: z.literal(ISSUER),
  aud: z.literal(AUDIENCE),
  sub: z.uuid(),
  fam: z.uuid(),
  scope: z.literal('play'),
  iat: z.int(),
  exp: z.int(),
});

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const padded =
    text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function parseJson(bytes: Uint8Array | null): unknown {
  if (!bytes) return null;
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch {
    return null;
  }
}

export async function createChildTokens(
  secret: string,
  now: () => number = () => Date.now(),
): Promise<ChildTokens> {
  if (encoder.encode(secret).byteLength < 32) {
    throw new Error('CHILD_TOKEN_SIGNING_KEY must be at least 32 bytes');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  const header = base64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));

  return {
    async sign({ childId, familyId }) {
      const iat = Math.floor(now() / 1000);
      const exp = iat + CHILD_TOKEN_TTL_SECONDS;
      const claims = {
        iss: ISSUER,
        aud: AUDIENCE,
        sub: childId,
        fam: familyId,
        scope: 'play',
        iat,
        exp,
      };
      const payload = base64url(encoder.encode(JSON.stringify(claims)));
      const signature = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`${header}.${payload}`),
      );
      return {
        token: `${header}.${payload}.${base64url(new Uint8Array(signature))}`,
        expiresAt: new Date(exp * 1000),
      };
    },
    async verify(token) {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const [rawHeader = '', rawPayload = '', rawSignature = ''] = parts;
      if (!headerSchema.safeParse(parseJson(fromBase64url(rawHeader))).success) return null;
      const signature = fromBase64url(rawSignature);
      if (!signature) return null;
      // crypto.subtle.verify compares in constant time.
      const valid = await crypto.subtle.verify(
        'HMAC',
        key,
        signature,
        encoder.encode(`${rawHeader}.${rawPayload}`),
      );
      if (!valid) return null;
      const claims = claimsSchema.safeParse(parseJson(fromBase64url(rawPayload)));
      if (!claims.success) return null;
      if (claims.data.exp * 1000 <= now()) return null;
      return {
        childId: claims.data.sub,
        familyId: claims.data.fam,
        expiresAt: new Date(claims.data.exp * 1000),
      };
    },
  };
}
