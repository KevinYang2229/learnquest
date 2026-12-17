-- T10 (ADR-025): content review workflow. A version is born as a draft, is submitted for review
-- and only a reviewer who is not its author can publish it (USER-FLOW: 教材編輯→草稿→另一位審核者
-- →發布). The rules live in the database, so no path (API bug, script, service role) can publish
-- an unreviewed version. Staff roles and the audit log are server-only. Forward-only.
-- DEV note: the schema reached the DEV project before this history entry was recorded; the
-- recorded entry only re-created admin_save_draft/admin_transition_version with default-null
-- parameters. The resulting DEV schema equals this file (function bodies verified by md5).

-- Staff roles: granted by an operator with SQL; never by a client.
create table public.staff_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('editor', 'reviewer')),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Who did what to which level or version (DEVELOPMENT-SPEC §5 audit_logs).
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (
    action in ('level_created', 'draft_saved', 'submitted', 'rejected', 'published', 'archived')
  ),
  target_id uuid not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_target_idx on public.audit_logs (target_id, created_at);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

alter table public.level_versions
  add column author_id uuid references auth.users (id) on delete set null,
  add column submitted_at timestamptz,
  add column reviewed_at timestamptz,
  add column review_note text check (char_length(review_note) between 1 and 500),
  add constraint level_versions_reviewed_before_publish check (
    status not in ('published', 'archived') or (reviewed_at is not null and published_at is not null)
  );
create index level_versions_author_idx on public.level_versions (author_id);
create index level_versions_reviewer_idx on public.level_versions (reviewer_id);
-- At most one live version per level.
create unique index level_versions_one_published on public.level_versions (level_id)
  where status = 'published';

-- Allowed life cycle: draft → in_review → (draft | published) ; published → archived.
create function private.guard_version_workflow()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.author_id is null or new.reviewer_id is not null
      or new.reviewed_at is not null or new.published_at is not null or new.submitted_at is not null
    then
      raise exception 'version_must_start_as_draft' using errcode = '55000';
    end if;
    return new;
  end if;

  -- Authorship never moves to someone else (deleting the user may clear it).
  if new.author_id is not null and new.author_id is distinct from old.author_id then
    raise exception 'version_author_immutable' using errcode = '55000';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status = 'in_review' and new.submitted_at is not null)
      or (old.status = 'in_review' and new.status = 'draft')
      or (old.status = 'in_review' and new.status = 'published'
        and new.reviewer_id is not null and new.author_id is not null
        and new.reviewer_id <> new.author_id and new.reviewed_at is not null
        and exists (
          select 1 from public.staff_roles r where r.user_id = new.reviewer_id and r.role = 'reviewer'
        ))
      or (old.status = 'published' and new.status = 'archived')
    ) then
      raise exception 'invalid_version_transition' using errcode = '55000';
    end if;
    if new.status = 'archived' and exists (
      select 1 from public.levels l where l.current_version_id = new.id
    ) then
      raise exception 'archive_current_version' using errcode = '55000';
    end if;
  elsif old.status = 'in_review' and (
    new.public_payload is distinct from old.public_payload
    or new.private_scoring is distinct from old.private_scoring
  ) then
    -- The reviewer approves exactly what was submitted.
    raise exception 'version_in_review_locked' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger level_versions_workflow
  before insert or update on public.level_versions
  for each row execute function private.guard_version_workflow();

-- The game only ever serves a published version.
create function private.guard_current_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.current_version_id is not null and not exists (
    select 1 from public.level_versions v
    where v.id = new.current_version_id and v.status = 'published'
  ) then
    raise exception 'current_version_must_be_published' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger levels_current_version_published
  before insert or update of current_version_id on public.levels
  for each row execute function private.guard_current_version();

alter table public.staff_roles enable row level security;
alter table public.audit_logs enable row level security;
revoke all on public.staff_roles, public.audit_logs from anon, authenticated;
revoke all on function private.guard_version_workflow() from public, anon, authenticated;
revoke all on function private.guard_current_version() from public, anon, authenticated;

