begin;
alter table public.lecture_participants add column if not exists can_show_video boolean not null default false;
drop function if exists public.lecture_livekit_authorize(uuid);
create function public.lecture_livekit_authorize(p_room_id uuid)
returns table(room_id uuid,room_title text,participant_name text,participant_role text,can_publish boolean,can_publish_mic boolean,can_publish_video boolean)
language plpgsql security definer set search_path='' as $function$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 return query select r.id,r.title,p.display_name,p.role,
   (p.role='lecturer' or p.can_speak or p.can_show_video),
   (p.role='lecturer' or p.can_speak),
   (p.role='lecturer' or p.can_show_video)
 from public.lecture_rooms r join public.lecture_participants p on p.room_id=r.id and p.user_id=auth.uid() and p.left_at is null
 where r.id=p_room_id and r.status='live' and now()<=r.ends_at;
 if not found then raise exception 'You are not an active participant in a live lecture'; end if;
end $function$;
revoke all on function public.lecture_livekit_authorize(uuid) from public,anon;
grant execute on function public.lecture_livekit_authorize(uuid) to authenticated;
create table if not exists public.lecture_course_representatives(
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.lecture_rooms(id) on delete cascade,
 slot text not null check(slot in ('lead','assistant')),
 student_user_id uuid not null references auth.users(id) on delete cascade,
 assigned_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(room_id,slot),unique(room_id,student_user_id)
);
alter table public.lecture_course_representatives enable row level security;
drop policy if exists lecture_course_reps_owner_read on public.lecture_course_representatives;
create policy lecture_course_reps_owner_read on public.lecture_course_representatives for select to authenticated using(exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid())));
drop policy if exists lecture_course_reps_owner_insert on public.lecture_course_representatives;
create policy lecture_course_reps_owner_insert on public.lecture_course_representatives for insert to authenticated with check(assigned_by=(select auth.uid()) and exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid())) and exists(select 1 from public.lecture_participants p where p.room_id=lecture_course_representatives.room_id and p.user_id=lecture_course_representatives.student_user_id and p.role='student' and p.left_at is null));
drop policy if exists lecture_course_reps_owner_update on public.lecture_course_representatives;
create policy lecture_course_reps_owner_update on public.lecture_course_representatives for update to authenticated using(exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))) with check(assigned_by=(select auth.uid()) and exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid())) and exists(select 1 from public.lecture_participants p where p.room_id=lecture_course_representatives.room_id and p.user_id=lecture_course_representatives.student_user_id and p.role='student' and p.left_at is null));
drop policy if exists lecture_course_reps_owner_delete on public.lecture_course_representatives;
create policy lecture_course_reps_owner_delete on public.lecture_course_representatives for delete to authenticated using(exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid())));
grant select,insert,update,delete on public.lecture_course_representatives to authenticated;
commit;