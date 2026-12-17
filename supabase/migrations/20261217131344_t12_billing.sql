-- T12 (ADR-026): provider-neutral billing on the built-in sandbox provider (nothing is charged).
-- Checkouts, subscriptions and processed provider events are server-only: the Edge API (service
-- role) is the only path, after it verified the parent JWT or the provider signature. The
-- entitlement is derived from subscriptions; no client can write it. Forward-only.

create table public.billing_checkouts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  provider text not null check (provider in ('sandbox')),
  plan_id text not null check (plan_id in ('monthly')),
  status text not null default 'open' check (status in ('open', 'completed', 'failed', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index billing_checkouts_family_idx on public.billing_checkouts (family_id);
create index billing_checkouts_created_by_idx on public.billing_checkouts (created_by);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  provider text not null check (provider in ('sandbox')),
  external_id text not null check (char_length(external_id) between 1 and 100),
  plan_id text not null check (plan_id in ('monthly')),
  status text not null check (status in ('active', 'expired', 'refunded')),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  -- Provider time of the last applied event: older events are stale (out-of-order delivery).
  last_event_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id)
);
-- One live subscription per family (a second paid checkout is reported, never stacked).
create unique index subscriptions_one_active_per_family on public.subscriptions (family_id)
  where status = 'active';

-- Every processed provider event once (webhook retries and replays are duplicates). No payload
-- and no personal data are kept: only what dedupe and auditing need.
create table public.payment_events (
  provider text not null check (provider in ('sandbox')),
  event_id text not null check (char_length(event_id) between 1 and 100),
  type text not null,
  external_id text,
  outcome text not null check (
    outcome in ('processing', 'applied', 'stale', 'ignored', 'already_subscribed')
  ),
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now(),
  primary key (provider, event_id)
);

alter table public.billing_checkouts enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payment_events enable row level security;
revoke all on public.billing_checkouts, public.subscriptions, public.payment_events
  from anon, authenticated;

-- Applies one verified provider event in a single transaction. The event row is inserted first,
-- so a concurrent copy of the same event waits on the primary key and then reports a duplicate.
-- 'unknown_subscription' records nothing: the provider retries after the subscription exists.
create function public.billing_apply_event(
  p_provider text,
  p_event_id text,
  p_type text,
  p_occurred_at timestamptz,
  p_checkout_id uuid default null,
  p_external_id text default null,
  p_period_end timestamptz default null
)
returns table (outcome text)
language plpgsql
set search_path = ''
as $$
declare
  v_checkout public.billing_checkouts%rowtype;
  v_sub public.subscriptions%rowtype;
  v_outcome text;
begin
  insert into public.payment_events (provider, event_id, type, external_id, outcome, occurred_at)
  values (p_provider, p_event_id, p_type, p_external_id, 'processing', p_occurred_at)
  on conflict (provider, event_id) do nothing;
  if not found then
    return query select 'duplicate'::text;
    return;
  end if;

  if p_type in ('checkout.completed', 'checkout.failed') then
    select * into v_checkout from public.billing_checkouts c where c.id = p_checkout_id for update;
    if not found or v_checkout.status <> 'open' then
      v_outcome := 'ignored';
    elsif p_type = 'checkout.failed' then
      update public.billing_checkouts set status = 'failed' where id = v_checkout.id;
      v_outcome := 'applied';
    else
      -- Serialise per family, then retire a period that ended without an expiry event.
      perform 1 from public.families f where f.id = v_checkout.family_id for update;
      update public.subscriptions s set status = 'expired', updated_at = now()
      where s.family_id = v_checkout.family_id and s.status = 'active'
        and s.current_period_end <= p_occurred_at;
      update public.billing_checkouts set status = 'completed' where id = v_checkout.id;
      if exists (
        select 1 from public.subscriptions s
        where s.family_id = v_checkout.family_id and s.status = 'active'
      ) then
        v_outcome := 'already_subscribed';
      else
        insert into public.subscriptions (
          family_id, provider, external_id, plan_id, status, current_period_end, last_event_at
        )
        values (
          v_checkout.family_id, p_provider, p_external_id, v_checkout.plan_id, 'active',
          p_period_end, p_occurred_at
        )
        on conflict (provider, external_id) do nothing;
        v_outcome := case when found then 'applied' else 'ignored' end;
      end if;
    end if;
  elsif p_type in (
    'subscription.renewed', 'subscription.canceled', 'subscription.expired', 'subscription.refunded'
  ) then
    select * into v_sub from public.subscriptions s
    where s.provider = p_provider and s.external_id = p_external_id for update;
    if not found then
      delete from public.payment_events e where e.provider = p_provider and e.event_id = p_event_id;
      return query select 'unknown_subscription'::text;
      return;
    end if;
    if p_occurred_at < v_sub.last_event_at then
      v_outcome := 'stale';
    elsif v_sub.status <> 'active' then
      v_outcome := 'ignored';
    else
      update public.subscriptions s set
        current_period_end = case
          when p_type = 'subscription.renewed' then greatest(s.current_period_end, p_period_end)
          else s.current_period_end end,
        cancel_at_period_end = s.cancel_at_period_end or p_type = 'subscription.canceled',
        status = case p_type
          when 'subscription.expired' then 'expired'
          when 'subscription.refunded' then 'refunded'
          else s.status end,
        last_event_at = p_occurred_at,
        updated_at = now()
      where s.id = v_sub.id;
      v_outcome := 'applied';
    end if;
  else
    raise exception 'unknown_event_type' using errcode = '22023';
  end if;

  update public.payment_events e set outcome = v_outcome
  where e.provider = p_provider and e.event_id = p_event_id;
  return query select v_outcome;
end;
$$;

revoke all on function public.billing_apply_event(text, text, text, timestamptz, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.billing_apply_event(text, text, text, timestamptz, uuid, text, timestamptz)
  to service_role;
