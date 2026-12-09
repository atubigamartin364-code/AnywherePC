-- Enforce role-aware access: owners/admins administer, managers maintain records,
-- viewers can read but cannot modify student data or cloud files.
drop policy if exists institution_students_insert on public.institution_students;
create policy institution_students_insert on public.institution_students
for insert to authenticated
with check (
  created_by=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_students.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_students_update on public.institution_students;
create policy institution_students_update on public.institution_students
for update to authenticated
using (exists(select 1 from public.organization_members m
  where m.organization_id=institution_students.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')))
with check (exists(select 1 from public.organization_members m
  where m.organization_id=institution_students.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')));

drop policy if exists institution_documents_insert on public.institution_student_documents;
create policy institution_documents_insert on public.institution_student_documents
for insert to authenticated
with check (
  uploaded_by=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_student_documents.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_documents_delete on public.institution_student_documents;
create policy institution_documents_delete on public.institution_student_documents
for delete to authenticated
using (
  public.is_organization_admin(organization_id)
  or (
    uploaded_by=(select auth.uid())
    and exists(select 1 from public.organization_members m
      where m.organization_id=institution_student_documents.organization_id
        and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
  )
);

drop policy if exists institution_attendance_sessions_insert on public.institution_attendance_sessions;
create policy institution_attendance_sessions_insert on public.institution_attendance_sessions
for insert to authenticated
with check (
  created_by=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_attendance_sessions.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_attendance_sessions_update on public.institution_attendance_sessions;
create policy institution_attendance_sessions_update on public.institution_attendance_sessions
for update to authenticated
using (exists(select 1 from public.organization_members m
  where m.organization_id=institution_attendance_sessions.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')))
with check (exists(select 1 from public.organization_members m
  where m.organization_id=institution_attendance_sessions.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')));

drop policy if exists institution_attendance_records_insert on public.institution_attendance_records;
create policy institution_attendance_records_insert on public.institution_attendance_records
for insert to authenticated
with check (
  recorded_by=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_attendance_records.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_attendance_records_update on public.institution_attendance_records;
create policy institution_attendance_records_update on public.institution_attendance_records
for update to authenticated
using (exists(select 1 from public.organization_members m
  where m.organization_id=institution_attendance_records.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')))
with check (exists(select 1 from public.organization_members m
  where m.organization_id=institution_attendance_records.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')));

drop policy if exists institution_results_insert on public.institution_academic_results;
create policy institution_results_insert on public.institution_academic_results
for insert to authenticated
with check (
  recorded_by=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_academic_results.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_results_update on public.institution_academic_results;
create policy institution_results_update on public.institution_academic_results
for update to authenticated
using (exists(select 1 from public.organization_members m
  where m.organization_id=institution_academic_results.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')))
with check (exists(select 1 from public.organization_members m
  where m.organization_id=institution_academic_results.organization_id
    and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager')));
drop policy if exists institution_results_delete on public.institution_academic_results;
create policy institution_results_delete on public.institution_academic_results
for delete to authenticated
using(public.is_organization_admin(organization_id));

drop policy if exists institution_audit_insert on public.institution_audit_log;
create policy institution_audit_insert on public.institution_audit_log
for insert to authenticated
with check (
  actor_id=(select auth.uid())
  and exists(select 1 from public.organization_members m
    where m.organization_id=institution_audit_log.organization_id
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);

drop policy if exists institution_storage_insert on storage.objects;
create policy institution_storage_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='institution-records'
  and exists(select 1 from public.organization_members m
    where m.organization_id=(storage.foldername(name))[1]::uuid
      and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists institution_storage_delete on storage.objects;
create policy institution_storage_delete on storage.objects
for delete to authenticated
using (
  bucket_id='institution-records'
  and (
    public.is_organization_admin((storage.foldername(name))[1]::uuid)
    or (
      owner_id=(select auth.uid())::text
      and exists(select 1 from public.organization_members m
        where m.organization_id=(storage.foldername(name))[1]::uuid
          and m.user_id=(select auth.uid()) and m.role in ('owner','admin','manager'))
    )
  )
);
