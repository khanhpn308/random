-- Reset a completed test event for reuse without deleting its participant roster or rules.
-- Host-only reset RPCs set app.pairing_reset transaction-locally for narrowly scoped cleanup.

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
    if pg_catalog.current_setting('app.pairing_reset',true)='on' and s='completed' then
      if new.id<>old.id or new.event_id<>old.event_id or new.created_at<>old.created_at
         or new.display_name<>old.display_name or new.gender<>old.gender
         or (new.avatar_path,new.avatar_scale,new.avatar_offset_x,new.avatar_offset_y)
            is distinct from
            (old.avatar_path,old.avatar_scale,old.avatar_offset_x,old.avatar_offset_y)
         or new.status<>'available' then
        raise exception 'Invalid participant reset' using errcode='23514';
      end if;
    elsif new.id<>old.id or new.event_id<>old.event_id or new.created_at<>old.created_at
       or s='completed' then
      raise exception 'Participant is immutable' using errcode='23514';
    elsif s='draft' then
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

create function public.pairing_reset_players(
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
  update private.participants set status='available'
    where event_id=1 and status<>'available';

  update private.events
    set status='draft',created_at=clock_timestamp(),started_at=null,ended_at=null,version=version+1
    where id=1;
  perform private.publish_state();
  return public.pairing_admin_state(p_actor_id);
end $$;

revoke all on function public.pairing_reset_players(uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.pairing_reset_players(uuid,bigint,text) to service_role;
