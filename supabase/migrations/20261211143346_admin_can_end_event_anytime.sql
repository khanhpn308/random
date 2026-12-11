-- GHÉP ĐÔI XÓM NGHÈO — Host may end an active event at any time.
-- A pending draw is cancelled atomically and its reserved participants return
-- to the unmatched roster. Confirmed pairs and history remain unchanged.
-- The existing Host identity check and optimistic version check stay enforced.

alter table private.pairs drop constraint pairs_status_check;
alter table private.pairs add constraint pairs_status_check
  check (status in ('pending','confirmed','cancelled'));

alter table private.pairs drop constraint pairs_confirmation_timing;
alter table private.pairs add constraint pairs_confirmation_timing check (
  (status in ('pending','cancelled') and confirmed_at is null) or
  (status='confirmed' and male_reveal_at is not null and female_reveal_at is not null
    and confirmed_at is not null
    and confirmed_at >= greatest(male_reveal_at,female_reveal_at) + interval '1 second')
);

create or replace function private.guard_event() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op='DELETE' then
    raise exception 'Event cannot be deleted' using errcode='23514';
  end if;
  if tg_op='INSERT' then
    if new.status<>'draft' or new.version<>0 then
      raise exception 'Event must begin in draft at version 0' using errcode='23514';
    end if;
    return new;
  end if;
  if pg_catalog.current_setting('app.pairing_reset',true)='on'
     and old.status='completed' and new.status='draft'
     and new.id=old.id and new.name=old.name and new.admin_user_id=old.admin_user_id
     and new.created_at>=old.created_at and new.version=old.version+1
     and new.started_at is null and new.ended_at is null then
    return new;
  end if;
  if new.id<>old.id or new.created_at<>old.created_at or new.admin_user_id<>old.admin_user_id
     or new.version<old.version or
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
  if old.status='active' and new.status='completed'
     and pg_catalog.current_setting('app.pairing_complete',true) is distinct from 'on' then
    raise exception 'Event completion must use the Host completion RPC' using errcode='23514';
  end if;
  if new.status='completed' and exists(
    select 1 from private.pairs where event_id=new.id and status='pending'
  ) then
    raise exception 'Pending round must be cancelled before completion' using errcode='23514';
  end if;
  return new;
end $$;

create or replace function private.guard_participant() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text; allow_release boolean;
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
    else
      allow_release:=pg_catalog.current_setting('app.pairing_complete',true)='on';
      if new.display_name<>old.display_name or new.gender<>old.gender or not (
        new.status=old.status
        or (old.status='available' and new.status='reserved')
        or (old.status='reserved' and new.status='matched')
        or (old.status='reserved' and new.status='available' and allow_release)
      ) then
        raise exception 'Roster frozen after start' using errcode='23514';
      end if;
    end if;
    new.updated_at=clock_timestamp();
  end if;
  return new;
end $$;

create or replace function private.guard_pair() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare s text; allow_cancel boolean;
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
    if new.round_number<>(select coalesce(max(round_number),0)+1 from private.pairs where event_id=new.event_id) then
      raise exception 'Round must be sequential' using errcode='23514'; end if;
    if exists(select 1 from private.participants where event_id=new.event_id
      and id in(new.male_id,new.female_id) and status<>'available') then
      raise exception 'Pair must use available participants' using errcode='23514'; end if;
  else
    if new.id<>old.id or new.event_id<>old.event_id or new.male_id<>old.male_id or new.female_id<>old.female_id
       or new.round_number<>old.round_number or new.request_id<>old.request_id or new.shuffle_at<>old.shuffle_at
       or new.face_down_at<>old.face_down_at or new.shuffle_seed<>old.shuffle_seed or new.created_at<>old.created_at
       or (old.male_reveal_at is not null and new.male_reveal_at is distinct from old.male_reveal_at)
       or (old.female_reveal_at is not null and new.female_reveal_at is distinct from old.female_reveal_at) then
      raise exception 'Draw result and recorded reveals are immutable' using errcode='23514';
    end if;
    if old.status='confirmed' and new is distinct from old then
      raise exception 'Confirmed pair is immutable' using errcode='23514';
    end if;
    if old.status='cancelled' and new is distinct from old then
      raise exception 'Cancelled pair is immutable' using errcode='23514';
    end if;
    if old.status='pending' and new.status not in ('pending','confirmed','cancelled') then
      raise exception 'Invalid pair status transition' using errcode='23514';
    end if;
    allow_cancel:=pg_catalog.current_setting('app.pairing_complete',true)='on';
    if old.status='pending' and new.status='cancelled' and not allow_cancel then
      raise exception 'Pending pair cancellation requires Host completion' using errcode='23514';
    end if;
  end if;
  return new;
