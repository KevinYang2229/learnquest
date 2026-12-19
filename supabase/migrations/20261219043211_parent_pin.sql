-- Parent PIN (ADR-035, PRD F03 家長區重新驗證): a family PIN guards the parent area after child
-- mode. Only a bcrypt hash is stored. Checking the PIN and counting failures happen in one
-- transaction, so a child cannot read the PIN in the browser or guess without limit. The table is
-- server-only: the Edge API (service role) resolves the family from the parent JWT first.
-- Forward-only; adds a table and functions, changes no existing data.

create table public.family_pins (
  family_id uuid primary key references public.families (id) on delete cascade,
  pin_hash text not null,
  -- Consecutive wrong PINs since the last success or lock; reset when the lock starts.
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.family_pins enable row level security;
revoke all on public.family_pins from anon, authenticated;

-- Whether the family has a PIN, and until when it is locked (null when not locked at p_now).
create function public.family_pin_status(p_family_id uuid, p_now timestamptz)
returns table (is_set boolean, locked_until timestamptz)
language sql
stable
set search_path = ''
as $$
  select
    exists (select 1 from public.family_pins p where p.family_id = p_family_id),
    (
      select case when p.locked_until > p_now then p.locked_until end
      from public.family_pins p
      where p.family_id = p_family_id
    );
$$;

-- Sets the PIN. Without p_replace an existing PIN is kept ('exists'): the first PIN needs no
-- fresh sign-in, a change does, and the API decides which call is allowed. Replacing clears the
-- failure count and any lock (the parent proved control of the account by e-mail).
create function public.set_family_pin(p_family_id uuid, p_pin text, p_replace boolean)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'PIN must be 4 to 6 digits' using errcode = '22023';
  end if;
  if p_replace then
    insert into public.family_pins (family_id, pin_hash)
    values (p_family_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
    on conflict (family_id) do update
      set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null,
        updated_at = now();
    return 'set';
  end if;
  insert into public.family_pins (family_id, pin_hash)
  values (p_family_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (family_id) do nothing;
  return case when found then 'set' else 'exists' end;
end;
$$;

-- Checks one PIN entry. The row is locked, so concurrent guesses are counted one by one.
-- After p_max_attempts consecutive failures the PIN locks for p_lock_seconds; while locked no
-- entry is compared, not even the right one.
create function public.verify_family_pin(
  p_family_id uuid,
  p_pin text,
  p_now timestamptz,
  p_max_attempts integer,
  p_lock_seconds integer
)
returns table (outcome text, remaining_attempts integer, locked_until timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_pin public.family_pins%rowtype;
  v_failed integer;
  v_until timestamptz;
begin
  if p_max_attempts < 1 or p_lock_seconds < 1 then
    raise exception 'invalid limits' using errcode = '22023';
  end if;
  select * into v_pin from public.family_pins p where p.family_id = p_family_id for update;
  if not found then
    return query select 'not_set'::text, null::integer, null::timestamptz;
    return;
  end if;
  if v_pin.locked_until is not null and v_pin.locked_until > p_now then
    return query select 'locked'::text, 0, v_pin.locked_until;
    return;
  end if;
  if p_pin is not null and v_pin.pin_hash = extensions.crypt(p_pin, v_pin.pin_hash) then
    update public.family_pins set failed_attempts = 0, locked_until = null
    where family_id = p_family_id;
    return query select 'ok'::text, p_max_attempts, null::timestamptz;
    return;
  end if;
  v_failed := v_pin.failed_attempts + 1;
  if v_failed >= p_max_attempts then
    v_until := p_now + make_interval(secs => p_lock_seconds);
    update public.family_pins set failed_attempts = 0, locked_until = v_until
    where family_id = p_family_id;
    return query select 'locked'::text, 0, v_until;
    return;
  end if;
  update public.family_pins set failed_attempts = v_failed, locked_until = null
  where family_id = p_family_id;
  return query select 'incorrect'::text, p_max_attempts - v_failed, null::timestamptz;
end;
$$;

revoke all on function public.family_pin_status(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.family_pin_status(uuid, timestamptz) to service_role;
revoke all on function public.set_family_pin(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.set_family_pin(uuid, text, boolean) to service_role;
revoke all on function public.verify_family_pin(uuid, text, timestamptz, integer, integer)
  from public, anon, authenticated;
grant execute on function public.verify_family_pin(uuid, text, timestamptz, integer, integer)
  to service_role;
