-- Institution-wide student records, documents, audit history and cloud backups.
-- Each institution is an isolated tenant; membership helpers enforce tenant boundaries.

create table if not exists public.institution_students (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_number text not null,
  full_name text not null,
  email text,
  phone text,
  date_of_birth date,
  gender text,
  admission_date date,
  academic_year text,
  department text,
  programme text,
  level text,
  class_group text,
  status text not null default 'active'
    check (status in ('active','graduated','deferred','withdrawn','suspended')),
  guardian_name text,
  guardian_phone text,
  address text,
  emergency_contact text,
  notes text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint institution_students_number_nonempty check (length(trim(student_number)) > 0),
  constraint institution_students_name_nonempty check (length(trim(full_name)) > 0)
);
create unique index if not exists institution_students_org_number_uq
  on public.institution_students(organization_id, lower(student_number));
create index if not exists institution_students_org_name_idx
  on public.institution_students(organization_id, lower(full_name));
create index if not exists institution_students_org_status_idx
  on public.institution_students(organization_id, status, archived_at);

create table if not exists public.institution_student_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id uuid not null references public.institution_students(id) on delete cascade,
  file_name text not null,
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  category text not null default 'other'
    check (category in ('profile_photo','admission','academic','identity','medical','disciplinary','other')),
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists institution_student_documents_student_idx
  on public.institution_student_documents(organization_id, student_id, created_at desc);

create table if not exists public.institution_backups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  backup_name text not null,
  backup_format text not null default 'json' check (backup_format in ('json')),
  storage_path text not null unique,
  student_count integer not null default 0,
  document_count integer not null default 0,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists institution_backups_org_created_idx
  on public.institution_backups(organization_id, created_at desc);

create table if not exists public.institution_audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists institution_audit_org_created_idx
  on public.institution_audit_log(organization_id, created_at desc);

create or replace function public.institution_set_updated_at()
returns trigger language plpgsql set search_path=pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists institution_students_updated_at on public.institution_students;
create trigger institution_students_updated_at
before update on public.institution_students
for each row execute function public.institution_set_updated_at();

alter table public.institution_students enable row level security;
alter table public.institution_student_documents enable row level security;
alter table public.institution_backups enable row level security;
alter table public.institution_audit_log enable row level security;

drop policy if exists institution_students_select on public.institution_students;
create policy institution_students_select on public.institution_students
for select to authenticated
using (public.is_organization_member(organization_id));
drop policy if exists institution_students_insert on public.institution_students;
create policy institution_students_insert on public.institution_students
for insert to authenticated
with check (public.is_organization_member(organization_id) and created_by=(select auth.uid()));
drop policy if exists institution_students_update on public.institution_students;
create policy institution_students_update on public.institution_students
for update to authenticated
using (public.is_organization_member(organization_id))
with check (public.is_organization_member(organization_id));
drop policy if exists institution_students_delete on public.institution_students;
create policy institution_students_delete on public.institution_students
for delete to authenticated
using (public.is_organization_admin(organization_id));

drop policy if exists institution_documents_select on public.institution_student_documents;
create policy institution_documents_select on public.institution_student_documents
for select to authenticated
using (public.is_organization_member(organization_id));
drop policy if exists institution_documents_insert on public.institution_student_documents;
create policy institution_documents_insert on public.institution_student_documents
for insert to authenticated
with check (public.is_organization_member(organization_id) and uploaded_by=(select auth.uid()));
drop policy if exists institution_documents_delete on public.institution_student_documents;
create policy institution_documents_delete on public.institution_student_documents
for delete to authenticated
using (public.is_organization_admin(organization_id) or uploaded_by=(select auth.uid()));

drop policy if exists institution_backups_select on public.institution_backups;
create policy institution_backups_select on public.institution_backups
for select to authenticated
using (public.is_organization_member(organization_id));
drop policy if exists institution_backups_insert on public.institution_backups;
create policy institution_backups_insert on public.institution_backups
for insert to authenticated
with check (public.is_organization_admin(organization_id) and created_by=(select auth.uid()));
drop policy if exists institution_backups_delete on public.institution_backups;
create policy institution_backups_delete on public.institution_backups
for delete to authenticated
using (public.is_organization_admin(organization_id));

drop policy if exists institution_audit_select on public.institution_audit_log;
create policy institution_audit_select on public.institution_audit_log
for select to authenticated
using (public.is_organization_admin(organization_id));
drop policy if exists institution_audit_insert on public.institution_audit_log;
create policy institution_audit_insert on public.institution_audit_log
for insert to authenticated
with check (public.is_organization_member(organization_id) and actor_id=(select auth.uid()));

grant select, insert, update, delete on public.institution_students to authenticated;
grant select, insert, delete on public.institution_student_documents to authenticated;
grant select, insert, delete on public.institution_backups to authenticated;
grant select, insert on public.institution_audit_log to authenticated;
grant usage, select on sequence public.institution_audit_log_id_seq to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'institution-records',
  'institution-records',
  false,
  31457280,
  array[
    'application/pdf','image/jpeg','image/png','image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv','text/plain','application/json'
  ]
)
on conflict (id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists institution_storage_select on storage.objects;
create policy institution_storage_select on storage.objects
for select to authenticated
using (
  bucket_id='institution-records'
  and public.is_organization_member((storage.foldername(name))[1]::uuid)
);
drop policy if exists institution_storage_insert on storage.objects;
create policy institution_storage_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='institution-records'
  and public.is_organization_member((storage.foldername(name))[1]::uuid)
);
drop policy if exists institution_storage_delete on storage.objects;
create policy institution_storage_delete on storage.objects
for delete to authenticated
using (
  bucket_id='institution-records'
  and (
    public.is_organization_admin((storage.foldername(name))[1]::uuid)
    or owner_id=(select auth.uid())::text
  )
);
