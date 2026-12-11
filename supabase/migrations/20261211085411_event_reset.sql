-- GHÉP ĐÔI XÓM NGHÈO — controlled reset for a completed event after Host attests it is test data.
-- The API cannot infer test/production environment; confirmation is an explicit Host responsibility.
-- This migration creates the reset capability; it does NOT execute a reset.
-- Host identity is verified by the Edge Function and rechecked by private.lock_host().
-- The transaction-local GUC is set only by public.pairing_reset().

create or replace function private.guard_event() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Event cannot be deleted' using errcode='23514';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.version <> 0 then
      raise exception 'Event must begin in draft at version 0' using errcode='23514';
    end if;
    return new;
  end if;

  -- The only permitted completed -> draft transition is the exact reset shape.
  if pg_catalog.current_setting('app.pairing_reset',true)='on'
     and old.status='completed' and new.status='draft'
     and new.id=old.id and new.name=old.name and new.admin_user_id=old.admin_user_id
     and new.created_at>=old.created_at and new.version=old.version+1
     and new.started_at is null and new.ended_at is null then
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

create or replace function private.guard_participant() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then
    if pg_catalog.current_setting('app.pairing_reset',true)='on' then return old; end if;
    raise exception 'Withdraw participants instead of deleting' using errcode='23514';
  end if;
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

create or replace function private.guard_rule() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then
    if pg_catalog.current_setting('app.pairing_reset',true)='on' then return old; end if;
    raise exception 'Disable rules instead of deleting' using errcode='23514';
  end if;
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

create or replace function private.guard_pair() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  if tg_op='DELETE' then
    if pg_catalog.current_setting('app.pairing_reset',true)='on' then return old; end if;
    raise exception 'Drawn pair cannot be deleted' using errcode='23514';
  end if;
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

-- service_role is held only by the server-side Edge Function; it is never in the browser.
-- DELETE is granted solely for the three event-data tables needed by this Host-only RPC.
grant delete on private.pairs, private.pairing_rules, private.participants to service_role;

create function public.pairing_reset(
  p_actor_id uuid,
  p_expected_version bigint,
  p_confirmation text
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events;
begin
  e:=private.lock_host(p_actor_id);
  if p_confirmation is distinct from 'RESET' then
    raise exception using errcode='PT400',message='INVALID_INPUT';
  end if;
  if e.status<>'completed' then
    raise exception using errcode='PT409',message='INVALID_STATE';
  end if;
  perform private.check_version(e.version,p_expected_version);
  if exists(select 1 from private.pairs where event_id=1 and status='pending') then
    raise exception using errcode='PT409',message='PENDING_ROUND';
  end if;

  perform pg_catalog.set_config('app.pairing_reset','on',true);
  delete from private.pairs where event_id=1;
  delete from private.pairing_rules where event_id=1;
  delete from private.participants where event_id=1;

  update private.events
    set status='draft',created_at=clock_timestamp(),started_at=null,ended_at=null,version=version+1
    where id=1;
  perform private.publish_state();
  return public.pairing_admin_state(p_actor_id);
end $$;

revoke all on function public.pairing_reset(uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.pairing_reset(uuid,bigint,text) to service_role;
