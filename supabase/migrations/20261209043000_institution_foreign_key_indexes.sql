-- Cover institution foreign keys to keep deletes/joins efficient as school records grow.
create index if not exists institution_students_created_by_idx
  on public.institution_students(created_by);
create index if not exists institution_student_documents_student_fk_idx
  on public.institution_student_documents(student_id);
create index if not exists institution_student_documents_uploaded_by_idx
  on public.institution_student_documents(uploaded_by);
create index if not exists institution_backups_created_by_idx
  on public.institution_backups(created_by);
create index if not exists institution_audit_log_actor_idx
  on public.institution_audit_log(actor_id);
create index if not exists institution_attendance_sessions_created_by_idx
  on public.institution_attendance_sessions(created_by);
create index if not exists institution_attendance_records_student_fk_idx
  on public.institution_attendance_records(student_id);
create index if not exists institution_attendance_records_recorded_by_idx
  on public.institution_attendance_records(recorded_by);
create index if not exists institution_academic_results_student_fk_idx
  on public.institution_academic_results(student_id);
create index if not exists institution_academic_results_recorded_by_idx
  on public.institution_academic_results(recorded_by);