-- The Edge API checks roles first; each function checks again (defence in depth). All are
-- SECURITY INVOKER and executable by the service role only.
create function private.has_staff_role(p_user uuid, p_role text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.staff_roles where user_id = p_user and role = p_role);
$$;
revoke all on function private.has_staff_role(uuid, text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.has_staff_role(uuid, text) to service_role;

create function public.admin_create_level(
  p_actor uuid, p_slug text, p_grade smallint, p_access_tier text
)
returns table (outcome text, level_id uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.has_staff_role(p_actor, 'editor') then
    return query select 'forbidden'::text, null::uuid;
    return;
  end if;
  insert into public.levels (slug, grade, access_tier)
  values (p_slug, p_grade, p_access_tier)
  on conflict (slug) do nothing
  returning id into v_id;
  if v_id is null then
    return query select 'slug_taken'::text, null::uuid;
    return;
  end if;
  insert into public.audit_logs (actor_id, action, target_id, detail)
  values (p_actor, 'level_created', v_id, jsonb_build_object('slug', p_slug));
  return query select 'ok'::text, v_id;
end;
$$;

-- New draft (p_version_id null: next version number) or an edit of the author's own draft.
create function public.admin_save_draft(
  p_actor uuid, p_level_id uuid, p_public jsonb, p_scoring jsonb, p_version_id uuid default null
)
returns table (outcome text, version_id uuid, version integer)
language plpgsql
set search_path = ''
as $$
declare
  v_row public.level_versions%rowtype;
begin
  if not private.has_staff_role(p_actor, 'editor') then
    return query select 'forbidden'::text, null::uuid, null::integer;
    return;
  end if;
  -- Locking the level serialises version numbers.
  perform 1 from public.levels where id = p_level_id for update;
  if not found then
    return query select 'not_found'::text, null::uuid, null::integer;
    return;
  end if;

  if p_version_id is null then
    insert into public.level_versions (level_id, version, status, public_payload, private_scoring, author_id)
    values (
      p_level_id,
      coalesce((select max(v.version) from public.level_versions v where v.level_id = p_level_id), 0) + 1,
      'draft', p_public, p_scoring, p_actor
    )
    returning * into v_row;
  else
    select * into v_row from public.level_versions v
    where v.id = p_version_id and v.level_id = p_level_id for update;
    if not found then
      return query select 'not_found'::text, null::uuid, null::integer;
      return;
    end if;
    if v_row.status <> 'draft' then
      return query select 'invalid_state'::text, v_row.id, v_row.version;
      return;
    end if;
    if v_row.author_id is distinct from p_actor then
      return query select 'not_author'::text, v_row.id, v_row.version;
      return;
    end if;
    update public.level_versions
    set public_payload = p_public, private_scoring = p_scoring
    where id = v_row.id
    returning * into v_row;
  end if;

  insert into public.audit_logs (actor_id, action, target_id, detail)
  values (p_actor, 'draft_saved', v_row.id, jsonb_build_object('version', v_row.version));
  return query select 'ok'::text, v_row.id, v_row.version;
end;
$$;

-- submit (author, editor role), reject (reviewer, with a note), archive (reviewer).
create function public.admin_transition_version(
  p_actor uuid, p_version_id uuid, p_action text, p_note text default null
)
returns table (outcome text, status text)
language plpgsql
set search_path = ''
as $$
declare
  v_row public.level_versions%rowtype;
  v_role text := case when p_action = 'submit' then 'editor' else 'reviewer' end;
begin
  if p_action not in ('submit', 'reject', 'archive') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if not private.has_staff_role(p_actor, v_role) then
    return query select 'forbidden'::text, null::text;
    return;
  end if;
  select * into v_row from public.level_versions v where v.id = p_version_id for update;
  if not found then
    return query select 'not_found'::text, null::text;
    return;
  end if;

  if p_action = 'submit' then
    if v_row.status <> 'draft' then
      return query select 'invalid_state'::text, v_row.status;
      return;
    end if;
    if v_row.author_id is distinct from p_actor then
      return query select 'not_author'::text, v_row.status;
      return;
    end if;
    update public.level_versions set status = 'in_review', submitted_at = now(), review_note = null
    where id = v_row.id;
    insert into public.audit_logs (actor_id, action, target_id) values (p_actor, 'submitted', v_row.id);
    return query select 'ok'::text, 'in_review'::text;
  elsif p_action = 'reject' then
    if v_row.status <> 'in_review' then
      return query select 'invalid_state'::text, v_row.status;
      return;
    end if;
    update public.level_versions set status = 'draft', submitted_at = null, review_note = p_note
    where id = v_row.id;
    insert into public.audit_logs (actor_id, action, target_id, detail)
    values (p_actor, 'rejected', v_row.id, jsonb_build_object('note', p_note));
    return query select 'ok'::text, 'draft'::text;
  else
    if v_row.status <> 'published' then
      return query select 'invalid_state'::text, v_row.status;
      return;
    end if;
    -- The level is taken off the map first: the game never points at an archived version.
    update public.levels set current_version_id = null where current_version_id = v_row.id;
    update public.level_versions set status = 'archived' where id = v_row.id;
    insert into public.audit_logs (actor_id, action, target_id) values (p_actor, 'archived', v_row.id);
    return query select 'ok'::text, 'archived'::text;
  end if;
end;
$$;

-- Publishes a reviewed version and makes it the level's live version in one transaction; the
-- previous live version is archived. Reviewer ≠ author. A retry returns the original result.
create function public.admin_publish_version(
  p_actor uuid, p_level_id uuid, p_version_id uuid, p_checks jsonb
)
returns table (outcome text, published_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_row public.level_versions%rowtype;
begin
  if not private.has_staff_role(p_actor, 'reviewer') then
    return query select 'forbidden'::text, null::timestamptz;
    return;
  end if;
  perform 1 from public.levels where id = p_level_id for update;
  if not found then
    return query select 'not_found'::text, null::timestamptz;
    return;
  end if;
  select * into v_row from public.level_versions v
  where v.id = p_version_id and v.level_id = p_level_id for update;
  if not found then
    return query select 'not_found'::text, null::timestamptz;
    return;
  end if;
  if v_row.status = 'published' and v_row.reviewer_id = p_actor then
    return query select 'already_published'::text, v_row.published_at;
    return;
  end if;
  if v_row.status <> 'in_review' then
    return query select 'invalid_state'::text, null::timestamptz;
    return;
  end if;
  if v_row.author_id is null or v_row.author_id = p_actor then
    return query select 'same_person'::text, null::timestamptz;
    return;
  end if;

  update public.levels set current_version_id = null where id = p_level_id;
  update public.level_versions set status = 'archived'
  where level_id = p_level_id and status = 'published';
  update public.level_versions
  set status = 'published', reviewer_id = p_actor, reviewed_at = now(), published_at = now()
  where id = v_row.id
  returning * into v_row;
  update public.levels set current_version_id = v_row.id where id = p_level_id;
  insert into public.audit_logs (actor_id, action, target_id, detail)
  values (p_actor, 'published', v_row.id, jsonb_build_object('checks', p_checks, 'version', v_row.version));
  return query select 'ok'::text, v_row.published_at;
end;
$$;

revoke all on function public.admin_create_level(uuid, text, smallint, text) from public, anon, authenticated;
revoke all on function public.admin_save_draft(uuid, uuid, jsonb, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.admin_transition_version(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_publish_version(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_create_level(uuid, text, smallint, text) to service_role;
grant execute on function public.admin_save_draft(uuid, uuid, jsonb, jsonb, uuid) to service_role;
grant execute on function public.admin_transition_version(uuid, uuid, text, text) to service_role;
grant execute on function public.admin_publish_version(uuid, uuid, uuid, jsonb) to service_role;
