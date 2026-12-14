-- Participant photo avatars, non-destructive crop metadata and Host-only Storage writes.
-- Public photos are shown only after the corresponding card reveal is authorized.
alter table private.participants
  add column avatar_path text,
  add column avatar_scale numeric(4,2) not null default 1,
  add column avatar_offset_x numeric(5,2) not null default 0,
  add column avatar_offset_y numeric(5,2) not null default 0,
  add constraint participants_avatar_path_check
    check (avatar_path is null or avatar_path='participants/'||id::text||'/avatar.webp'),
  add constraint participants_avatar_scale_check
    check (avatar_scale between 1 and 3),
  add constraint participants_avatar_offset_x_check
    check (avatar_offset_x between -50 and 50),
  add constraint participants_avatar_offset_y_check
    check (avatar_offset_y between -50 and 50),
  add constraint participants_avatar_crop_requires_image
    check (avatar_path is not null or (avatar_scale=1 and avatar_offset_x=0 and avatar_offset_y=0));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('participant-avatars','participant-avatars',true,2097152,array['image/webp'])
on conflict(id) do update set
  name=excluded.name,
  public=excluded.public,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Storage RLS evaluates the Host identity without exposing private tables through PostgREST.
grant usage on schema private to authenticated;
grant select on private.events,private.participants to authenticated;

drop policy if exists events_host_avatar_select on private.events;
create policy events_host_avatar_select on private.events
  for select to authenticated using (admin_user_id=auth.uid());

drop policy if exists participants_host_avatar_select on private.participants;
create policy participants_host_avatar_select on private.participants
  for select to authenticated using (
    exists(select 1 from private.events e
      where e.id=participants.event_id and e.admin_user_id=auth.uid())
  );

drop policy if exists participant_avatar_host_select on storage.objects;
create policy participant_avatar_host_select on storage.objects
  for select to authenticated using (
    bucket_id='participant-avatars'
    and (storage.foldername(name))[1]='participants'
    and storage.filename(name)='avatar.webp'
    and exists(select 1 from private.events e
      where e.id=1 and e.admin_user_id=auth.uid() and e.status='draft')
  );

drop policy if exists participant_avatar_host_insert on storage.objects;
create policy participant_avatar_host_insert on storage.objects
  for insert to authenticated with check (
    bucket_id='participant-avatars'
    and (storage.foldername(name))[1]='participants'
    and storage.filename(name)='avatar.webp'
    and exists(select 1 from private.participants p
      join private.events e on e.id=p.event_id
      where p.id::text=(storage.foldername(storage.objects.name))[2]
        and p.event_id=1 and e.admin_user_id=auth.uid() and e.status='draft')
  );

drop policy if exists participant_avatar_host_update on storage.objects;
create policy participant_avatar_host_update on storage.objects
  for update to authenticated
  using (
    bucket_id='participant-avatars'
    and (storage.foldername(name))[1]='participants'
    and storage.filename(name)='avatar.webp'
    and exists(select 1 from private.participants p
      join private.events e on e.id=p.event_id
      where p.id::text=(storage.foldername(storage.objects.name))[2]
        and p.event_id=1 and e.admin_user_id=auth.uid() and e.status='draft')
  )
  with check (
    bucket_id='participant-avatars'
    and (storage.foldername(name))[1]='participants'
    and storage.filename(name)='avatar.webp'
    and exists(select 1 from private.participants p
      join private.events e on e.id=p.event_id
      where p.id::text=(storage.foldername(storage.objects.name))[2]
        and p.event_id=1 and e.admin_user_id=auth.uid() and e.status='draft')
  );

-- Allow the Host to remove an old object after its participant row has been deleted/reset.
drop policy if exists participant_avatar_host_delete on storage.objects;
create policy participant_avatar_host_delete on storage.objects
  for delete to authenticated using (
    bucket_id='participant-avatars'
    and (storage.foldername(name))[1]='participants'
    and storage.filename(name)='avatar.webp'
    and exists(select 1 from private.events e
      where e.id=1 and e.admin_user_id=auth.uid() and e.status in ('draft','completed'))
  );

