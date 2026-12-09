-- Lecturer workspace and secure ExamGuard assessment controls
create table if not exists public.lecturer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  institution text not null,
  department text,
  staff_id text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_note text
);
alter table public.lecturer_profiles enable row level security;
create schema if not exists private;
create or replace function private.examguard_is_platform_admin()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is not null and exists (
    select 1 from public.platform_admins a
    where a.user_id = auth.uid() and a.is_active = true
  );
$$;
revoke all on function private.examguard_is_platform_admin() from public, anon;
grant execute on function private.examguard_is_platform_admin() to authenticated;
drop policy if exists lecturer_profiles_read_self_or_admin on public.lecturer_profiles;
create policy lecturer_profiles_read_self_or_admin on public.lecturer_profiles
for select to authenticated using (user_id = (select auth.uid()) or private.examguard_is_platform_admin());
drop policy if exists lecturer_profiles_request_self on public.lecturer_profiles;
create policy lecturer_profiles_request_self on public.lecturer_profiles
for insert to authenticated with check (
  user_id = (select auth.uid()) and status = 'pending' and reviewed_at is null and reviewed_by is null
);
drop policy if exists lecturer_profiles_admin_update on public.lecturer_profiles;
create policy lecturer_profiles_admin_update on public.lecturer_profiles
for update to authenticated using (private.examguard_is_platform_admin())
with check (private.examguard_is_platform_admin());
drop policy if exists lecturer_profiles_self_resubmit on public.lecturer_profiles;
create policy lecturer_profiles_self_resubmit on public.lecturer_profiles
for update to authenticated
using (user_id = (select auth.uid()) and status in ('pending','rejected'))
with check (user_id = (select auth.uid()) and status = 'pending' and reviewed_at is null and reviewed_by is null);
grant select, insert, update on public.lecturer_profiles to authenticated;

create table if not exists public.lecturer_question_bank (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references auth.users(id) on delete cascade,
  institution text,
  course_code text,
  topic text,
  question_text text not null,
  question_type text not null default 'short_answer' check (question_type in ('short_answer','essay','multiple_choice','true_false')),
  choices jsonb not null default '[]'::jsonb,
  answer_key text,
  explanation text,
  max_marks numeric(8,2) not null default 1 check (max_marks > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lecturer_question_bank enable row level security;
drop policy if exists lecturer_question_bank_owner_all on public.lecturer_question_bank;
create policy lecturer_question_bank_owner_all on public.lecturer_question_bank
for all to authenticated using (lecturer_id = (select auth.uid()))
with check (lecturer_id = (select auth.uid()));
grant select, insert, update, delete on public.lecturer_question_bank to authenticated;

alter table public.examguard_questions
  add column if not exists question_type text not null default 'short_answer'
    check (question_type in ('short_answer','essay','multiple_choice','true_false')),
  add column if not exists choices jsonb not null default '[]'::jsonb;

alter table public.examguard_sessions
  add column if not exists assessment_type text not null default 'exam'
    check (assessment_type in ('exam','quiz','assignment','practice')),
  add column if not exists instructions text,
  add column if not exists copy_paste_detection_enabled boolean not null default true,
  add column if not exists app_switch_detection_enabled boolean not null default true,
  add column if not exists detector_alarm_enabled boolean not null default false,
  add column if not exists alert_threshold integer not null default 3 check (alert_threshold between 1 and 20);
drop policy if exists examguard_sessions_insert on public.examguard_sessions;
create policy examguard_sessions_insert on public.examguard_sessions
for insert to authenticated with check (
  lecturer_id = (select auth.uid())
  and (
    private.examguard_is_platform_admin()
    or exists (select 1 from public.lecturer_profiles lp
      where lp.user_id = (select auth.uid()) and lp.status = 'approved')
  )
);
