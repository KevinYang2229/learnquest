-- T08 (ADR-023): level completion, the first-completion reward ledger and resumable sessions.
-- Forward-only and additive. Like the T07 play tables, nothing here is readable or writable by a
-- client role: the Edge API (service role) is the only path (rewards are server-granted, F06).

-- One unfinished session per child and level, so leaving and coming back resumes it (GDD).
create unique index sessions_one_active_per_level
  on public.sessions (child_id, level_id) where status = 'active';

create table public.reward_ledger (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  child_id uuid not null,
  session_id uuid not null,
  level_id uuid not null references public.levels (id) on delete restrict,
  reason text not null check (reason in ('first_completion')),
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  foreign key (family_id, child_id) references public.children (family_id, id) on delete cascade,
  foreign key (child_id, session_id) references public.sessions (child_id, id) on delete cascade,
  -- Replays never pay twice (DATABASE-SCHEMA: unique(child_id, level_id, reason)).
  unique (child_id, level_id, reason)
);
create index reward_ledger_child_session_idx on public.reward_ledger (child_id, session_id);
create index reward_ledger_family_child_idx on public.reward_ledger (family_id, child_id);
create index reward_ledger_level_id_idx on public.reward_ledger (level_id);
create index reward_ledger_session_id_idx on public.reward_ledger (session_id);

alter table public.reward_ledger enable row level security;
revoke all on public.reward_ledger from anon, authenticated;

-- Completes a session in one transaction (DEVELOPMENT-SPEC §6): lock the session, check that every
-- task of the pinned version has a correct attempt, mark it completed and grant the reward once.
-- A retry on a completed session returns the original result. SECURITY INVOKER: only the service
-- role may execute it.
create function public.complete_session(p_session_id uuid, p_reward integer)
returns table (outcome text, stars_awarded integer, total_stars integer)
language plpgsql
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_missing integer;
  v_outcome text;
begin
  if p_reward is null or p_reward <= 0 then
    raise exception 'invalid_reward' using errcode = '22023';
  end if;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then
    return query select 'not_found'::text, 0, 0;
    return;
  end if;

  if v_session.status = 'abandoned' then
    v_outcome := 'closed';
  elsif v_session.status = 'completed' then
    v_outcome := 'already_completed';
  else
    select count(*) into v_missing
    from public.level_versions v
    cross join lateral jsonb_array_elements(v.public_payload -> 'tasks') as t(task)
    where v.id = v_session.version_id
      and not exists (
        select 1 from public.attempts a
        where a.session_id = v_session.id and a.task_id = t.task ->> 'id' and a.correct
      );
    if v_missing > 0 then
      v_outcome := 'incomplete';
    else
      update public.sessions set status = 'completed', completed_at = now()
      where id = v_session.id;
      insert into public.reward_ledger (family_id, child_id, session_id, level_id, reason, amount)
      values (v_session.family_id, v_session.child_id, v_session.id, v_session.level_id,
        'first_completion', p_reward)
      on conflict (child_id, level_id, reason) do nothing;
      v_outcome := 'completed';
    end if;
  end if;

  return query
  select v_outcome,
    coalesce((select sum(r.amount) from public.reward_ledger r where r.session_id = v_session.id), 0)::integer,
    coalesce((select sum(r.amount) from public.reward_ledger r where r.child_id = v_session.child_id), 0)::integer;
end;
$$;
revoke all on function public.complete_session(uuid, integer) from public, anon, authenticated;
grant execute on function public.complete_session(uuid, integer) to service_role;
