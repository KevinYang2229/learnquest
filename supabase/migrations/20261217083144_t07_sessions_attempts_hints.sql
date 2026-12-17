-- T07 (ADR-022): levels and immutable versions, play sessions pinned to a version, attempts
-- deduplicated by client_event_id, and server-recorded hint events. Forward-only.
-- No client role can read or write these tables: the Edge API (service role) is the only path,
-- so private_scoring never reaches a browser and children never hold a parent JWT.

create table public.levels (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,64}$'),
  grade smallint not null check (grade in (2, 3)),
  access_tier text not null check (access_tier in ('free', 'premium')),
  current_version_id uuid,
  created_at timestamptz not null default now()
);

create table public.level_versions (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.levels (id) on delete restrict,
  version integer not null check (version >= 1),
  status text not null check (status in ('draft', 'in_review', 'published', 'archived')),
  public_payload jsonb not null,
  private_scoring jsonb not null,
  reviewer_id uuid references auth.users (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (level_id, version),
  unique (level_id, id),
  check ((status = 'published') = (published_at is not null) or status = 'archived')
);

-- current_version_id must point at a version of the same level.
alter table public.levels
  add constraint levels_current_version_fk
  foreign key (id, current_version_id) references public.level_versions (level_id, id);

-- Published content is immutable (CONTENT-SCHEMA): only archiving is allowed afterwards.
create function private.guard_published_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status in ('published', 'archived') and (
    new.public_payload is distinct from old.public_payload
    or new.private_scoring is distinct from old.private_scoring
    or new.version is distinct from old.version
    or new.level_id is distinct from old.level_id
    or (new.status <> 'archived' and new.status is distinct from old.status)
  ) then
    raise exception 'published_version_immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger level_versions_immutable
  before update on public.level_versions
  for each row execute function private.guard_published_version();

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  child_id uuid not null,
  level_id uuid not null,
  version_id uuid not null,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  -- Child belongs to the family; version belongs to the level (DATABASE-SCHEMA).
  foreign key (family_id, child_id) references public.children (family_id, id) on delete cascade,
  foreign key (level_id, version_id) references public.level_versions (level_id, id),
  unique (child_id, id)
);
create index sessions_child_id_idx on public.sessions (child_id);
create index sessions_family_id_idx on public.sessions (family_id);
create index sessions_version_id_idx on public.sessions (level_id, version_id);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  task_id text not null,
  client_event_id uuid not null,
  response jsonb not null,
  correct boolean not null,
  error_code text check (error_code in ('quantity', 'relation', 'operation', 'unknown')),
  hints integer not null check (hints >= 0),
  is_first boolean not null,
  context_key text not null,
  created_at timestamptz not null default now(),
  unique (session_id, client_event_id),
  check (correct = (error_code is null))
);
-- At most one first attempt per task and session.
create unique index attempts_first_per_task on public.attempts (session_id, task_id) where is_first;

create table public.hint_events (
  session_id uuid not null references public.sessions (id) on delete cascade,
  task_id text not null,
  event_id uuid not null,
  hint_index integer not null check (hint_index >= 0),
  created_at timestamptz not null default now(),
  primary key (session_id, event_id),
  unique (session_id, task_id, hint_index)
);

alter table public.levels enable row level security;
alter table public.level_versions enable row level security;
alter table public.sessions enable row level security;
alter table public.attempts enable row level security;
alter table public.hint_events enable row level security;

-- Default deny: no policies, no grants for client roles. Only the service role (Edge API) acts.
revoke all on public.levels, public.level_versions, public.sessions, public.attempts,
  public.hint_events from anon, authenticated;
revoke all on function private.guard_published_version() from public, anon, authenticated;
