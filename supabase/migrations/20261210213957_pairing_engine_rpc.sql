-- Pairing Engine, server-only RPCs and atomic sanitized projection.
-- BACKEND_SPEC.md §§3–7. Actor UUID MUST come from a verified JWT in the Edge
-- Function, never from client input. No real user, rule or credential here.
-- Every mutation obtains the singleton event row lock before checking state.
-- PT400/PT403/PT409 are PostgREST HTTP errors; message is a stable public code.

create function private.lock_host(p_actor_id uuid) returns private.events
language plpgsql security invoker set search_path='' as $$
declare e private.events;
begin
  select * into e from private.events where id=1 for update;
  if not found or p_actor_id is null or e.admin_user_id is distinct from p_actor_id then
    raise exception using errcode='PT403',message='FORBIDDEN';
  end if;
  return e;
end $$;

create function private.check_version(p_actual bigint,p_expected bigint) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if p_expected is null or p_expected<>p_actual then
    raise exception using errcode='PT409',message='STALE_VERSION';
  end if;
end $$;

-- Deliberately construct public objects field by field, never serialize a raw row.
create function private.round_projection(p_pair private.pairs) returns jsonb
language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select jsonb_build_object(
    'id',p_pair.id,'number',p_pair.round_number,'status',p_pair.status,
    'shuffleSeed',p_pair.shuffle_seed,'shuffleAt',p_pair.shuffle_at,
    'faceDownAt',p_pair.face_down_at,'confirmedAt',p_pair.confirmed_at,
    'deckCounts',jsonb_build_object(
      'male',(select count(*) from private.participants where event_id=1 and gender='male' and status<>'withdrawn')-p_pair.round_number+1,
      'female',(select count(*) from private.participants where event_id=1 and gender='female' and status<>'withdrawn')-p_pair.round_number+1),
    'male',jsonb_build_object('revealAt',p_pair.male_reveal_at,'player',
      case when p_pair.male_reveal_at is not null then
        (select jsonb_build_object('id',id,'name',display_name) from private.participants where id=p_pair.male_id)
      else null end),
    'female',jsonb_build_object('revealAt',p_pair.female_reveal_at,'player',
      case when p_pair.female_reveal_at is not null then
        (select jsonb_build_object('id',id,'name',display_name) from private.participants where id=p_pair.female_id)
      else null end))
$$;

create function private.publish_state() returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare e private.events; snap jsonb; r private.pairs; male_roster jsonb; female_roster jsonb;
  total_m bigint; total_f bigint; history jsonb; round_json jsonb;
begin
  select * into strict e from private.events where id=1 for update;
  if e.status='draft' then
    snap:=jsonb_build_object('version',e.version,'eventStatus','draft',
      'roster','{"male":[],"female":[]}'::jsonb,'totals','{"male":0,"female":0}'::jsonb,
      'history','[]'::jsonb,'round',null);
  else
    -- Reserved and available both remain in the roster, in the same stable order.
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name) order by created_at,id)
      filter(where status in ('available','reserved')),'[]'::jsonb),count(*)
      into male_roster,total_m from private.participants where event_id=1 and gender='male' and status<>'withdrawn';
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name) order by created_at,id)
      filter(where status in ('available','reserved')),'[]'::jsonb),count(*)
      into female_roster,total_f from private.participants where event_id=1 and gender='female' and status<>'withdrawn';
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'number',p.round_number,
      'male',jsonb_build_object('id',m.id,'name',m.display_name),
      'female',jsonb_build_object('id',f.id,'name',f.display_name),
      'confirmedAt',p.confirmed_at) order by p.round_number),'[]'::jsonb)
      into history from private.pairs p join private.participants m on m.id=p.male_id
      join private.participants f on f.id=p.female_id where p.event_id=1 and p.status='confirmed';
    select * into r from private.pairs where event_id=1 order by round_number desc limit 1;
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

create function private.state_response() returns jsonb
language sql volatile security invoker set search_path='' set timezone='UTC' as $$
  select jsonb_build_object('snapshot',payload,'version',version,'serverNow',clock_timestamp())
  from public.live_state where id=1
$$;

create function private.bump_state() returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  update private.events set version=version+1 where id=1;
  perform private.publish_state();
  return private.state_response();
end $$;

