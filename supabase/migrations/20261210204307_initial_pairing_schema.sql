-- GHÉP ĐÔI XÓM NGHÈO — initial database schema.
-- See BACKEND_SPEC.md §3–4, §7. No real names, rules, credentials or auth IDs.
-- Bootstrap: create the Host in Supabase Auth, then insert private.events(id=1)
-- with its real auth.users.id. Until then, the public state is an empty draft.
create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
-- Supabase functions default to PUBLIC EXECUTE unless explicitly revoked.
-- Future exposed RPCs must explicitly revoke PUBLIC/anon/authenticated.

create table private.events (
  id smallint primary key default 1 check (id = 1),
  name text not null default 'GHÉP ĐÔI XÓM NGHÈO' check (btrim(name) <> ''),
  admin_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','active','completed')),
  version bigint not null default 0 check (version >= 0),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  constraint events_lifecycle_timestamps check (
    (status = 'draft' and started_at is null and ended_at is null) or
    (status = 'active' and started_at is not null and started_at >= created_at and ended_at is null) or
    (status = 'completed' and started_at is not null and started_at >= created_at
      and ended_at is not null and ended_at >= started_at)
  )
);
create index events_admin_user_idx on private.events(admin_user_id);

create table private.participants (
  id uuid primary key default gen_random_uuid(),
  event_id smallint not null default 1 references private.events(id) on delete restrict,
  display_name text not null check (display_name = btrim(display_name) and char_length(display_name) between 1 and 80 and display_name ~ '[^[:space:]]'),
  gender text not null check (gender in ('male','female')),
  status text not null default 'available' check (status in ('available','reserved','matched','withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now() check (updated_at >= created_at),
  constraint participants_event_id_gender_key unique(event_id,id,gender)
);
create index participants_pool_idx on private.participants(event_id,gender,status);

create table private.pairing_rules (
  id uuid primary key default gen_random_uuid(),
  event_id smallint not null default 1 references private.events(id) on delete restrict,
  male_id uuid not null,
  female_id uuid not null,
  male_gender text generated always as ('male'::text) stored,
  female_gender text generated always as ('female'::text) stored,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  constraint rules_male_fk foreign key(event_id,male_id,male_gender)
    references private.participants(event_id,id,gender) on delete restrict,
  constraint rules_female_fk foreign key(event_id,female_id,female_gender)
    references private.participants(event_id,id,gender) on delete restrict,
  constraint rules_distinct_players check (male_id <> female_id)
);
create unique index pairing_rules_enabled_male_key on private.pairing_rules(event_id,male_id) where enabled;
create unique index pairing_rules_enabled_female_key on private.pairing_rules(event_id,female_id) where enabled;
create index pairing_rules_male_fk_idx on private.pairing_rules(event_id,male_id,male_gender);
create index pairing_rules_female_fk_idx on private.pairing_rules(event_id,female_id,female_gender);

create table private.pairs (
  id uuid primary key default gen_random_uuid(),
  event_id smallint not null default 1 references private.events(id) on delete restrict,
  male_id uuid not null,
  female_id uuid not null,
  male_gender text generated always as ('male'::text) stored,
  female_gender text generated always as ('female'::text) stored,
  round_number integer not null check (round_number > 0),
  request_id uuid not null,
  status text not null default 'pending' check (status in ('pending','confirmed')),
  shuffle_at timestamptz not null,
  face_down_at timestamptz not null,
  shuffle_seed integer not null,
  male_reveal_at timestamptz,
  female_reveal_at timestamptz,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  constraint pairs_male_fk foreign key(event_id,male_id,male_gender)
    references private.participants(event_id,id,gender) on delete restrict,
  constraint pairs_female_fk foreign key(event_id,female_id,female_gender)
    references private.participants(event_id,id,gender) on delete restrict,
  constraint pairs_distinct_players check (male_id <> female_id),
  constraint pairs_unique_male unique(event_id,male_id),
  constraint pairs_unique_female unique(event_id,female_id),
  constraint pairs_unique_round unique(event_id,round_number),
  constraint pairs_unique_request unique(event_id,request_id),
  constraint pairs_shuffle_timing check (shuffle_at >= created_at and face_down_at >= shuffle_at),
  constraint pairs_male_reveal_timing check (male_reveal_at is null or male_reveal_at >= face_down_at),
  constraint pairs_female_reveal_timing check (female_reveal_at is null or female_reveal_at >= face_down_at),
  constraint pairs_confirmation_timing check (
    (status = 'pending' and confirmed_at is null) or
    (status = 'confirmed' and male_reveal_at is not null and female_reveal_at is not null
      and confirmed_at is not null and confirmed_at >= greatest(male_reveal_at,female_reveal_at) + interval '1 second')
  )
);
create unique index pairs_single_pending_key on private.pairs(event_id) where status = 'pending';

create table public.live_state (
  id smallint primary key default 1 check (id = 1),
  version bigint not null default 0 check (version >= 0),
  updated_at timestamptz not null default now(),
  payload jsonb not null,
  constraint live_state_payload_shape check (
    (jsonb_typeof(payload) = 'object'
     and payload->'version' = to_jsonb(version)
     and payload->>'eventStatus' in ('draft','active','completed')
     and jsonb_typeof(payload->'roster') = 'object'
     and jsonb_typeof(payload#>'{roster,male}') = 'array'
     and jsonb_typeof(payload#>'{roster,female}') = 'array'
     and jsonb_typeof(payload->'totals') = 'object'
     and jsonb_typeof(payload->'history') = 'array'
     and jsonb_typeof(payload->'round') in ('null','object')) is true
  ),
  constraint live_state_empty_draft check (
    payload->>'eventStatus' <> 'draft' or
    (payload->'roster' = '{"male":[],"female":[]}'::jsonb
     and payload->'totals' = '{"male":0,"female":0}'::jsonb
     and payload->'history' = '[]'::jsonb
     and payload->'round' = 'null'::jsonb)
  )
);

-- DB-level guards. The later RPCs must still take the same events row lock,
-- authorize the actor, enforce cross-table state invariants and build a
-- whitelisted projection atomically. No application RPC is exposed here.
create function private.guard_event() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Event cannot be deleted' using errcode='23514'; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.version <> 0 then
      raise exception 'Event must begin in draft at version 0' using errcode='23514';
    end if;
    return new;
  end if;
  if new.id <> old.id or new.created_at <> old.created_at or new.admin_user_id <> old.admin_user_id
     or new.version < old.version or
     (old.status='draft' and new.status not in ('draft','active')) or
     (old.status='active' and new.status not in ('active','completed')) or
     (old.status='completed' and new is distinct from old) or
     (old.started_at is not null and new.started_at is distinct from old.started_at) then
    raise exception 'Invalid event transition' using errcode='23514';
  end if;
  if old.status='draft' and new.status='active' then
    if not exists(select 1 from private.participants where event_id=new.id and gender='male' and status='available')
       or not exists(select 1 from private.participants where event_id=new.id and gender='female' and status='available')
       or exists(select 1 from private.pairing_rules r join private.participants m on m.id=r.male_id
         join private.participants f on f.id=r.female_id where r.event_id=new.id and r.enabled
         and (m.status<>'available' or f.status<>'available')) then
      raise exception 'Invalid pools or active rules' using errcode='23514';
    end if;
  end if;
  if new.status='completed' and exists(select 1 from private.pairs where event_id=new.id and status='pending') then
    raise exception 'Pending round must be confirmed' using errcode='23514';
  end if;
  return new;
end $$;
create trigger guard_event before insert or update or delete on private.events
for each row execute function private.guard_event();

create function private.guard_participant() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then raise exception 'Withdraw participants instead of deleting' using errcode='23514'; end if;
  select status into s from private.events where id=new.event_id for update;
  if not found then raise exception 'Event is not initialized' using errcode='23503'; end if;
  if tg_op='INSERT' then
    if s<>'draft' or new.status not in ('available','withdrawn') then
      raise exception 'Only draft accepts new participants' using errcode='23514';
    end if;
  else
    if new.id<>old.id or new.event_id<>old.event_id or new.created_at<>old.created_at
       or s='completed' then raise exception 'Participant is immutable' using errcode='23514'; end if;
    if s='draft' then
      if new.status not in ('available','withdrawn') then raise exception 'Invalid draft status' using errcode='23514'; end if;
      if (new.status='withdrawn' or new.gender<>old.gender) and exists(
        select 1 from private.pairing_rules where event_id=new.event_id and enabled
          and (male_id=new.id or female_id=new.id)
      ) then raise exception 'Disable the active pairing rule first' using errcode='23514'; end if;
    elsif new.display_name<>old.display_name or new.gender<>old.gender or not (
      new.status=old.status or (old.status='available' and new.status='reserved')
      or (old.status='reserved' and new.status='matched')
    ) then raise exception 'Roster frozen after start' using errcode='23514';
    end if;
    new.updated_at=clock_timestamp();
  end if;
  return new;
end $$;
create trigger guard_participant before insert or update or delete on private.participants
for each row execute function private.guard_participant();

create function private.guard_rule() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then raise exception 'Disable rules instead of deleting' using errcode='23514'; end if;
  select status into s from private.events where id=new.event_id for update;
  if not found then raise exception 'Event is not initialized' using errcode='23503'; end if;
  if s<>'draft' then raise exception 'Rules frozen after start' using errcode='23514'; end if;
  if tg_op='UPDATE' and (new.id<>old.id or new.event_id<>old.event_id or new.created_at<>old.created_at) then
    raise exception 'Rule identity is immutable' using errcode='23514';
  end if;
  if new.enabled and exists(select 1 from private.participants where event_id=new.event_id
      and id in (new.male_id,new.female_id) and status<>'available') then
    raise exception 'Enabled rule requires available participants' using errcode='23514';
  end if;
  return new;
end $$;
create trigger guard_rule before insert or update or delete on private.pairing_rules
for each row execute function private.guard_rule();

create function private.guard_pair() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then raise exception 'Drawn pair cannot be deleted' using errcode='23514'; end if;
  select status into s from private.events where id=new.event_id for update;
  if not found then raise exception 'Event is not initialized' using errcode='23503'; end if;
  if s<>'active' then raise exception 'Pair commands require active event' using errcode='23514'; end if;
  if tg_op='INSERT' then
    if new.status<>'pending' or new.male_reveal_at is not null or new.female_reveal_at is not null then
      raise exception 'New pair must be hidden and pending' using errcode='23514'; end if;
    if new.round_number <> (select coalesce(max(round_number),0)+1 from private.pairs where event_id=new.event_id) then
      raise exception 'Round must be sequential' using errcode='23514'; end if;
    if exists(select 1 from private.participants where event_id=new.event_id and id in(new.male_id,new.female_id) and status<>'available') then
      raise exception 'Pair must use available participants' using errcode='23514'; end if;
  else
    if new.id<>old.id or new.event_id<>old.event_id or new.male_id<>old.male_id or new.female_id<>old.female_id
       or new.round_number<>old.round_number or new.request_id<>old.request_id or new.shuffle_at<>old.shuffle_at
       or new.face_down_at<>old.face_down_at or new.shuffle_seed<>old.shuffle_seed or new.created_at<>old.created_at
       or (old.status='confirmed' and new is distinct from old)
       or (old.male_reveal_at is not null and new.male_reveal_at is distinct from old.male_reveal_at)
       or (old.female_reveal_at is not null and new.female_reveal_at is distinct from old.female_reveal_at) then
      raise exception 'Draw result and recorded reveals are immutable' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger guard_pair before insert or update or delete on private.pairs
for each row execute function private.guard_pair();

create function private.guard_live_state() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.version <= old.version or new.id<>old.id then
    raise exception 'Snapshot version must increase' using errcode='23514';
  end if;
  new.updated_at=clock_timestamp();
  return new;
end $$;
create trigger guard_live_state before update on public.live_state
for each row execute function private.guard_live_state();

alter table private.events enable row level security;
alter table private.participants enable row level security;
alter table private.pairing_rules enable row level security;
alter table private.pairs enable row level security;
alter table public.live_state enable row level security;

revoke all on all tables in schema private from public, anon, authenticated, service_role;
grant select, insert, update on private.events, private.participants, private.pairing_rules, private.pairs to service_role;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.guard_event(), private.guard_participant(), private.guard_rule(), private.guard_pair(), private.guard_live_state() to service_role;

revoke all on public.live_state from public, anon, authenticated, service_role;
grant select on public.live_state to anon, authenticated;
grant select, insert, update on public.live_state to service_role;
create policy live_state_read on public.live_state
  for select to anon, authenticated using (id=1);

insert into public.live_state(id,version,payload) values (1,0,
  '{"version":0,"eventStatus":"draft","roster":{"male":[],"female":[]},"totals":{"male":0,"female":0},"history":[],"round":null}'::jsonb);

-- Only sanitized projection is published; never add private tables.
alter publication supabase_realtime add table public.live_state;
