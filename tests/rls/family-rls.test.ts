import { CONSENT_POLICY_VERSION } from '@learnquest/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, cleanup, createParent, env, type TestParent } from './support';

const TABLES = ['families', 'family_members', 'consents', 'children'] as const;

async function consent(parent: TestParent): Promise<string> {
  const { data, error } = await parent.db.rpc('accept_consent', {
    p_policy_version: CONSENT_POLICY_VERSION,
  });
  if (error) throw error;
  return data;
}

async function addChild(parent: TestParent, familyId: string, nickname: string) {
  return parent.db
    .from('children')
    .insert({ family_id: familyId, nickname, grade: 2 })
    .select('id')
    .single();
}

let a: TestParent;
let b: TestParent;
let familyA: string;
let familyB: string;
let childA: string;

beforeAll(async () => {
  a = await createParent('a');
  b = await createParent('b');
  familyA = await consent(a);
  familyB = await consent(b);
  const child = await addChild(a, familyA, '小兔');
  if (child.error) throw child.error;
  childA = child.data.id;
});

afterAll(async () => {
  await cleanup();
});

describe('consent and family creation', () => {
  it('the contracts policy version matches the database', async () => {
    const { data, error } = await a.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    expect(error).toBeNull();
    expect(data).toBe(familyA);
  });

  it('accept_consent is idempotent: one family, one member, one consent row', async () => {
    await consent(a);
    const members = await admin.from('family_members').select('user_id').eq('family_id', familyA);
    const consents = await admin.from('consents').select('id').eq('family_id', familyA);
    const families = await admin.from('families').select('id').eq('owner_user_id', a.userId);
    expect(members.data).toHaveLength(1);
    expect(consents.data).toHaveLength(1);
    expect(families.data).toHaveLength(1);
  });

  it('rejects an outdated or unknown policy version', async () => {
    const c = await createParent('c');
    const { error } = await c.db.rpc('accept_consent', { p_policy_version: 'v-old' });
    expect(error?.message).toContain('policy_version_mismatch');
    const families = await admin.from('families').select('id').eq('owner_user_id', c.userId);
    expect(families.data).toEqual([]);
  });

  it('a parent who never consented cannot create a child', async () => {
    const c = await createParent('no-consent');
    const { error } = await addChild(c, familyA, '偷偷');
    expect(error?.code).toBe('42501');
  });

  it('without a current consent row, children cannot be created (withdrawn/outdated)', async () => {
    const d = await createParent('withdrawn');
    const familyD = await consent(d);
    const removed = await admin.from('consents').delete().eq('family_id', familyD);
    expect(removed.error).toBeNull();
    const { error } = await addChild(d, familyD, '小熊');
    expect(error?.code).toBe('42501');
  });
});

describe('cross-family denial (parent B against family A)', () => {
  it('B cannot read family A rows in any table', async () => {
    const reads = await Promise.all([
      b.db.from('families').select('id').eq('id', familyA),
      b.db.from('family_members').select('user_id').eq('family_id', familyA),
      b.db.from('consents').select('id').eq('family_id', familyA),
      b.db.from('children').select('id').eq('family_id', familyA),
      b.db.from('children').select('id').eq('id', childA),
    ]);
    for (const { data, error } of reads) {
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it('B only ever sees its own family', async () => {
    const { data } = await b.db.from('families').select('id');
    expect(data).toEqual([{ id: familyB }]);
  });

  it('B cannot create a child in family A', async () => {
    const { error } = await addChild(b, familyA, '入侵');
    expect(error?.code).toBe('42501');
  });

  it('B cannot rename a child of family A', async () => {
    const { data } = await b.db
      .from('children')
      .update({ nickname: '改名' })
      .eq('id', childA)
      .select();
    expect(data).toEqual([]);
    const check = await admin.from('children').select('nickname').eq('id', childA).single();
    expect(check.data).toEqual({ nickname: '小兔' });
  });

  it('B cannot delete a child of family A', async () => {
    const { error } = await b.db.from('children').delete().eq('id', childA);
    expect(error?.code).toBe('42501');
    const check = await admin.from('children').select('id').eq('id', childA);
    expect(check.data).toHaveLength(1);
  });

  it('a parent cannot move a child into another family', async () => {
    const own = await addChild(b, familyB, '小鹿');
    expect(own.error).toBeNull();
    if (!own.data) throw new Error('child not created');
    const { error } = await b.db
      .from('children')
      .update({ family_id: familyA })
      .eq('id', own.data.id);
    expect(error?.code).toBe('42501');
  });
});

describe('least privilege', () => {
  it.each(TABLES)('anonymous visitors read nothing from %s', async (table) => {
    const { data, error } = await anonClient().from(table).select('*');
    expect(data ?? []).toEqual([]);
    expect(error === null || error.code === '42501').toBe(true);
  });

  it('anonymous visitors cannot accept consent', async () => {
    const { error } = await anonClient().rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    expect(error).not.toBeNull();
  });

  it('parents cannot write families directly', async () => {
    const { error } = await a.db.from('families').insert({ owner_user_id: a.userId });
    expect(error?.code).toBe('42501');
  });

  it('parents cannot add themselves to another family', async () => {
    const { error } = await a.db
      .from('family_members')
      .insert({ family_id: familyB, user_id: a.userId, role: 'parent' });
    expect(error?.code).toBe('42501');
  });

  it('parents cannot forge consent rows', async () => {
    const { error } = await a.db
      .from('consents')
      .insert({ family_id: familyA, policy_version: 'x', accepted_by: a.userId });
    expect(error?.code).toBe('42501');
  });

  it('helper functions in the private schema are not exposed', async () => {
    // Raw request as parent A: the private schema is not part of the generated public types.
    const { data: session } = await a.db.auth.getSession();
    const token = session.session?.access_token ?? '';
    expect(token).not.toBe('');
    const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_family_member`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'private',
      },
      body: JSON.stringify({ target_family: familyA }),
    });
    const error = response.ok ? null : response.status;
    expect(error).not.toBeNull();
  });

  it('the database rejects identifying nicknames even without the UI', async () => {
    for (const nickname of ['a@b.tw', '0912345678', ' 小明', '一二三四五六七八九十一二三']) {
      const { error } = await addChild(a, familyA, nickname);
      expect(error?.code, nickname).toBe('23514');
    }
  });
});
