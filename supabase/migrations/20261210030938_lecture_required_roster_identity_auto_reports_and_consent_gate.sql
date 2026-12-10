-- Enforce full student name and matrix identity; require unanimous recording consent; auto-save final lecturer report.
begin;
create or replace function public.lecture_join_room(p_room_code text,p_display_name text,p_matrix_number text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_room public.lecture_rooms%rowtype; v_user uuid:=auth.uid(); v_name text; v_matrix text; v_profile public.examguard_student_profiles%rowtype;
begin
if v_user is null then raise exception 'Sign in required'; end if;
select * into v_room from public.lecture_rooms where room_code=upper(trim(p_room_code)) and status in('scheduled','live') and now()<=ends_at;
if not found then raise exception 'Lecture code is invalid or the lecture has ended'; end if;
v_name:=left(trim(coalesce(p_display_name,'')),100); v_matrix:=upper(left(trim(coalesce(p_matrix_number,'')),40));
if length(v_name)<3 or position(' ' in v_name)=0 then raise exception 'Enter your complete full name (first and last name)'; end if;
if length(v_matrix)<4 then raise exception 'Enter your matrix number'; end if;
select * into v_profile from public.examguard_student_profiles where user_id=v_user;
if found and (upper(btrim(v_profile.matrix_number))<>v_matrix or lower(btrim(v_profile.full_name))<>lower(v_name)) then raise exception 'Your name or matrix number does not match your registered student profile. Contact your lecturer or institution administrator.'; end if;
insert into public.lecture_participants(room_id,user_id,display_name,matrix_number,role,attendance_status) values(v_room.id,v_user,v_name,v_matrix,'student',case when now()>v_room.starts_at+make_interval(mins=>v_room.attendance_grace_minutes) then 'late' else 'present' end)
on conflict(room_id,user_id) do update set display_name=excluded.display_name,matrix_number=excluded.matrix_number,left_at=null,last_seen_at=now(); return v_room.id; end $$;
drop policy if exists lecture_recordings_insert_consented on public.lecture_recordings;
create policy lecture_recordings_insert_consented on public.lecture_recordings for insert to authenticated with check(uploader_id=(select auth.uid()) and private.lecture_is_member(room_id) and exists(select 1 from public.lecture_rooms r where r.id=room_id and r.recording_allowed=true) and not exists(select 1 from public.lecture_participants p where p.room_id=room_id and p.left_at is null and not exists(select 1 from public.lecture_recording_consents c where c.room_id=room_id and c.user_id=p.user_id and c.consented=true)));
drop policy if exists lecture_recording_storage_insert on storage.objects;
create policy lecture_recording_storage_insert on storage.objects for insert to authenticated with check(bucket_id='lecture-recordings' and (storage.foldername(name))[2]=(select auth.uid())::text and exists(select 1 from public.lecture_rooms r where r.id=((storage.foldername(name))[1])::uuid and r.recording_allowed=true) and private.lecture_is_member(((storage.foldername(name))[1])::uuid) and not exists(select 1 from public.lecture_participants p where p.room_id=((storage.foldername(name))[1])::uuid and p.left_at is null and not exists(select 1 from public.lecture_recording_consents c where c.room_id=p.room_id and c.user_id=p.user_id and c.consented=true)));
create or replace function public.lecture_set_live(p_room_id uuid,p_live boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
if auth.uid() is null or not exists(select 1 from public.lecture_rooms r where r.id=p_room_id and r.lecturer_id=auth.uid()) then raise exception 'Only the lecturer can control this room'; end if;
if p_live and exists(select 1 from public.lecture_rooms where id=p_room_id and status='ended') then raise exception 'An ended lecture cannot be restarted'; end if;
update public.lecture_rooms set status=case when p_live then 'live' else 'ended' end,updated_at=now() where id=p_room_id;
if not p_live then update public.lecture_participants p set left_at=coalesce(p.left_at,now()),attendance_score=case when p.role='student' then round(r.attendance_max_points*least(1,p.attendance_minutes/nullif(greatest(1,extract(epoch from(r.ends_at-r.starts_at))/60),0)),2) else p.attendance_score end from public.lecture_rooms r where p.room_id=r.id and p.room_id=p_room_id; perform public.lecture_finalize_report(p_room_id); end if; return true; end $$;
revoke all on function public.lecture_join_room(text,text,text) from public,anon; grant execute on function public.lecture_join_room(text,text,text) to authenticated;
commit;