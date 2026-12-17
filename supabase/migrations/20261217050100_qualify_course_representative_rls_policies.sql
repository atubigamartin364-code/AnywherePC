begin;
drop policy if exists lecture_course_reps_owner_read on public.lecture_course_representatives;
create policy lecture_course_reps_owner_read on public.lecture_course_representatives
  for select to authenticated using (
    exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))
  );
drop policy if exists lecture_course_reps_owner_insert on public.lecture_course_representatives;
create policy lecture_course_reps_owner_insert on public.lecture_course_representatives
  for insert to authenticated with check (
    assigned_by=(select auth.uid())
    and exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))
    and exists(select 1 from public.lecture_participants p where p.room_id=lecture_course_representatives.room_id and p.user_id=lecture_course_representatives.student_user_id and p.role='student' and p.left_at is null)
  );
drop policy if exists lecture_course_reps_owner_update on public.lecture_course_representatives;
create policy lecture_course_reps_owner_update on public.lecture_course_representatives
  for update to authenticated using (
    exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))
  ) with check (
    assigned_by=(select auth.uid())
    and exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))
    and exists(select 1 from public.lecture_participants p where p.room_id=lecture_course_representatives.room_id and p.user_id=lecture_course_representatives.student_user_id and p.role='student' and p.left_at is null)
  );
drop policy if exists lecture_course_reps_owner_delete on public.lecture_course_representatives;
create policy lecture_course_reps_owner_delete on public.lecture_course_representatives
  for delete to authenticated using (
    exists(select 1 from public.lecture_rooms r where r.id=lecture_course_representatives.room_id and r.lecturer_id=(select auth.uid()))
  );
commit;