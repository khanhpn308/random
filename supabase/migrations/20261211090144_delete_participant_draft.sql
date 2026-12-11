-- Host-only, optimistic-concurrency-protected participant deletion in draft.
-- Any rules that reference the participant are removed in the same transaction.
-- The transaction-local flag is only honored by the guarded DELETE triggers.

create function public.pairing_delete_participant(
  p_actor_id uuid,
  p_id uuid,
  p_expected_version bigint
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  e private.events;
  removed integer;
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then
    raise exception using errcode='PT409',message='INVALID_STATE';
  end if;
  perform private.check_version(e.version,p_expected_version);
  if p_id is null or not exists(
    select 1 from private.participants where event_id=1 and id=p_id
  ) then
    raise exception using errcode='PT400',message='INVALID_INPUT';
  end if;
  if exists(
    select 1 from private.pairs
    where event_id=1 and (male_id=p_id or female_id=p_id)
  ) then
    raise exception using errcode='PT409',message='INVALID_STATE';
  end if;

  perform pg_catalog.set_config('app.pairing_reset','on',true);
  delete from private.pairing_rules
    where event_id=1 and (male_id=p_id or female_id=p_id);
  delete from private.participants where event_id=1 and id=p_id;
  get diagnostics removed=row_count;
  if removed<>1 then
    raise exception using errcode='PT409',message='INVALID_STATE';
  end if;

  perform private.bump_state();
  return public.pairing_admin_state(p_actor_id);
end $$;

revoke all on function public.pairing_delete_participant(uuid,uuid,bigint)
  from public,anon,authenticated;
grant execute on function public.pairing_delete_participant(uuid,uuid,bigint)
  to service_role;
