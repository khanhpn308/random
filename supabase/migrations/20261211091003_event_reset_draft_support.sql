-- Extend the controlled test reset to draft as well as completed events.
-- Active events remain immutable. This migration only changes the reset RPC; it does not run it.

create or replace function public.pairing_reset(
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
  if e.status not in ('draft','completed') then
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
    set status='draft',
        created_at=case when e.status='completed' then clock_timestamp() else created_at end,
        started_at=null,
        ended_at=null,
        version=version+1
    where id=1;
  perform private.publish_state();
  return public.pairing_admin_state(p_actor_id);
end $$;
