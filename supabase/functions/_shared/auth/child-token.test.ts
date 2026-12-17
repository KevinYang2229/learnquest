import { describe, expect, it } from 'vitest';
import { CHILD_TOKEN_TTL_SECONDS, createChildTokens } from './child-token';

const SECRET = 'test-signing-key-0123456789abcdef-xyz';
const subject = {
  childId: '11111111-1111-4111-8111-111111111111',
  familyId: '22222222-2222-4222-8222-222222222222',
};

describe('child token', () => {
  it('signs a 15-minute token that verifies back to the same child and family', async () => {
    let now = Date.parse('2026-12-17T08:00:00Z');
    const tokens = await createChildTokens(SECRET, () => now);
    const { token, expiresAt } = await tokens.sign(subject);
    expect(expiresAt.getTime() - now).toBe(CHILD_TOKEN_TTL_SECONDS * 1000);
    expect(await tokens.verify(token)).toEqual({ ...subject, expiresAt });
    now = expiresAt.getTime();
    expect(await tokens.verify(token)).toBeNull();
  });

  it('rejects tampering, other keys, alg=none and garbage', async () => {
    const tokens = await createChildTokens(SECRET);
    const other = await createChildTokens(`${SECRET}-other`);
    const { token } = await tokens.sign(subject);
    const [header = '', payload = '', signature = ''] = token.split('.');

    const forged = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))) as Record<
      string,
      unknown
    >;
    forged.sub = '33333333-3333-4333-8333-333333333333';
    const forgedPayload = btoa(JSON.stringify(forged))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
    const none = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '');

    expect(await tokens.verify(`${header}.${forgedPayload}.${signature}`)).toBeNull();
    expect(await other.verify(token)).toBeNull();
    expect(await tokens.verify(`${none}.${payload}.`)).toBeNull();
    expect(await tokens.verify('not-a-token')).toBeNull();
    expect(await tokens.verify(`${header}.${payload}.!!!`)).toBeNull();
  });

  it('refuses short signing keys', async () => {
    await expect(createChildTokens('short')).rejects.toThrow('at least 32 bytes');
  });
});
