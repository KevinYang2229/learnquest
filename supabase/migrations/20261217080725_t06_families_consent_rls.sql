-- T06 (ADR-021): parent families, consent and child profiles, protected by RLS.
-- Forward-only. Children store nickname and grade only (SECURITY-PRIVACY): no birthday, school,
-- location or voice. Client roles never write families/members/consents directly; consent is
-- accepted through accept_consent(), which also creates the parent's family atomically.

-- Helpers live in a schema that the Data API does not expose.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'parent')),
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index family_members_user_id_idx on public.family_members (user_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  policy_version text not null,
  accepted_at timestamptz not null default now(),
  accepted_by uuid not null references auth.users (id) on delete cascade,
  unique (family_id, policy_version)
);
create index consents_accepted_by_idx on public.consents (accepted_by);

create table public.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  nickname text not null check (
    nickname = btrim(nickname)
    and char_length(nickname) between 1 and 12
    and nickname !~ '@'
    and nickname !~ '[0-9]{6,}'
  ),
  grade smallint not null check (grade in (2, 3)),
  avatar_id text check (avatar_id is null or avatar_id ~ '^[a-z0-9-]{1,40}$'),
  created_at timestamptz not null default now(),
  -- Target for later composite FKs (sessions: family_id + child_id), DATABASE-SCHEMA.
  unique (family_id, id)
);
create index children_family_id_idx on public.children (family_id);

-- Consent policy version currently in force. Must equal CONSENT_POLICY_VERSION in
-- @learnquest/contracts (checked by tests/rls). Changing it requires a new migration.
create function private.current_policy_version()
returns text
language sql
immutable
set search_path = ''
as $$ select 'draft-2026-12-17'::text $$;

create function private.is_family_member(target_family uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = target_family and m.user_id = (select auth.uid())
  );
$$;

create function private.has_current_consent(target_family uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.consents c
    where c.family_id = target_family
      and c.policy_version = private.current_policy_version()
  );
$$;

revoke all on function private.current_policy_version() from public, anon;
revoke all on function private.is_family_member(uuid) from public, anon;
revoke all on function private.has_current_consent(uuid) from public, anon;
grant execute on function private.current_policy_version() to authenticated;
grant execute on function private.is_family_member(uuid) to authenticated;
grant execute on function private.has_current_consent(uuid) to authenticated;

-- Accept the current consent policy; creates the caller's family on first use. Idempotent.
create function public.accept_consent(p_policy_version text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  fid uuid;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_policy_version is distinct from private.current_policy_version() then
    raise exception 'policy_version_mismatch' using errcode = '22023';
  end if;

  insert into public.families (owner_user_id) values (uid)
  on conflict (owner_user_id) do nothing;
  select f.id into fid from public.families f where f.owner_user_id = uid;

  insert into public.family_members (family_id, user_id, role) values (fid, uid, 'owner')
  on conflict (family_id, user_id) do nothing;

  insert into public.consents (family_id, policy_version, accepted_by)
  values (fid, p_policy_version, uid)
  on conflict (family_id, policy_version) do nothing;

  return fid;
end;
$$;
revoke all on function public.accept_consent(text) from public, anon;
grant execute on function public.accept_consent(text) to authenticated;

-- Row level security: default deny, parents only see their own family.
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.consents enable row level security;
alter table public.children enable row level security;

-- Least privilege on top of RLS: anon gets nothing; parents read, and only create/edit children.
revoke all on public.families, public.family_members, public.consents, public.children
  from anon, authenticated;
grant select on public.families, public.family_members, public.consents to authenticated;
grant select, insert on public.children to authenticated;
grant update (nickname, grade, avatar_id) on public.children to authenticated;

create policy families_select_member on public.families
  for select to authenticated using (private.is_family_member(id));

create policy family_members_select_member on public.family_members
  for select to authenticated using (private.is_family_member(family_id));

create policy consents_select_member on public.consents
  for select to authenticated using (private.is_family_member(family_id));

create policy children_select_member on public.children
  for select to authenticated using (private.is_family_member(family_id));

-- No consent, no child profile (F02).
create policy children_insert_consented on public.children
  for insert to authenticated
  with check (private.is_family_member(family_id) and private.has_current_consent(family_id));

create policy children_update_member on public.children
  for update to authenticated
  using (private.is_family_member(family_id))
  with check (private.is_family_member(family_id) and private.has_current_consent(family_id));
