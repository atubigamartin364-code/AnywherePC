-- Reliable ExamGuard activation and clear student join diagnostics.
create or replace function public.examguard_activate_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare v_session public.examguard_sessions%rowtype; v_roster_count integer; v_question_count integer; v_now timestamptz:=now();
begin
 if auth.uid() is null then raise exception 'Sign in before activating this assessment.'; end if;
 select * into v_session from public.examguard_sessions where id=p_session_id for update;
 if not found then raise exception 'Assessment not found. Refresh the lecturer workspace.'; end if;
 if v_session.lecturer_id<>auth.uid() and not private.examguard_is_platform_admin() then raise exception 'You are not authorized to activate this assessment.'; end if;
 if not private.examguard_is_platform_admin() and not exists(select 1 from public.lecturer_profiles lp where lp.user_id=auth.uid() and lp.status='approved') then
  raise exception 'Administrator approval is required before activating assessments.';
 end if;
 if v_session.status='ended' then raise exception 'This assessment has already ended. Create a new assessment to run it again.'; end if;
 select count(*) into v_roster_count from public.examguard_roster where session_id=p_session_id;
 if v_roster_count=0 then raise exception 'Cannot activate yet: import at least one student (matrix number and full name) into the class roster first.'; end if;
 select count(*) into v_question_count from public.examguard_questions where session_id=p_session_id;
 if v_question_count=0 then raise exception 'Cannot activate yet: add at least one assessment question first.'; end if;
 update public.examguard_sessions set status='active',starts_at=v_now,
  ends_at=case when ends_at<=v_now+interval '5 seconds' then v_now+interval '1 hour' else ends_at end
 where id=p_session_id returning * into v_session;
 return jsonb_build_object('id',v_session.id,'status',v_session.status,'starts_at',v_session.starts_at,'ends_at',v_session.ends_at,'session_code',v_session.session_code,'roster_count',v_roster_count,'question_count',v_question_count);
end; $$;
revoke all on function public.examguard_activate_session(uuid) from public;
grant execute on function public.examguard_activate_session(uuid) to authenticated;

create or replace function private.examguard_join_session(p_session_code text,p_matrix_number text,p_full_name text,p_photo_path text default null,p_location_consent boolean default false)
returns uuid language plpgsql security definer set search_path to 'public','auth' as $function$
declare s public.examguard_sessions%rowtype; r public.examguard_roster%rowtype; existing public.examguard_student_profiles%rowtype; participant_id uuid; roster_total integer;
begin
 if auth.uid() is null then raise exception 'Sign in before joining an examination.'; end if;
 if p_photo_path is not null and p_photo_path not like ('profiles/'||auth.uid()::text||'/%') then raise exception 'Profile photo path must be in your own private profile folder.'; end if;
 select * into s from public.examguard_sessions where session_code=upper(trim(p_session_code)) limit 1;
 if not found then raise exception 'Assessment code not found. Check the code supplied by your lecturer.'; end if;
 if s.status<>'active' or now()<s.starts_at or now()>coalesce(s.ends_at,'infinity'::timestamptz) then raise exception 'This assessment is not currently open. Ask the lecturer to activate it or check its closing time.'; end if;
 select count(*) into roster_total from public.examguard_roster where session_id=s.id;
 if roster_total=0 then raise exception 'The lecturer has not imported the class roster yet. Ask the lecturer to import student matrix numbers and full names before you join.'; end if;
 select * into r from public.examguard_roster where session_id=s.id and upper(trim(matrix_number))=upper(trim(p_matrix_number)) and upper(trim(full_name))=upper(trim(p_full_name)) limit 1;
 if not found then raise exception 'Your matrix number and full name do not match this assessment roster. Check spelling and spaces with your lecturer.'; end if;
 select * into existing from public.examguard_student_profiles where user_id=auth.uid();
 if found and (upper(trim(existing.matrix_number))<>upper(trim(p_matrix_number)) or upper(trim(existing.full_name))<>upper(trim(p_full_name))) then raise exception 'Your verified student identity cannot be changed through session join.'; end if;
 insert into public.examguard_student_profiles(user_id,matrix_number,full_name,photo_path,institution) values(auth.uid(),trim(p_matrix_number),trim(p_full_name),p_photo_path,s.institution)
 on conflict(user_id) do update set photo_path=coalesce(excluded.photo_path,examguard_student_profiles.photo_path),updated_at=now();
 insert into public.examguard_participants(session_id,student_id,matrix_number,full_name,photo_path,location_consent_at,status)
 values(s.id,auth.uid(),trim(p_matrix_number),trim(p_full_name),p_photo_path,case when p_location_consent and s.location_enabled then now() else null end,'joined')
 on conflict(session_id,student_id) do update set last_seen_at=now(),photo_path=coalesce(excluded.photo_path,examguard_participants.photo_path) returning id into participant_id;
 return participant_id;
end; $function$;

create or replace function private.lecture_join_room(p_room_code text,p_display_name text,p_matrix_number text default null)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_room public.lecture_rooms%rowtype; v_user uuid:=auth.uid(); v_name text; v_matrix text; v_profile public.examguard_student_profiles%rowtype;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where room_code=upper(trim(p_room_code)) limit 1;
 if not found then raise exception 'No live lecture room was found for this code. Live lecture codes are different from Secure Assessment codes. For an examination, open Dashboard → Secure assessments.'; end if;
 if v_room.status not in ('scheduled','live') or now()>v_room.ends_at then raise exception 'This live lecture has ended or is no longer open. Ask the lecturer for a current lecture invitation.'; end if;
 if (coalesce(v_room.join_locked,false) or (v_room.admission_closes_at is not null and now()>=v_room.admission_closes_at)) and not exists(select 1 from public.lecture_participants p where p.room_id=v_room.id and p.user_id=v_user and p.removed_at is null) then raise exception 'Admission is closed. Only students who already joined may reconnect.'; end if;
 if exists(select 1 from public.lecture_participants p where p.room_id=v_room.id and p.user_id=v_user and p.removed_at is not null) then raise exception 'The lecturer has removed this account from the class'; end if;
 v_name:=left(trim(coalesce(p_display_name,'')),100); v_matrix:=upper(left(trim(coalesce(p_matrix_number,'')),40));
 if length(v_name)<3 or position(' ' in v_name)=0 then raise exception 'Enter your complete full name (first and last name)'; end if;
 if length(v_matrix)<4 then raise exception 'Enter your matrix number'; end if;
 select * into v_profile from public.examguard_student_profiles where user_id=v_user;
 if found and (upper(btrim(v_profile.matrix_number))<>v_matrix or lower(btrim(v_profile.full_name))<>lower(v_name)) then raise exception 'Your name or matrix number does not match your registered student profile. Contact your lecturer or institution administrator.'; end if;
 insert into public.lecture_participants(room_id,user_id,display_name,matrix_number,role,attendance_status)
 values(v_room.id,v_user,v_name,v_matrix,'student',case when now()>v_room.starts_at+make_interval(mins=>v_room.attendance_grace_minutes) then 'late' else 'present' end)
 on conflict(room_id,user_id) do update set display_name=excluded.display_name,matrix_number=excluded.matrix_number,left_at=null,last_seen_at=now();
 return v_room.id;
end; $function$;