create function public.pairing_admin_state(p_actor_id uuid) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare e private.events; result jsonb; roster jsonb; rules jsonb;
begin
  e:=private.lock_host(p_actor_id);
  result:=private.state_response();
  -- Draft management only. Never return raw pending identity/status or rules after start.
  if e.status='draft' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'gender',gender,
      'status',status) order by created_at,id),'[]'::jsonb)
      into roster from private.participants where event_id=1;
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'male_id',male_id,'female_id',female_id,
      'enabled',enabled) order by created_at,id),'[]'::jsonb)
      into rules from private.pairing_rules where event_id=1;
    result:=result||jsonb_build_object('participants',roster,'rules',rules);
  end if;
  return result;
end $$;

create function public.pairing_import(p_actor_id uuid,p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; item jsonb; row_id uuid; nm text; g text; existing private.participants;
  seen uuid[]:='{}'; added int:=0; identical int:=0;
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  if jsonb_array_length(p_rows) not between 1 and 500 then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'id') is distinct from 'string'
      or jsonb_typeof(item->'display_name') is distinct from 'string' or jsonb_typeof(item->'gender') is distinct from 'string' then
      raise exception using errcode='PT400',message='INVALID_INPUT';
    end if;
    begin row_id:=(item->>'id')::uuid; exception when invalid_text_representation then
      raise exception using errcode='PT400',message='INVALID_INPUT'; end;
    nm:=btrim(item->>'display_name'); g:=item->>'gender';
    if row_id is null or row_id=any(seen) or char_length(nm) not between 1 and 80
      or nm !~ '[^[:space:]]' or g not in ('male','female') then
      raise exception using errcode='PT400',message='INVALID_INPUT';
    end if;
    seen:=array_append(seen,row_id);
    select * into existing from private.participants where id=row_id;
    if found then
      if existing.display_name is distinct from nm or existing.gender is distinct from g
        or existing.status<>'available' then raise exception using errcode='PT409',message='IMPORT_ID_CONFLICT'; end if;
      identical:=identical+1;
    else
      insert into private.participants(id,display_name,gender) values(row_id,nm,g);
      added:=added+1;
    end if;
  end loop;
  if added>0 then perform private.bump_state(); end if;
  return public.pairing_admin_state(p_actor_id)||jsonb_build_object('inserted',added,'identical',identical);
end $$;

