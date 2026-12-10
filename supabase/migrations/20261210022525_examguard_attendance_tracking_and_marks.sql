alter table public.examguard_sessions
  add column if not exists attendance_enabled boolean not null default true,
  add column if not exists attendance_grace_minutes integer not null default 10 check (attendance_grace_minutes between 0 and 180),
  add column if not exists attendance_max_points numeric(8,2) not null default 5 check (attendance_max_points >= 0 and attendance_max_points <= 10000);

create table if not exists public.examguard_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  attendance_status text not null default 'present'
    check (attendance_status in ('present','late','absent','excused')),
  check_in_at timestamptz,
  check_out_at timestamptz,
  last_seen_at timestamptz not null default now(),
  attendance_minutes integer not null default 0 check (attendance_minutes >= 0),
  attendance_score numeric(8,2) not null default 0 check (attendance_score >= 0),
  note text,
  source text not null default 'student_checkin'
    check (source in ('student_checkin','lecturer_manual','lecturer_bulk')),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create index if not exists examguard_attendance_session_status_idx
  on public.examguard_attendance(session_id, attendance_status);
create index if not exists examguard_attendance_student_idx
  on public.examguard_attendance(student_id, check_in_at desc);

alter table public.examguard_attendance enable row level security;

drop policy if exists examguard_attendance_select on public.examguard_attendance;
create policy examguard_attendance_select on public.examguard_attendance
for select to authenticated
using (
  student_id = (select auth.uid())
  or exists (
    select 1 from public.examguard_sessions s
    where s.id = examguard_attendance.session_id
      and (s.lecturer_id = (select auth.uid())
        or exists (select 1 from public.examguard_monitors m
          where m.session_id = s.id and m.user_id = (select auth.uid())))
  )
);

drop policy if exists examguard_attendance_lecturer_insert on public.examguard_attendance;
create policy examguard_attendance_lecturer_insert on public.examguard_attendance
for insert to authenticated
with check (
  exists (select 1 from public.examguard_sessions s
    where s.id = examguard_attendance.session_id
      and (s.lecturer_id = (select auth.uid())
        or exists (select 1 from public.examguard_monitors m
          where m.session_id = s.id and m.user_id = (select auth.uid())
            and m.monitor_role in ('lecturer','ta','admin'))))
);

drop policy if exists examguard_attendance_lecturer_update on public.examguard_attendance;
create policy examguard_attendance_lecturer_update on public.examguard_attendance
for update to authenticated
using (
  exists (select 1 from public.examguard_sessions s
    where s.id = examguard_attendance.session_id
      and (s.lecturer_id = (select auth.uid())
        or exists (select 1 from public.examguard_monitors m
          where m.session_id = s.id and m.user_id = (select auth.uid())
            and m.monitor_role in ('lecturer','ta','admin'))))
)
with check (
  exists (select 1 from public.examguard_sessions s
    where s.id = examguard_attendance.session_id
      and (s.lecturer_id = (select auth.uid())
        or exists (select 1 from public.examguard_monitors m
          where m.session_id = s.id and m.user_id = (select auth.uid())
            and m.monitor_role in ('lecturer','ta','admin'))))
);

drop policy if exists examguard_attendance_lecturer_delete on public.examguard_attendance;
create policy examguard_attendance_lecturer_delete on public.examguard_attendance
for delete to authenticated
using (
  exists (select 1 from public.examguard_sessions s
    where s.id = examguard_attendance.session_id and s.lecturer_id = (select auth.uid()))
);

grant select, insert, update, delete on public.examguard_attendance to authenticated;

create or replace function public.examguard_check_in(p_session_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.examguard_sessions%rowtype;
  v_id uuid;
  v_now timestamptz := pg_catalog.now();
  v_status text;
  v_score numeric(8,2);
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_session
  from public.examguard_sessions
  where id = p_session_id and status = 'active';
  if not found then raise exception 'Assessment is not active'; end if;

  if not exists (
    select 1 from public.examguard_participants p
    where p.session_id = p_session_id
      and p.student_id = auth.uid()
      and p.status in ('joined','active')
  ) then raise exception 'Verified assessment participant required'; end if;

  v_status := case
    when v_now > v_session.starts_at + pg_catalog.make_interval(mins => v_session.attendance_grace_minutes)
      then 'late' else 'present' end;
  v_score := case when v_status = 'present'
    then v_session.attendance_max_points
    else round(v_session.attendance_max_points * 0.5, 2) end;

  insert into public.examguard_attendance
    (session_id, student_id, attendance_status, check_in_at, last_seen_at,
     attendance_score, source, recorded_by)
  values
    (p_session_id, auth.uid(), v_status, v_now, v_now, v_score, 'student_checkin', auth.uid())
  on conflict (session_id, student_id) do update
    set last_seen_at = excluded.last_seen_at,
        updated_at = v_now
  returning id into v_id;

  update public.examguard_participants
    set status = 'active', last_seen_at = v_now
    where session_id = p_session_id and student_id = auth.uid();
  return v_id;
end;
$$;

create or replace function public.examguard_check_out(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minutes integer;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update public.examguard_attendance a
    set check_out_at = pg_catalog.now(),
        last_seen_at = pg_catalog.now(),
        attendance_minutes = greatest(0, floor(extract(epoch from (pg_catalog.now() - a.check_in_at)) / 60)::integer),
        updated_at = pg_catalog.now()
  where a.session_id = p_session_id
    and a.student_id = auth.uid()
    and a.check_in_at is not null
  returning attendance_minutes into v_minutes;
  if v_minutes is null then raise exception 'No attendance check-in found'; end if;
  update public.examguard_participants
    set status = 'submitted', last_seen_at = pg_catalog.now()
    where session_id = p_session_id and student_id = auth.uid();
  return v_minutes;
end;
$$;

revoke all on function public.examguard_check_in(uuid) from public, anon;
revoke all on function public.examguard_check_out(uuid) from public, anon;
grant execute on function public.examguard_check_in(uuid) to authenticated;
grant execute on function public.examguard_check_out(uuid) to authenticated;