-- A second guard prevents privileged server code from changing avatar data after Start.
create function private.guard_participant_avatar() returns trigger
language plpgsql security invoker set search_path='' as $$
declare event_status text;
begin
  if (new.avatar_path,new.avatar_scale,new.avatar_offset_x,new.avatar_offset_y)
     is distinct from
     (old.avatar_path,old.avatar_scale,old.avatar_offset_x,old.avatar_offset_y) then
    select status into event_status from private.events where id=new.event_id;
    if event_status is distinct from 'draft' then
      raise exception 'Participant avatar is frozen after start' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger guard_participant_avatar before update on private.participants
  for each row execute function private.guard_participant_avatar();

create or replace function private.round_projection(p_pair private.pairs) returns jsonb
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
        (select jsonb_build_object('id',id,'name',display_name,
          'avatarPath',avatar_path,'avatarScale',avatar_scale,
          'avatarOffsetX',avatar_offset_x,'avatarOffsetY',avatar_offset_y)
         from private.participants where id=p_pair.male_id)
      else null end),
    'female',jsonb_build_object('revealAt',p_pair.female_reveal_at,'player',
      case when p_pair.female_reveal_at is not null then
        (select jsonb_build_object('id',id,'name',display_name,
          'avatarPath',avatar_path,'avatarScale',avatar_scale,
          'avatarOffsetX',avatar_offset_x,'avatarOffsetY',avatar_offset_y)
         from private.participants where id=p_pair.female_id)
      else null end))
$$;

create or replace function public.pairing_admin_state(p_actor_id uuid) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare e private.events; result jsonb; roster jsonb; rules jsonb;
begin
  e:=private.lock_host(p_actor_id);
  result:=private.state_response();
  if e.status='draft' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'gender',gender,
      'status',status,'avatar_path',avatar_path,'avatar_scale',avatar_scale,
      'avatar_offset_x',avatar_offset_x,'avatar_offset_y',avatar_offset_y)
      order by created_at,id),'[]'::jsonb)
      into roster from private.participants where event_id=1;
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'male_id',male_id,'female_id',female_id,
      'enabled',enabled) order by created_at,id),'[]'::jsonb)
      into rules from private.pairing_rules where event_id=1;
    result:=result||jsonb_build_object('participants',roster,'rules',rules);
  end if;
  return result;
end $$;

create function public.pairing_update_participant_avatar(
  p_actor_id uuid,p_id uuid,p_avatar_path text,
  p_avatar_scale numeric,p_avatar_offset_x numeric,p_avatar_offset_y numeric
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e private.events; r private.participants; s numeric(4,2); x numeric(5,2); y numeric(5,2);
begin
  e:=private.lock_host(p_actor_id);
  if e.status<>'draft' then
    raise exception using errcode='PT409',message='INVALID_STATE';
  end if;
  if p_id is null or p_avatar_scale is null or p_avatar_offset_x is null or p_avatar_offset_y is null
    or (p_avatar_path is not null and p_avatar_path<>'participants/'||p_id::text||'/avatar.webp') then
    raise exception using errcode='PT400',message='INVALID_INPUT';
  end if;
  select * into r from private.participants where event_id=1 and id=p_id;
  if not found then raise exception using errcode='PT400',message='INVALID_INPUT'; end if;
  if p_avatar_path is null then s:=1;x:=0;y:=0;
  else
    if p_avatar_scale not between 1 and 3 or p_avatar_offset_x not between -50 and 50
      or p_avatar_offset_y not between -50 and 50 then
      raise exception using errcode='PT400',message='INVALID_INPUT';
    end if;
    s:=p_avatar_scale;x:=p_avatar_offset_x;y:=p_avatar_offset_y;
  end if;
  if (r.avatar_path,r.avatar_scale,r.avatar_offset_x,r.avatar_offset_y)
     is distinct from (p_avatar_path,s,x,y) then
    update private.participants set avatar_path=p_avatar_path,avatar_scale=s,
      avatar_offset_x=x,avatar_offset_y=y where id=p_id;
    perform private.bump_state();
  end if;
  return public.pairing_admin_state(p_actor_id);
end $$;

revoke all on function private.guard_participant_avatar() from public,anon,authenticated;
grant execute on function private.guard_participant_avatar() to service_role;
revoke all on function public.pairing_update_participant_avatar(uuid,uuid,text,numeric,numeric,numeric)
  from public,anon,authenticated;
grant execute on function public.pairing_update_participant_avatar(uuid,uuid,text,numeric,numeric,numeric)
  to service_role;
