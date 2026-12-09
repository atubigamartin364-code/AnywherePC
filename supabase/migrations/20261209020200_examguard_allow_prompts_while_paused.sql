drop policy if exists examguard_student_requests_submit on public.examguard_student_requests;
create policy examguard_student_requests_submit on public.examguard_student_requests for insert to authenticated
with check(student_id=(select auth.uid()) and (select private.examguard_is_participant(session_id))
 and exists(select 1 from public.examguard_sessions s where s.id=session_id and s.status in ('draft','active','paused') and now()<s.ends_at)
 and status='pending' and reviewed_by is null and reviewed_at is null and lecturer_response is null
 and (prompt_key<>'ask_question' or nullif(btrim(custom_text),'') is not null));