-- ExamGuard security hardening, lecturer rubrics and script-scanner access.
begin;

alter table public.examguard_questions add column if not exists marking_scheme text;
alter table public.lecturer_question_bank add column if not exists marking_scheme text;

create index if not exists examguard_events_session_student_time_idx on public.examguard_events(session_id,student_id,occurred_at desc);
create index if not exists examguard_events_session_time_idx on public.examguard_events(session_id,occurred_at desc);

-- Hide all answer keys and marking schemes from direct student REST queries.
revoke select on table public.examguard_questions from anon, authenticated;
revoke select (accepted_answers, marking_scheme) on public.examguard_questions from anon, authenticated;
grant select (id, session_id, question_number, question_text, created_at, max_marks, auto_mark, question_type, choices)
  on public.examguard_questions to authenticated;

drop function if exists public.examguard_get_marking_key(uuid);
create or replace function private.examguard_get_marking_key(p_session_id uuid)
returns table(question_id uuid, question_number integer, max_marks numeric, auto_mark boolean, accepted_answers jsonb, marking_scheme text)
language plpgsql security definer set search_path = pg_catalog, public, private
as $function$
begin
  if auth.uid() is null or not private.examguard_is_monitor(p_session_id) then
    raise exception 'Only an assigned lecturer or monitor can access this marking key.';
  end if;
  return query select q.id,q.question_number,q.max_marks,q.auto_mark,q.accepted_answers,q.marking_scheme
    from public.examguard_questions q where q.session_id=p_session_id order by q.question_number;
end;
$function$;
revoke all on function private.examguard_get_marking_key(uuid) from public, anon;
grant execute on function private.examguard_get_marking_key(uuid) to authenticated;
create function public.examguard_get_marking_key(p_session_id uuid)
returns table(question_id uuid, question_number integer, max_marks numeric, auto_mark boolean, accepted_answers jsonb, marking_scheme text)
language sql security invoker set search_path = pg_catalog, private
as $function$ select * from private.examguard_get_marking_key(p_session_id); $function$;
revoke all on function public.examguard_get_marking_key(uuid) from public, anon;
grant execute on function public.examguard_get_marking_key(uuid) to authenticated;

-- Students can create only unmarked drafts. Submitted answers cannot be edited
-- by students, and student clients cannot change ownership/session/question IDs.
drop policy if exists examguard_answers_student_insert on public.examguard_answers;
create policy examguard_answers_student_insert on public.examguard_answers
for insert to authenticated with check (
  student_id=(select auth.uid()) and answer_status='draft'
  and marks_awarded is null and marked_by is null and marked_at is null and submitted_at is null and feedback is null
  and exists(select 1 from public.examguard_participants p join public.examguard_sessions s on s.id=p.session_id
    where p.session_id=examguard_answers.session_id and p.student_id=(select auth.uid())
      and s.status='active' and now() between s.starts_at and s.ends_at)
  and exists(select 1 from public.examguard_questions q
    where q.id=examguard_answers.question_id and q.session_id=examguard_answers.session_id)
);
drop policy if exists examguard_answers_update on public.examguard_answers;
drop policy if exists examguard_answers_student_update_draft on public.examguard_answers;
drop policy if exists examguard_answers_monitor_update on public.examguard_answers;
create policy examguard_answers_student_update_draft on public.examguard_answers
for update to authenticated
using (student_id=(select auth.uid()) and answer_status='draft'
  and exists(select 1 from public.examguard_sessions s where s.id=examguard_answers.session_id
    and s.status='active' and now() <= s.ends_at + interval '2 minutes'))
with check (student_id=(select auth.uid()) and answer_status in ('draft','submitted')
  and marks_awarded is null and marked_by is null and marked_at is null and feedback is null
  and ((answer_status='draft' and submitted_at is null and now() <= (select s.ends_at from public.examguard_sessions s where s.id=examguard_answers.session_id))
    or (answer_status='submitted' and submitted_at is not null and now() <= (select s.ends_at + interval '2 minutes' from public.examguard_sessions s where s.id=examguard_answers.session_id)))
  and exists(select 1 from public.examguard_sessions s where s.id=examguard_answers.session_id and s.status='active')
  and exists(select 1 from public.examguard_questions q
    where q.id=examguard_answers.question_id and q.session_id=examguard_answers.session_id));
drop policy if exists examguard_answers_monitor_update on public.examguard_answers;
revoke update on public.examguard_answers from authenticated;
grant update (answer_text, answer_status, submitted_at, last_saved_at)
  on public.examguard_answers to authenticated;

