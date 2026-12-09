-- ExamGuard answer table index and RLS init-plan improvements.
create index if not exists examguard_answers_student_fk_idx on public.examguard_answers(student_id);
create index if not exists examguard_answers_marked_by_fk_idx on public.examguard_answers(marked_by);

drop policy if exists examguard_answers_select on public.examguard_answers;
create policy examguard_answers_select on public.examguard_answers
for select to authenticated
using(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)));

drop policy if exists examguard_answers_student_insert on public.examguard_answers;
create policy examguard_answers_student_insert on public.examguard_answers
for insert to authenticated
with check(student_id=(select auth.uid()) and exists(
  select 1 from public.examguard_participants p
  join public.examguard_sessions s on s.id=p.session_id
  where p.session_id=examguard_answers.session_id and p.student_id=(select auth.uid()) and s.status='active'
));

drop policy if exists examguard_answers_update on public.examguard_answers;
create policy examguard_answers_update on public.examguard_answers
for update to authenticated
using(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)))
with check(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)));
