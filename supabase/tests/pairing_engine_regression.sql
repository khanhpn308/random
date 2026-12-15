-- SQL regression: safe on an uninitialized event only; fixtures always roll back.
-- Run as postgres in SQL Editor / test database. Does not create real users.
do $test$
declare h uuid:=gen_random_uuid(); m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid();
  f uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); r private.pairs; x jsonb; v bigint;
  role_name text; probe text; got text; n int:=0; original jsonb;
begin
  if exists(select 1 from private.events) or exists(select 1 from private.participants)
    or exists(select 1 from private.pairs) or exists(select 1 from private.pairing_rules) then
    raise exception 'Refusing to test against initialized event';
  end if;
  select payload into original from public.live_state where id=1;
  foreach role_name in array array['anon','authenticated'] loop
    execute format('set local role %I',role_name);
    foreach probe in array array[
      'select public.pairing_admin_state(null::uuid)',
      'select public.pairing_import(null::uuid,''[]''::jsonb)',
      'select public.pairing_update_participant(null::uuid,null::uuid)',
      'select public.pairing_upsert_rule(null::uuid,null::uuid,null::uuid,null::uuid,true)',
      'select public.pairing_start(null::uuid,0::bigint)',
      'select public.draw_pair(null::uuid,null::uuid,0::bigint)',
      'select public.reveal_pair(null::uuid,null::uuid,''both'')',
      'select public.confirm_pair(null::uuid,null::uuid)',
      'select public.pairing_complete(null::uuid,0::bigint)'
    ] loop
      got:=null;
      begin execute probe; exception when others then get stacked diagnostics got=returned_sqlstate; end;
      if got is distinct from '42501' then raise exception 'Unexpected RPC access: % / % / %',role_name,probe,got; end if;
      n:=n+1;
    end loop;
    execute 'reset role';
  end loop;
  if n<>18 then raise exception 'Incorrect role probe count'; end if;
  -- All women reserved for specific rules: unassigned man must not block draw.
  begin
    insert into auth.users(id) values(h);
    insert into private.events(admin_user_id) values(h);
    execute 'set local role service_role';
    x:=public.pairing_import(h,jsonb_build_array(
      jsonb_build_object('id',m1,'display_name','Demo assigned','gender','male'),
      jsonb_build_object('id',m2,'display_name','Demo free','gender','male'),
      jsonb_build_object('id',f,'display_name','Demo female','gender','female')));
    x:=public.pairing_upsert_rule(h,gen_random_uuid(),m1,f,true);
    x:=public.pairing_start(h,(x->>'version')::bigint);v:=(x->>'version')::bigint;
    -- Deliberately advance only the projection in a nested transaction, making
    -- the next publish fail its version guard. Draw must roll back all writes.
    begin
      update public.live_state set version=v+10,payload=jsonb_set(payload,'{version}',to_jsonb(v+10)) where id=1;
      got:=null;
      begin perform public.draw_pair(h,gen_random_uuid(),v);
      exception when others then get stacked diagnostics got=returned_sqlstate; end;
      if got is distinct from '23514' then raise exception 'Expected projection guard failure, got %',got; end if;
      if exists(select 1 from private.pairs) or exists(select 1 from private.participants where status='reserved')
        or (select version from private.events)<>v then raise exception 'Projection failure did not roll back draw'; end if;
      raise exception using errcode='ZX002',message='rollback deliberate projection conflict';
    exception when sqlstate 'ZX002' then null;
    end;
    x:=public.draw_pair(h,req,v);
    select * into r from private.pairs where request_id=req;
    if r.male_id is distinct from m1 or r.female_id is distinct from f then raise exception 'Reserved-only draw failed'; end if;
    if x#>'{snapshot,round,male,player}'<>'null'::jsonb or x#>'{snapshot,round,female,player}'<>'null'::jsonb then
      raise exception 'Hidden identities leaked';
    end if;
    perform pg_sleep(greatest(0,extract(epoch from r.face_down_at-clock_timestamp()))+0.05);
    x:=public.reveal_pair(h,r.id,'male');
    if x#>'{snapshot,round,male,player}'='null'::jsonb or x#>'{snapshot,round,female,player}'<>'null'::jsonb then
      raise exception 'Male-first reveal failed';
    end if;
    execute 'reset role';
    raise exception using errcode='ZX001',message='rollback fixture';
  exception when sqlstate 'ZX001' then null;
  end;
  -- Pure random pool (no rules); one man and one woman gives a deterministic
  -- outcome while exercising the unassigned branch and minimum shuffle timing.
  begin
    insert into auth.users(id) values(h);
    insert into private.events(admin_user_id) values(h);
    execute 'set local role service_role';
    x:=public.pairing_import(h,jsonb_build_array(
      jsonb_build_object('id',m2,'display_name','Demo free','gender','male'),
      jsonb_build_object('id',f,'display_name','Demo female','gender','female')));
    x:=public.pairing_start(h,(x->>'version')::bigint);
    x:=public.draw_pair(h,req,(x->>'version')::bigint);
    select * into r from private.pairs where request_id=req;
    if r.male_id is distinct from m2 or r.female_id is distinct from f
      or r.face_down_at-r.shuffle_at<>interval '1270 milliseconds' then raise exception 'Pure random or minimum timing failed'; end if;
    execute 'reset role';
    raise exception using errcode='ZX003',message='rollback pure random fixture';
  exception when sqlstate 'ZX003' then null;
  end;
  -- Confirming the last possible pair automatically completes the event.
  -- Unequal pools retain the unmatched participant from the larger pool.
  begin
    insert into auth.users(id) values(h);
    insert into private.events(admin_user_id) values(h);
    execute 'set local role service_role';
    x:=public.pairing_import(h,jsonb_build_array(
      jsonb_build_object('id',m1,'display_name','Demo final male','gender','male'),
      jsonb_build_object('id',m2,'display_name','Demo unmatched male','gender','male'),
      jsonb_build_object('id',f,'display_name','Demo final female','gender','female')));
    x:=public.pairing_start(h,(x->>'version')::bigint);
    x:=public.draw_pair(h,req,(x->>'version')::bigint);
    select * into r from private.pairs where request_id=req;
    perform pg_sleep(greatest(0,extract(epoch from r.face_down_at-clock_timestamp()))+0.05);
    x:=public.reveal_pair(h,r.id,'both');
    select * into r from private.pairs where request_id=req;
    perform pg_sleep(greatest(0,extract(epoch from greatest(r.male_reveal_at,r.female_reveal_at)
      +interval '1 second'-clock_timestamp()))+0.05);
    x:=public.confirm_pair(h,r.id);
    if x#>>'{snapshot,eventStatus}'<>'completed' then
      raise exception 'Final confirmed pair did not complete event automatically';
    end if;
    if jsonb_array_length(x#>'{snapshot,history}')<>1
      or jsonb_array_length(x#>'{snapshot,roster,male}')<>1
      or jsonb_array_length(x#>'{snapshot,roster,female}')<>0 then
      raise exception 'Auto-completion lost history or unmatched roster';
    end if;
    select count(*) into n from private.participants where event_id=1 and status='available';
    if n<>1 then raise exception 'Unmatched participant was not retained: %',n; end if;
    select count(*) into n from private.participants where event_id=1 and status='matched';
    if n<>2 then raise exception 'Confirmed participants were not marked matched: %',n; end if;
    execute 'reset role';
    raise exception using errcode='ZX005',message='rollback auto-completion fixture';
  exception when sqlstate 'ZX005' then null;
  end;
  -- Host may complete at any time: cancel a partially revealed pending draw,
  -- release its reserved participants, and preserve unmatched people/history.
  begin
    insert into auth.users(id) values(h);
    insert into private.events(admin_user_id) values(h);
    execute 'set local role service_role';
    x:=public.pairing_import(h,jsonb_build_array(
      jsonb_build_object('id',m1,'display_name','Demo pending male','gender','male'),
      jsonb_build_object('id',m2,'display_name','Demo unmatched male','gender','male'),
      jsonb_build_object('id',f,'display_name','Demo pending female','gender','female')));
    x:=public.pairing_start(h,(x->>'version')::bigint);
    x:=public.draw_pair(h,req,(x->>'version')::bigint);
    select * into r from private.pairs where request_id=req;
    perform pg_sleep(greatest(0,extract(epoch from r.face_down_at-clock_timestamp()))+0.05);
    x:=public.reveal_pair(h,r.id,'male');
    v:=(x->>'version')::bigint;
    -- Deliberately omit p_acknowledge_remaining (defaults to false).
    x:=public.pairing_complete(h,v);
    if x#>>'{snapshot,eventStatus}'<>'completed' then
      raise exception 'Host could not complete event with unmatched participants';
    end if;
    select * into r from private.pairs where request_id=req;
    if r.status<>'cancelled' or r.male_reveal_at is null or r.female_reveal_at is not null then
      raise exception 'Pending partial reveal was not safely cancelled';
    end if;
    select count(*) into n from private.participants where status='available';
    if n<>3 then raise exception 'Unmatched participants were not all released: %',n; end if;
    select count(*) into n from private.participants where status='reserved';
    if n<>0 then raise exception 'Reserved participants remain after cancellation: %',n; end if;
    if x#>'{snapshot,round}' is distinct from 'null'::jsonb
      or jsonb_array_length(x#>'{snapshot,history}')<>0
      or jsonb_array_length(x#>'{snapshot,roster,male}')<>2
      or jsonb_array_length(x#>'{snapshot,roster,female}')<>1 then
      raise exception 'Cancelled round leaked into public projection or roster was lost';
    end if;
    execute 'reset role';
    raise exception using errcode='ZX004',message='rollback Host completion fixture';
  exception when sqlstate 'ZX004' then null;
  end;
  if exists(select 1 from auth.users where id=h) or exists(select 1 from private.events)
    or exists(select 1 from private.participants) or exists(select 1 from private.pairs)
    or exists(select 1 from private.pairing_rules) or (select payload from public.live_state where id=1) is distinct from original then
    raise exception 'Fixture rollback failed';
  end if;
end $test$;
select 'PASS' as result,18 as denied_rpc_probes,
 'reserved-only, projection rollback, male-first, pure random, minimum timing, automatic completion with unmatched roster, Host anytime completion/cancel/release, cleanup' as checks;
