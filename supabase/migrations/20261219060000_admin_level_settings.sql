-- ADR-036: staff change a level's grade and access tier from the admin app.
-- The grade is part of the reviewed content (a teacher approved it for that grade), so it changes
-- only while no version is in review or published; drafts take the new grade. The access tier is
-- a product setting and changes at any time. Rules live in the database (as in T10), so no path
-- can move reviewed content to another grade. Forward-only; no data is removed.

alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (
  action in (
    'level_created', 'draft_saved', 'submitted', 'rejected', 'published', 'archived',
    'settings_changed'
  )
);

-- Reviewed content never moves to another grade.
create function private.guard_level_grade()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.grade is distinct from old.grade and exists (
    select 1 from public.level_versions v
    where v.level_id = new.id and v.status in ('in_review', 'published')
  ) then
    raise exception 'level_grade_locked' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger levels_grade_guard
  before update of grade on public.levels
  for each row execute function private.guard_level_grade();

-- Editor role. Outcomes: ok | forbidden | not_found | grade_locked.
create function public.admin_update_level(
  p_actor uuid, p_level_id uuid, p_grade smallint, p_access_tier text
)
returns table (outcome text)
language plpgsql
set search_path = ''
as $$
declare
  v_level public.levels;
begin
  if not private.has_staff_role(p_actor, 'editor') then
    return query select 'forbidden'::text;
    return;
  end if;
  select * into v_level from public.levels where id = p_level_id for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;
  if p_grade is distinct from v_level.grade and exists (
    select 1 from public.level_versions v
    where v.level_id = p_level_id and v.status in ('in_review', 'published')
  ) then
    return query select 'grade_locked'::text;
    return;
  end if;
  if p_grade is not distinct from v_level.grade and p_access_tier is not distinct from v_level.access_tier then
    return query select 'ok'::text;
    return;
  end if;

  update public.levels set grade = p_grade, access_tier = p_access_tier where id = p_level_id;
  if p_grade is distinct from v_level.grade then
    -- Drafts are not reviewed yet: they follow the level, so the next save still validates.
    update public.level_versions
    set public_payload = jsonb_set(public_payload, '{grade}', to_jsonb(p_grade))
    where level_id = p_level_id and status = 'draft';
  end if;
  insert into public.audit_logs (actor_id, action, target_id, detail)
  values (
    p_actor, 'settings_changed', p_level_id,
    jsonb_build_object(
      'from', jsonb_build_object('grade', v_level.grade, 'accessTier', v_level.access_tier),
      'to', jsonb_build_object('grade', p_grade, 'accessTier', p_access_tier)
    )
  );
  return query select 'ok'::text;
end;
$$;

revoke all on function private.guard_level_grade() from public, anon, authenticated;
revoke all on function public.admin_update_level(uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.admin_update_level(uuid, uuid, smallint, text) to service_role;
