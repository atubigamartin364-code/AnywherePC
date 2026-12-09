-- Extend institution records with reusable attendance registers and academic results.
create table if not exists public.institution_attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  session_date date not null default current_date,
  course_code text,
  course_name text,
  topic text,
  academic_year text,
  term text,
  department text,
  programme text,
  level text,
  class_group text,
  notes text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists institution_attendance_org_date_idx
  on public.institution_attendance_sessions(organization_id,session_date desc);

create table if not exists public.institution_attendance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  attendance_session_id uuid not null references public.institution_attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.institution_students(id) on delete cascade,
  attendance_status text not null check(attendance_status in ('present','absent','late','excused')),
  check_in_time timestamptz,
  notes text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(attendance_session_id,student_id)
);
create index if not exists institution_attendance_student_idx
  on public.institution_attendance_records(organization_id,student_id,created_at desc);

create table if not exists public.institution_academic_results (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id uuid not null references public.institution_students(id) on delete cascade,
  academic_year text,
  term text,
  course_code text,
  course_name text not null,
  assessment_type text not null default 'Examination',
  score numeric(8,2) not null,
  max_score numeric(8,2) not null default 100,
  grade text,
  remarks text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institution_result_max_positive check(max_score>0),
  constraint institution_result_score_valid check(score>=0 and score<=max_score)
);
create index if not exists institution_results_student_idx
  on public.institution_academic_results(organization_id,student_id,created_at desc);

alter table public.institution_attendance_sessions enable row level security;
alter table public.institution_attendance_records enable row level security;
alter table public.institution_academic_results enable row level security;

drop policy if exists institution_attendance_sessions_select on public.institution_attendance_sessions;
create policy institution_attendance_sessions_select on public.institution_attendance_sessions
for select to authenticated using(public.is_organization_member(organization_id));
drop policy if exists institution_attendance_sessions_insert on public.institution_attendance_sessions;
create policy institution_attendance_sessions_insert on public.institution_attendance_sessions
for insert to authenticated with check(public.is_organization_member(organization_id) and created_by=(select auth.uid()));
drop policy if exists institution_attendance_sessions_update on public.institution_attendance_sessions;
create policy institution_attendance_sessions_update on public.institution_attendance_sessions
for update to authenticated using(public.is_organization_member(organization_id)) with check(public.is_organization_member(organization_id));
drop policy if exists institution_attendance_sessions_delete on public.institution_attendance_sessions;
create policy institution_attendance_sessions_delete on public.institution_attendance_sessions
for delete to authenticated using(public.is_organization_admin(organization_id));

drop policy if exists institution_attendance_records_select on public.institution_attendance_records;
create policy institution_attendance_records_select on public.institution_attendance_records
for select to authenticated using(public.is_organization_member(organization_id));
drop policy if exists institution_attendance_records_insert on public.institution_attendance_records;
create policy institution_attendance_records_insert on public.institution_attendance_records
for insert to authenticated with check(public.is_organization_member(organization_id) and recorded_by=(select auth.uid()));
drop policy if exists institution_attendance_records_update on public.institution_attendance_records;
create policy institution_attendance_records_update on public.institution_attendance_records
for update to authenticated using(public.is_organization_member(organization_id)) with check(public.is_organization_member(organization_id));
drop policy if exists institution_attendance_records_delete on public.institution_attendance_records;
create policy institution_attendance_records_delete on public.institution_attendance_records
for delete to authenticated using(public.is_organization_admin(organization_id));

drop policy if exists institution_results_select on public.institution_academic_results;
create policy institution_results_select on public.institution_academic_results
for select to authenticated using(public.is_organization_member(organization_id));
drop policy if exists institution_results_insert on public.institution_academic_results;
create policy institution_results_insert on public.institution_academic_results
for insert to authenticated with check(public.is_organization_member(organization_id) and recorded_by=(select auth.uid()));
drop policy if exists institution_results_update on public.institution_academic_results;
create policy institution_results_update on public.institution_academic_results
for update to authenticated using(public.is_organization_member(organization_id)) with check(public.is_organization_member(organization_id));
drop policy if exists institution_results_delete on public.institution_academic_results;
create policy institution_results_delete on public.institution_academic_results
for delete to authenticated using(public.is_organization_admin(organization_id) or recorded_by=(select auth.uid()));

grant select,insert,update,delete on public.institution_attendance_sessions to authenticated;
grant select,insert,update,delete on public.institution_attendance_records to authenticated;
grant select,insert,update,delete on public.institution_academic_results to authenticated;