-- PATCH semantics: null parameters leave the corresponding field unchanged.
create function public.pairing_update_participant(p_actor_id uuid,p_id uuid,
  p_display_name text default null,p_gender text default null,p_status text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.participants; nm text; g text; s text;
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  select * into r from private.participants where id=p_id and event_id=1;
  if not found then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  nm:=coalesce(btrim(p_display_name),r.display_name);g:=coalesce(p_gender,r.gender);s:=coalesce(p_status,r.status);
  if char_length(nm) not between 1 and 80 or nm !~ '[^[:space:]]' or g not in ('male','female')
    or s not in ('available','withdrawn') then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  if (nm,g,s) is distinct from (r.display_name,r.gender,r.status) then
    begin
      update private.participants set display_name=nm,gender=g,status=s where id=p_id;
    exception when check_violation or foreign_key_violation then
      raise exception using errcode='PT409',message='RULE_CONFLICT';
    end;
    perform private.bump_state();
  end if;
  return public.pairing_admin_state(p_actor_id);
end $$;

-- Stable rule ID for retry. Existing rule may be replaced/disabled only in draft.
create function public.pairing_upsert_rule(p_actor_id uuid,p_id uuid,p_male_id uuid,p_female_id uuid,p_enabled boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.pairing_rules; n int;
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  if p_id is null or p_male_id is null or p_female_id is null or p_enabled is null then
    raise exception using errcode='PT400',message='INVALID_INPUT';
  end if;
  begin
    insert into private.pairing_rules(id,male_id,female_id,enabled) values(p_id,p_male_id,p_female_id,p_enabled)
      on conflict(id) do update set male_id=excluded.male_id,female_id=excluded.female_id,enabled=excluded.enabled
      where (private.pairing_rules.male_id,private.pairing_rules.female_id,private.pairing_rules.enabled)
        is distinct from (excluded.male_id,excluded.female_id,excluded.enabled);
    get diagnostics n=row_count;
  exception when check_violation or foreign_key_violation or unique_violation then
    raise exception using errcode='PT409',message='RULE_CONFLICT';
  end;
  if n>0 then perform private.bump_state(); end if;
  return public.pairing_admin_state(p_actor_id);
end $$;

create function public.pairing_start(p_actor_id uuid,p_expected_version bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events;
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  perform private.check_version(e.version,p_expected_version);
  if not exists(select 1 from private.participants where event_id=1 and gender='male' and status='available')
    or not exists(select 1 from private.participants where event_id=1 and gender='female' and status='available') then
    raise exception using errcode='PT409',message='POOL_EXHAUSTED';
  end if;
  if exists(select 1 from private.pairing_rules r join private.participants m on m.id=r.male_id
    join private.participants f on f.id=r.female_id where r.event_id=1 and r.enabled
    and (m.status<>'available' or f.status<>'available')) then
    raise exception using errcode='PT409',message='RULE_CONFLICT';
  end if;
  update private.events set status='active',started_at=clock_timestamp(),version=version+1 where id=1;
  perform private.publish_state();
  return private.state_response();
end $$;

create function public.draw_pair(p_actor_id uuid,p_request_id uuid,p_expected_version bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.pairs; chosen_m uuid; chosen_f uuid; free_f uuid[];
  total_m int; total_f int; n int; pass_ms int; duration_ms int; next_round int; t timestamptz; changed int;
begin
  e:=private.lock_host(p_actor_id);
  if p_request_id is null then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  -- Replay BEFORE version, lifecycle and pending checks, including old confirmed rounds.
  select * into r from private.pairs where event_id=1 and request_id=p_request_id;
  if found then return private.state_response()||jsonb_build_object('roundId',r.id,'roundNumber',r.round_number,
    'requestedRound',private.round_projection(r)); end if;
  if e.status<>'active' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  if exists(select 1 from private.pairs where event_id=1 and status='pending') then
    raise exception using errcode='PT409',message='PENDING_ROUND';
  end if;
  perform private.check_version(e.version,p_expected_version);
  -- An enabled rule must either be intact and available, or already satisfied.
  -- Never silently randomize a broken rule.
  if exists(select 1 from private.pairing_rules rule
      join private.participants m on m.id=rule.male_id join private.participants f on f.id=rule.female_id
      where rule.event_id=1 and rule.enabled and not (
        (m.status='available' and f.status='available') or
        (m.status='matched' and f.status='matched' and exists(
          select 1 from private.pairs p where p.event_id=1 and p.status='confirmed'
            and p.male_id=m.id and p.female_id=f.id)))) then
    raise exception using errcode='PT409',message='RULE_CONFLICT';
  end if;
  select count(*) into total_m from private.participants where event_id=1 and gender='male' and status='available';
  select count(*) into total_f from private.participants where event_id=1 and gender='female' and status='available';
  if total_m=0 or total_f=0 then raise exception using errcode='PT409',message='POOL_EXHAUSTED'; end if;
  select coalesce(array_agg(f.id),'{}'::uuid[]) into free_f
    from private.participants f where f.event_id=1 and f.gender='female' and f.status='available'
    and not exists(select 1 from private.pairing_rules rule join private.participants m on m.id=rule.male_id
      where rule.event_id=1 and rule.enabled and rule.female_id=f.id and m.status='available');
  -- Uniform choice among eligible men, then uniform among unreserved women if no rule.
  select m.id,rule.female_id into chosen_m,chosen_f from private.participants m
    left join private.pairing_rules rule on rule.event_id=1 and rule.male_id=m.id and rule.enabled
    where m.event_id=1 and m.gender='male' and m.status='available'
    and (rule.id is not null or cardinality(free_f)>0) order by random() limit 1;
  if not found then raise exception using errcode='PT409',message='POOL_EXHAUSTED'; end if;
  if chosen_f is null then chosen_f:=free_f[1+floor(random()*cardinality(free_f))::int]; end if;
  if chosen_f is null then raise exception using errcode='PT409',message='RULE_CONFLICT'; end if;
  select coalesce(max(round_number),0)+1 into next_round from private.pairs where event_id=1;
  n:=least(6,greatest(total_m,total_f));
  pass_ms:=case when n>=2 then 1010+92*(n-1) else 0 end;
  duration_ms:=2*pass_ms+180+240+850;
  t:=clock_timestamp();
  insert into private.pairs(male_id,female_id,round_number,request_id,created_at,shuffle_at,face_down_at,shuffle_seed)
    values(chosen_m,chosen_f,next_round,p_request_id,t,t+interval '500 milliseconds',
      t+(500+duration_ms)*interval '1 millisecond',floor(random()*2147483648)::integer)
    returning * into r;
  update private.participants set status='reserved' where event_id=1 and status='available' and id in(chosen_m,chosen_f);
  get diagnostics changed=row_count;
  if changed<>2 then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  return private.bump_state()||jsonb_build_object('roundId',r.id,'roundNumber',r.round_number,
    'requestedRound',private.round_projection(r));
end $$;

create function public.reveal_pair(p_actor_id uuid,p_pair_id uuid,p_target text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.pairs; t timestamptz; do_m boolean; do_f boolean;
begin
  e:=private.lock_host(p_actor_id);
  if p_pair_id is null or p_target is null or p_target not in ('male','female','both') then
    raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  select * into r from private.pairs where event_id=1 and id=p_pair_id;
  if not found or r.status<>'pending' or e.status<>'active' then
    raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  do_m:=p_target in ('male','both') and r.male_reveal_at is null;
  do_f:=p_target in ('female','both') and r.female_reveal_at is null;
  if not do_m and not do_f then return private.state_response(); end if;
  t:=clock_timestamp();
  if t<r.face_down_at then raise exception using errcode='PT409',message='ROUND_NOT_READY'; end if;
  t:=t+interval '300 milliseconds';
  update private.pairs set male_reveal_at=case when do_m then t else male_reveal_at end,
    female_reveal_at=case when do_f then t else female_reveal_at end where id=r.id;
  return private.bump_state();
end $$;

create function public.confirm_pair(p_actor_id uuid,p_pair_id uuid) returns jsonb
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
  return private.bump_state();
end $$;

create function public.pairing_complete(p_actor_id uuid,p_expected_version bigint,p_acknowledge_remaining boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events;
begin
  e:=private.lock_host(p_actor_id);
  if e.status='completed' then return private.state_response(); end if;
  if e.status<>'active' then raise exception using errcode='PT409',message='INVALID_STATE'; end if;
  if exists(select 1 from private.pairs where event_id=1 and status='pending') then
    raise exception using errcode='PT409',message='PENDING_ROUND'; end if;
  perform private.check_version(e.version,p_expected_version);
  if p_acknowledge_remaining is distinct from true and exists(
    select 1 from private.participants where event_id=1 and status='available') then
    raise exception using errcode='PT409',message='ACKNOWLEDGE_REMAINING'; end if;
  update private.events set status='completed',ended_at=clock_timestamp(),version=version+1 where id=1;
  perform private.publish_state();
  return private.state_response();
end $$;

-- Private helpers are inaccessible from client roles, including functions granted by default.
revoke all on function private.lock_host(uuid),private.check_version(bigint,bigint),
  private.round_projection(private.pairs),private.publish_state(),private.state_response(),private.bump_state()
  from public,anon,authenticated;
grant execute on function private.lock_host(uuid),private.check_version(bigint,bigint),
  private.round_projection(private.pairs),private.publish_state(),private.state_response(),private.bump_state()
  to service_role;
-- Explicit per-function grants: public schema is exposed by PostgREST.
revoke all on function public.pairing_admin_state(uuid),public.pairing_import(uuid,jsonb),
  public.pairing_update_participant(uuid,uuid,text,text,text),public.pairing_upsert_rule(uuid,uuid,uuid,uuid,boolean),
  public.pairing_start(uuid,bigint),public.draw_pair(uuid,uuid,bigint),public.reveal_pair(uuid,uuid,text),
  public.confirm_pair(uuid,uuid),public.pairing_complete(uuid,bigint,boolean)
  from public,anon,authenticated;
grant execute on function public.pairing_admin_state(uuid),public.pairing_import(uuid,jsonb),
  public.pairing_update_participant(uuid,uuid,text,text,text),public.pairing_upsert_rule(uuid,uuid,uuid,uuid,boolean),
  public.pairing_start(uuid,bigint),public.draw_pair(uuid,uuid,bigint),public.reveal_pair(uuid,uuid,text),
  public.confirm_pair(uuid,uuid),public.pairing_complete(uuid,bigint,boolean)
  to service_role;
