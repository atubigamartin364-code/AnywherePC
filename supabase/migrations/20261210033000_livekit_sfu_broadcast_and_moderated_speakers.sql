begin;

alter table public.lecture_participants
  add column if not exists can_speak boolean not null default false;

create or replace function public.lecture_livekit_authorize(p_room_id uuid)
returns table(room_id uuid, room_title text, participant_name text, participant_role text, can_publish boolean)
language plpgsql
security definer
set search_path=''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;
  return query
  select r.id, r.title, p.display_name, p.role,
         (p.role='lecturer' or p.can_speak)
  from public.lecture_rooms r
  join public.lecture_participants p
    on p.room_id=r.id and p.user_id=auth.uid() and p.left_at is null
  where r.id=p_room_id
    and r.status='live'
    and now() <= r.ends_at;
  if not found then
    raise exception 'You are not an active participant in a live lecture';
  end if;
end
$function$;

create or replace function public.lecture_set_speaker(p_room_id uuid,p_user_id uuid,p_allowed boolean)
returns boolean
language plpgsql
security definer
set search_path=''
as $function$
begin
  if auth.uid() is null or not exists(
    select 1 from public.lecture_rooms r
    where r.id=p_room_id and r.lecturer_id=auth.uid() and r.status='live'
  ) then
    raise exception 'Only the lecturer can grant speaking permission during a live lecture';
  end if;
  update public.lecture_participants p
  set can_speak=coalesce(p_allowed,false)
  where p.room_id=p_room_id and p.user_id=p_user_id
    and p.role='student' and p.left_at is null;
  if not found then raise exception 'Active student participant not found'; end if;
  return true;
end
$function$;

revoke all on function public.lecture_livekit_authorize(uuid) from public, anon;
revoke all on function public.lecture_set_speaker(uuid,uuid,boolean) from public, anon;
grant execute on function public.lecture_livekit_authorize(uuid) to authenticated;
grant execute on function public.lecture_set_speaker(uuid,uuid,boolean) to authenticated;

commit;