end $$;

create or replace function private.publish_state() returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $
declare e private.events; snap jsonb; r private.pairs; male_roster jsonb; female_roster jsonb;
  total_m bigint; total_f bigint; history jsonb; round_json jsonb;
begin
  select * into strict e from private.events where id=1 for update;
  if e.status='draft' then
    snap:=jsonb_build_object('version',e.version,'eventStatus','draft',
      'roster','{"male":[],"female":[]}'::jsonb,'totals','{"male":0,"female":0}'::jsonb,
      'history','[]'::jsonb,'round',null);
  else
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name) order by created_at,id)
      filter(where status in ('available','reserved')),'[]'::jsonb),count(*)
      into male_roster,total_m from private.participants
      where event_id=1 and gender='male' and status<>'withdrawn';
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name) order by created_at,id)
      filter(where status in ('available','reserved')),'[]'::jsonb),count(*)
      into female_roster,total_f from private.participants
      where event_id=1 and gender='female' and status<>'withdrawn';
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'number',p.round_number,
      'male',jsonb_build_object('id',m.id,'name',m.display_name),
      'female',jsonb_build_object('id',f.id,'name',f.display_name),
      'confirmedAt',p.confirmed_at) order by p.round_number),'[]'::jsonb)
      into history from private.pairs p join private.participants m on m.id=p.male_id
      join private.participants f on f.id=p.female_id where p.event_id=1 and p.status='confirmed';
    select * into r from private.pairs
      where event_id=1 and status in ('pending','confirmed')
      order by round_number desc limit 1;
    if found then round_json:=private.round_projection(r); end if;
    snap:=jsonb_build_object('version',e.version,'eventStatus',e.status,
      'roster',jsonb_build_object('male',male_roster,'female',female_roster),
      'totals',jsonb_build_object('male',total_m,'female',total_f),
      'history',history,'round',round_json);
  end if;
  update public.live_state set version=e.version,payload=snap where id=1;
  if not found then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  return snap;
end $$;

create or replace function public.pairing_complete(
  p_actor_id uuid,
  p_expected_version bigint,
  p_acknowledge_remaining boolean default false
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.pairs; changed int;
begin
  e:=private.lock_host(p_actor_id);
  if e.status='completed' then return private.state_response(); end if;
  if e.status<>'active' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  perform private.check_version(e.version,p_expected_version);
  perform pg_catalog.set_config('app.pairing_complete','on',true);
  select * into r from private.pairs
    where event_id=1 and status='pending'
    order by round_number desc limit 1 for update;
  if found then
    update private.pairs set status='cancelled' where id=r.id and status='pending';
    update private.participants set status='available'
      where event_id=1 and status='reserved' and id in (r.male_id,r.female_id);
    get diagnostics changed=row_count;
    if changed<>2 then
      raise exception using errcode='PT409',message='INVALID_STATE';
    end if;
  end if;
  update private.events set status='completed',ended_at=clock_timestamp(),version=version+1 where id=1;
  perform private.publish_state();
  return private.state_response();
end $$;