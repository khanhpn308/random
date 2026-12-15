-- Automatically complete an event after its last possible pair is confirmed.
-- If the gender pools are uneven, unmatched participants in the larger pool remain available.
create or replace function public.confirm_pair(p_actor_id uuid,p_pair_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.pairs; t timestamptz; changed int;
begin
  e:=private.lock_host(p_actor_id);
  if p_pair_id is null then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  select * into r from private.pairs where event_id=1 and id=p_pair_id;
  if not found then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  if r.status='confirmed' then return private.state_response(); end if;
  if e.status<>'active' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  t:=clock_timestamp();
  if r.male_reveal_at is null or r.female_reveal_at is null
    or t<greatest(r.male_reveal_at,r.female_reveal_at)+interval '1 second' then
    raise exception using errcode='PT409',message='ROUND_NOT_READY'; end if;
  update private.pairs set status='confirmed',confirmed_at=t where id=r.id;
  update private.participants set status='matched' where event_id=1 and status='reserved' and id in(r.male_id,r.female_id);
  get diagnostics changed=row_count;
  if changed<>2 then raise exception using errcode='PT409',message='INVALID_STATE'; end if;

  if not exists(select 1 from private.participants
      where event_id=1 and gender='male' and status='available')
    or not exists(select 1 from private.participants
      where event_id=1 and gender='female' and status='available') then
    perform pg_catalog.set_config('app.pairing_complete','on',true);
    update private.events set status='completed',ended_at=t where id=1;
  end if;
  return private.bump_state();
end $$;