create or replace function private.examguard_mark_answer(p_answer_id uuid,p_marks numeric,p_feedback text default null)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare v_session_id uuid; v_max_marks numeric; v_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select a.session_id,q.max_marks,a.answer_status into v_session_id,v_max_marks,v_status
    from public.examguard_answers a join public.examguard_questions q on q.id=a.question_id
    where a.id=p_answer_id;
  if not found then raise exception 'Answer submission not found.'; end if;
  if not private.examguard_is_monitor(v_session_id) then raise exception 'Only the assigned lecturer or assessment monitor can mark this answer.'; end if;
  if v_status<>'submitted' then raise exception 'Only submitted answers can be marked.'; end if;
  if p_marks is null or p_marks<0 or p_marks>v_max_marks then raise exception 'Marks must be between zero and the question maximum.'; end if;
  update public.examguard_answers set marks_awarded=p_marks,feedback=left(coalesce(p_feedback,''),2000),marked_by=auth.uid(),marked_at=now()
    where id=p_answer_id;
  return true;
end;
$function$;
revoke all on function private.examguard_mark_answer(uuid,numeric,text) from public,anon;
grant execute on function private.examguard_mark_answer(uuid,numeric,text) to authenticated;
drop function if exists public.examguard_mark_answer(uuid,numeric,text);
create function public.examguard_mark_answer(p_answer_id uuid,p_marks numeric,p_feedback text default null)
returns boolean language sql security invoker set search_path=pg_catalog,private
as $function$ select private.examguard_mark_answer(p_answer_id,p_marks,p_feedback); $function$;
revoke all on function public.examguard_mark_answer(uuid,numeric,text) from public,anon;
grant execute on function public.examguard_mark_answer(uuid,numeric,text) to authenticated;

-- Participant status and identity cannot be altered by direct student updates.
drop policy if exists examguard_participants_update on public.examguard_participants;
revoke update on public.examguard_participants from authenticated;

-- Preserve student photo editing while keeping matrix number/name immutable.
revoke update on public.examguard_student_profiles from authenticated;
grant update (photo_path) on public.examguard_student_profiles to authenticated;
drop policy if exists examguard_profile_update on public.examguard_student_profiles;
create policy examguard_profile_update on public.examguard_student_profiles
for update to authenticated using (user_id=(select auth.uid()))
with check (user_id=(select auth.uid()));

-- Evidence is limited to explicit events the assessment page can actually observe.
-- No clipboard contents, external app identity or external URLs are collected.
create or replace function private.examguard_record_event(
  p_session_id uuid,
  p_event_type text,
  p_event_result text default 'observed',
  p_source_app text default null,
  p_source_url text default null,
  p_content_type text default null,
  p_evidence jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path = pg_catalog, public, auth
as $function$
declare event_id bigint; recent_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if coalesce(p_event_type,'') not in ('paste_event','copy_event','cut_event','visibility_hidden','visibility_returned','assessment_view_hidden','assessment_view_returned','fullscreen_exit') then
    raise exception 'Unsupported ExamGuard event type.';
  end if;
  if octet_length(coalesce(p_evidence,'{}'::jsonb)::text) > 2048 then
    raise exception 'ExamGuard evidence metadata is too large.';
  end if;
  if not exists(select 1 from public.examguard_sessions s join public.examguard_participants p on p.session_id=s.id
    where s.id=p_session_id and s.status='active' and now() between s.starts_at and s.ends_at and p.student_id=auth.uid()) then
    raise exception 'You are not an active participant in this examination.';
  end if;
  select count(*) into recent_count from public.examguard_events e
    where e.session_id=p_session_id and e.student_id=auth.uid() and e.occurred_at > now()-interval '5 minutes';
  if recent_count >= 40 then raise exception 'ExamGuard event rate limit reached. Continue your assessment normally.'; end if;
  insert into public.examguard_events(session_id,student_id,event_type,event_result,source_app,source_url,content_type,evidence)
    values(p_session_id,auth.uid(),p_event_type,'observed',null,null,
      case when p_content_type='text/plain' then 'text/plain' else null end,coalesce(p_evidence,'{}'::jsonb))
    returning id into event_id;
  update public.examguard_participants set last_seen_at=now(),status='active'
    where session_id=p_session_id and student_id=auth.uid();
  return event_id;
end;
$function$;

commit;


-- Composite indexes for owner-scoped lost/stolen reports and command deduplication.
CREATE INDEX IF NOT EXISTS device_security_events_owner_device_type_time_idx
  ON public.device_security_events (user_id, device_id, event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS device_commands_owner_device_type_status_time_idx
  ON public.device_commands (user_id, device_id, command_type, status, created_at DESC);
