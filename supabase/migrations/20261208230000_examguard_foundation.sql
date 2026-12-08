-- ExamGuard foundation: identity, sessions, monitor seats, questions, events and consent-based location.
create extension if not exists pgcrypto;

create table if not exists public.examguard_student_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  matrix_number text not null,
  full_name text not null,
  photo_path text,
  institution text,
  programme text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint examguard_matrix_nonempty check (length(trim(matrix_number)) between 3 and 40),
  constraint examguard_name_nonempty check (length(trim(full_name)) between 3 and 160)
);
create unique index if not exists examguard_matrix_number_unique
  on public.examguard_student_profiles (upper(trim(matrix_number)));

create table if not exists public.examguard_sessions (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  course_code text,
  session_code text not null unique,
  question_text text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  alarm_enabled boolean not null default false,
  alarm_sound_enabled boolean not null default true,
  alarm_vibration_enabled boolean not null default true,
  location_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint examguard_title_nonempty check (length(trim(title)) between 2 and 180),
  constraint examguard_question_nonempty check (length(trim(question_text)) > 0)
);

create table if not exists public.examguard_monitors (
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  monitor_role text not null check (monitor_role in ('lecturer','ta','admin')),
  assigned_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (session_id,user_id)
);

create or replace function public.examguard_enforce_three_monitors()
returns trigger language plpgsql set search_path = public
as $$
declare n integer;
begin
  perform 1 from public.examguard_sessions where id = new.session_id for update;
  select count(*) into n from public.examguard_monitors where session_id = new.session_id
    and (tg_op = 'INSERT' or user_id <> old.user_id);
  if n >= 3 then raise exception 'A session can have at most three monitors (one lecturer and two teaching assistants).'; end if;
  return new;
end;
$$;
drop trigger if exists examguard_monitor_limit on public.examguard_monitors;
create trigger examguard_monitor_limit before insert or update on public.examguard_monitors
for each row execute function public.examguard_enforce_three_monitors();

create table if not exists public.examguard_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  matrix_number text not null,
  full_name text not null,
  photo_path text,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  status text not null default 'joined' check (status in ('joined','active','disconnected','submitted','removed')),
  unique (session_id,student_id),
  unique (session_id,matrix_number)
);
create index if not exists examguard_participants_session_idx on public.examguard_participants(session_id,last_seen_at desc);

create table if not exists public.examguard_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  event_result text not null default 'observed' check (event_result in ('attempted','blocked','copied','pasted','observed','warning','disconnected')),
  source_app text,
  source_url text,
  content_type text check (content_type is null or content_type in ('text','chat','ai','image','file','webpage','unknown')),
  occurred_at timestamptz not null default now(),
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists examguard_events_session_time_idx on public.examguard_events(session_id,occurred_at desc);
create index if not exists examguard_events_student_time_idx on public.examguard_events(student_id,occurred_at desc);

create table if not exists public.examguard_locations (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  captured_at timestamptz not null default now(),
  consented_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists examguard_locations_session_time_idx on public.examguard_locations(session_id,captured_at desc);

alter table public.examguard_student_profiles enable row level security;
alter table public.examguard_sessions enable row level security;
alter table public.examguard_monitors enable row level security;
alter table public.examguard_participants enable row level security;
alter table public.examguard_events enable row level security;
alter table public.examguard_locations enable row level security;

drop policy if exists examguard_profile_select on public.examguard_student_profiles;
create policy examguard_profile_select on public.examguard_student_profiles for select to authenticated
using (user_id = (select auth.uid()) or exists (
  select 1 from public.examguard_participants p
  join public.examguard_monitors m on m.session_id = p.session_id
  where p.student_id = examguard_student_profiles.user_id and m.user_id = (select auth.uid())
));
drop policy if exists examguard_profile_insert on public.examguard_student_profiles;
create policy examguard_profile_insert on public.examguard_student_profiles for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists examguard_profile_update on public.examguard_student_profiles;
create policy examguard_profile_update on public.examguard_student_profiles for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists examguard_sessions_select on public.examguard_sessions;
create policy examguard_sessions_select on public.examguard_sessions for select to authenticated
using (lecturer_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = id and m.user_id = (select auth.uid())
) or exists (
  select 1 from public.examguard_participants p where p.session_id = id and p.student_id = (select auth.uid())
));
drop policy if exists examguard_sessions_insert on public.examguard_sessions;
create policy examguard_sessions_insert on public.examguard_sessions for insert to authenticated
with check (lecturer_id = (select auth.uid()));
drop policy if exists examguard_sessions_update on public.examguard_sessions;
create policy examguard_sessions_update on public.examguard_sessions for update to authenticated
using (lecturer_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = id and m.user_id = (select auth.uid()) and m.monitor_role in ('admin','lecturer')
)) with check (lecturer_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = id and m.user_id = (select auth.uid()) and m.monitor_role in ('admin','lecturer')
));

drop policy if exists examguard_monitors_select on public.examguard_monitors;
create policy examguard_monitors_select on public.examguard_monitors for select to authenticated
using (user_id = (select auth.uid()) or exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())
));
drop policy if exists examguard_monitors_manage on public.examguard_monitors;
create policy examguard_monitors_manage on public.examguard_monitors for all to authenticated
using (exists (select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())))
with check (exists (select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())));

drop policy if exists examguard_participants_select on public.examguard_participants;
create policy examguard_participants_select on public.examguard_participants for select to authenticated
using (student_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = session_id and m.user_id = (select auth.uid())
) or exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())
));
drop policy if exists examguard_participants_insert on public.examguard_participants;
create policy examguard_participants_insert on public.examguard_participants for insert to authenticated
with check (student_id = (select auth.uid()) and exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.status = 'active'
));
drop policy if exists examguard_participants_update_self on public.examguard_participants;
create policy examguard_participants_update_self on public.examguard_participants for update to authenticated
using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));

drop policy if exists examguard_events_select on public.examguard_events;
create policy examguard_events_select on public.examguard_events for select to authenticated
using (student_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = session_id and m.user_id = (select auth.uid())
) or exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())
));
drop policy if exists examguard_events_insert on public.examguard_events;
create policy examguard_events_insert on public.examguard_events for insert to authenticated
with check (student_id = (select auth.uid()) and exists (
  select 1 from public.examguard_participants p where p.session_id = session_id and p.student_id = (select auth.uid())
));

drop policy if exists examguard_locations_select on public.examguard_locations;
create policy examguard_locations_select on public.examguard_locations for select to authenticated
using (student_id = (select auth.uid()) or exists (
  select 1 from public.examguard_monitors m where m.session_id = session_id and m.user_id = (select auth.uid())
) or exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.lecturer_id = (select auth.uid())
));
drop policy if exists examguard_locations_insert on public.examguard_locations;
create policy examguard_locations_insert on public.examguard_locations for insert to authenticated
with check (student_id = (select auth.uid()) and consented_at <= now() and exists (
  select 1 from public.examguard_sessions s where s.id = session_id and s.status = 'active' and s.location_enabled = true
) and exists (
  select 1 from public.examguard_participants p where p.session_id = session_id and p.student_id = (select auth.uid())
));

grant select, insert, update on public.examguard_student_profiles to authenticated;
grant select, insert, update on public.examguard_sessions to authenticated;
grant select, insert, update, delete on public.examguard_monitors to authenticated;
grant select, insert, update on public.examguard_participants to authenticated;
grant select, insert on public.examguard_events to authenticated;
grant select, insert on public.examguard_locations to authenticated;
grant usage, select on sequence public.examguard_events_id_seq to authenticated;
grant usage, select on sequence public.examguard_locations_id_seq to authenticated;
