-- ExamGuard secure core: roster-verified joins, question views, evidence events,
-- optional consent-based location, monitor assignments and immutable archive history.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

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
create unique index if not exists examguard_matrix_institution_unique
on public.examguard_student_profiles (coalesce(upper(trim(institution)),''), upper(trim(matrix_number)));

create table if not exists public.examguard_sessions (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  course_code text,
  institution text,
  session_code text not null unique default upper(substr(encode(gen_random_bytes(6),'hex'),1,10)),
  question_text text not null default '',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  status text not null default 'draft' check(status in ('draft','active','paused','ended')),
  alarm_enabled boolean not null default false,
  alarm_sound_enabled boolean not null default true,
  alarm_vibration_enabled boolean not null default true,
  location_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint examguard_title_nonempty check(length(trim(title)) between 2 and 180)
);
create index if not exists examguard_sessions_lecturer_idx on public.examguard_sessions(lecturer_id,created_at desc);

create table if not exists public.examguard_monitors (
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  monitor_role text not null check(monitor_role in ('lecturer','ta','admin')),
  assigned_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key(session_id,user_id)
);
create unique index if not exists examguard_one_lecturer_per_session
on public.examguard_monitors(session_id) where monitor_role='lecturer';

create table if not exists public.examguard_roster (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  matrix_number text not null,
  full_name text not null,
  created_at timestamptz not null default now(),
  unique(session_id,matrix_number),
  constraint examguard_roster_matrix_nonempty check(length(trim(matrix_number)) between 3 and 40),
  constraint examguard_roster_name_nonempty check(length(trim(full_name)) between 3 and 160)
);
create index if not exists examguard_roster_session_matrix_idx
on public.examguard_roster(session_id,upper(trim(matrix_number)));

create table if not exists public.examguard_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  matrix_number text not null,
  full_name text not null,
  photo_path text,
  location_consent_at timestamptz,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  status text not null default 'joined' check(status in ('joined','active','disconnected','submitted','removed')),
  unique(session_id,student_id),
  unique(session_id,matrix_number)
);
create index if not exists examguard_participants_session_idx
on public.examguard_participants(session_id,last_seen_at desc);

create table if not exists public.examguard_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  question_number integer not null,
  question_text text not null,
  created_at timestamptz not null default now(),
  unique(session_id,question_number),
  check(question_number>0),
  check(length(trim(question_text))>0)
);

create table if not exists public.examguard_question_views (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  question_id uuid not null references public.examguard_questions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  open_count integer not null default 1 check(open_count>0),
  first_opened_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  unique(question_id,student_id)
);
create index if not exists examguard_question_views_session_idx
on public.examguard_question_views(session_id,student_id);

create table if not exists public.examguard_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  event_result text not null default 'observed'
    check(event_result in ('attempted','blocked','copied','pasted','observed','warning','disconnected')),
  source_app text,
  source_url text,
  content_type text check(content_type is null or content_type in ('text','chat','ai','image','file','webpage','unknown')),
  occurred_at timestamptz not null default now(),
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  activity_state text not null default 'active' check(activity_state in ('active','archived')),
  cleared_by uuid references auth.users(id),
  cleared_at timestamptz,
  restored_by uuid references auth.users(id),
  restored_at timestamptz
);
create index if not exists examguard_events_session_state_time_idx
on public.examguard_events(session_id,activity_state,occurred_at desc);
create index if not exists examguard_events_student_time_idx
on public.examguard_events(student_id,occurred_at desc);

create table if not exists public.examguard_locations (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check(latitude between -90 and 90),
  longitude double precision not null check(longitude between -180 and 180),
  accuracy_m double precision check(accuracy_m is null or accuracy_m>=0),
  captured_at timestamptz not null default now(),
  consented_at timestamptz not null default now()
);
create index if not exists examguard_locations_session_time_idx
on public.examguard_locations(session_id,captured_at desc);

-- Monitor helper functions are private and only executable by signed-in users.
create or replace function private.examguard_is_monitor(p_session_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public
as $$
  select auth.uid() is not null and (
    exists(select 1 from public.examguard_sessions s where s.id=p_session_id and s.lecturer_id=auth.uid())
    or exists(select 1 from public.examguard_monitors m where m.session_id=p_session_id and m.user_id=auth.uid())
  );
$$;
create or replace function private.examguard_is_participant(p_session_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public
as $$
  select auth.uid() is not null and exists(
    select 1 from public.examguard_participants p where p.session_id=p_session_id and p.student_id=auth.uid()
  );
$$;
revoke all on function private.examguard_is_monitor(uuid) from public;
revoke all on function private.examguard_is_participant(uuid) from public;
grant execute on function private.examguard_is_monitor(uuid) to authenticated;
grant execute on function private.examguard_is_participant(uuid) to authenticated;

-- Enforce at most three monitors: one lecturer plus up to two TAs/admin monitors.
create or replace function public.examguard_enforce_monitor_limit()
returns trigger language plpgsql set search_path=public
as $$
declare n integer; ta_n integer; lecturer_n integer; excluded_user uuid;
begin
  perform 1 from public.examguard_sessions where id=new.session_id for update;
  excluded_user := null;
  if tg_op='UPDATE' then excluded_user := old.user_id; end if;
  select count(*),count(*) filter(where monitor_role in ('ta','admin')),
         count(*) filter(where monitor_role='lecturer')
    into n,ta_n,lecturer_n
    from public.examguard_monitors
   where session_id=new.session_id and (excluded_user is null or user_id<>excluded_user);
  if n>=3 then raise exception 'A session supports at most three monitors.'; end if;
  if new.monitor_role='lecturer' and lecturer_n>=1 then raise exception 'A session can have only one lecturer monitor.'; end if;
  if new.monitor_role in ('ta','admin') and ta_n>=2 then raise exception 'A session supports up to two additional monitors.'; end if;
  return new;
end;
$$;
drop trigger if exists examguard_monitor_limit on public.examguard_monitors;
create trigger examguard_monitor_limit before insert or update on public.examguard_monitors
for each row execute function public.examguard_enforce_monitor_limit();

create or replace function public.examguard_add_owner_monitor()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.examguard_monitors(session_id,user_id,monitor_role,assigned_by)
  values(new.id,new.lecturer_id,'lecturer',new.lecturer_id)
  on conflict(session_id,user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.examguard_add_owner_monitor() from public;
drop trigger if exists examguard_add_owner_monitor on public.examguard_sessions;
create trigger examguard_add_owner_monitor after insert on public.examguard_sessions
for each row execute function public.examguard_add_owner_monitor();

-- Verified student identity fields cannot be edited after registration.
create or replace function public.examguard_guard_profile_identity()
returns trigger language plpgsql set search_path=public
as $profile_guard$
begin
  if new.matrix_number is distinct from old.matrix_number
     or new.full_name is distinct from old.full_name
     or new.institution is distinct from old.institution then
    raise exception 'Verified matrix number, full name and institution cannot be changed by a student.';
  end if;
  if new.photo_path is not null and new.photo_path not like ('profiles/'||auth.uid()::text||'/%') then
    raise exception 'Profile photo must be stored in your own ExamGuard profile folder.';
  end if;
  new.updated_at:=now();
  return new;
end;
$profile_guard$;
drop trigger if exists examguard_guard_profile_identity on public.examguard_student_profiles;
create trigger examguard_guard_profile_identity before update on public.examguard_student_profiles
for each row execute function public.examguard_guard_profile_identity();

-- RLS on every ExamGuard table.
alter table public.examguard_student_profiles enable row level security;
alter table public.examguard_sessions enable row level security;
alter table public.examguard_monitors enable row level security;
alter table public.examguard_roster enable row level security;
alter table public.examguard_participants enable row level security;
alter table public.examguard_questions enable row level security;
alter table public.examguard_question_views enable row level security;
alter table public.examguard_events enable row level security;
alter table public.examguard_locations enable row level security;

drop policy if exists examguard_profile_select on public.examguard_student_profiles;
create policy examguard_profile_select on public.examguard_student_profiles for select to authenticated
using(user_id=auth.uid() or exists(select 1 from public.examguard_participants p where p.student_id=user_id and private.examguard_is_monitor(p.session_id)));
drop policy if exists examguard_profile_insert on public.examguard_student_profiles;
create policy examguard_profile_insert on public.examguard_student_profiles for insert to authenticated with check(user_id=auth.uid());
drop policy if exists examguard_profile_update on public.examguard_student_profiles;
create policy examguard_profile_update on public.examguard_student_profiles for update to authenticated
using(user_id=auth.uid()) with check(user_id=auth.uid());

drop policy if exists examguard_sessions_select on public.examguard_sessions;
create policy examguard_sessions_select on public.examguard_sessions for select to authenticated
using(lecturer_id=auth.uid() or private.examguard_is_monitor(id) or private.examguard_is_participant(id));
drop policy if exists examguard_sessions_insert on public.examguard_sessions;
create policy examguard_sessions_insert on public.examguard_sessions for insert to authenticated with check(lecturer_id=auth.uid());
drop policy if exists examguard_sessions_update on public.examguard_sessions;
create policy examguard_sessions_update on public.examguard_sessions for update to authenticated
using(lecturer_id=auth.uid() or (private.examguard_is_monitor(id) and exists(select 1 from public.examguard_monitors m where m.session_id=id and m.user_id=auth.uid() and m.monitor_role in ('lecturer','admin'))))
with check(lecturer_id=auth.uid() or (private.examguard_is_monitor(id) and exists(select 1 from public.examguard_monitors m where m.session_id=id and m.user_id=auth.uid() and m.monitor_role in ('lecturer','admin'))));

drop policy if exists examguard_monitors_select on public.examguard_monitors;
create policy examguard_monitors_select on public.examguard_monitors for select to authenticated
using(user_id=auth.uid() or private.examguard_is_monitor(session_id));
drop policy if exists examguard_monitors_manage on public.examguard_monitors;
create policy examguard_monitors_manage on public.examguard_monitors for all to authenticated
using(exists(select 1 from public.examguard_sessions s where s.id=session_id and s.lecturer_id=auth.uid()))
with check(exists(select 1 from public.examguard_sessions s where s.id=session_id and s.lecturer_id=auth.uid()));

drop policy if exists examguard_roster_monitor_all on public.examguard_roster;
create policy examguard_roster_monitor_all on public.examguard_roster for all to authenticated
using(private.examguard_is_monitor(session_id)) with check(private.examguard_is_monitor(session_id));

drop policy if exists examguard_participants_select on public.examguard_participants;
create policy examguard_participants_select on public.examguard_participants for select to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id));
drop policy if exists examguard_participants_update on public.examguard_participants;
create policy examguard_participants_update on public.examguard_participants for update to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id))
with check(student_id=auth.uid() or private.examguard_is_monitor(session_id));

drop policy if exists examguard_questions_select on public.examguard_questions;
create policy examguard_questions_select on public.examguard_questions for select to authenticated
using(private.examguard_is_monitor(session_id) or private.examguard_is_participant(session_id));
drop policy if exists examguard_questions_manage on public.examguard_questions;
create policy examguard_questions_manage on public.examguard_questions for all to authenticated
using(private.examguard_is_monitor(session_id)) with check(private.examguard_is_monitor(session_id));

drop policy if exists examguard_question_views_select on public.examguard_question_views;
create policy examguard_question_views_select on public.examguard_question_views for select to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id));

drop policy if exists examguard_events_select on public.examguard_events;
create policy examguard_events_select on public.examguard_events for select to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id));
drop policy if exists examguard_events_archive_update on public.examguard_events;
create policy examguard_events_archive_update on public.examguard_events for update to authenticated
using(private.examguard_is_monitor(session_id)) with check(private.examguard_is_monitor(session_id));

drop policy if exists examguard_locations_select on public.examguard_locations;
create policy examguard_locations_select on public.examguard_locations for select to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id));

-- Prevent edits to event evidence; allow only monitor archive/restore transitions.
create or replace function public.examguard_guard_event_update()
returns trigger language plpgsql set search_path=public
as $$
begin
  if (to_jsonb(new)-array['activity_state','cleared_by','cleared_at','restored_by','restored_at'])
     is distinct from (to_jsonb(old)-array['activity_state','cleared_by','cleared_at','restored_by','restored_at']) then
    raise exception 'ExamGuard event evidence is immutable.';
  end if;
  if not private.examguard_is_monitor(old.session_id) then
    raise exception 'Only an assigned monitor can archive or restore activities.';
  end if;
  if old.activity_state='active' and new.activity_state='archived' then
    new.cleared_by=auth.uid(); new.cleared_at=now(); new.restored_by=null; new.restored_at=null;
  elsif old.activity_state='archived' and new.activity_state='active' then
    new.restored_by=auth.uid(); new.restored_at=now();
  else
    raise exception 'Invalid activity state transition.';
  end if;
  return new;
end;
$$;
drop trigger if exists examguard_guard_event_update on public.examguard_events;
create trigger examguard_guard_event_update before update on public.examguard_events
for each row execute function public.examguard_guard_event_update();

-- Roster-verified student join. Matrix/name cannot be self-invented for a session.
create or replace function public.examguard_join_session(p_session_code text,p_matrix_number text,p_full_name text,p_photo_path text default null,p_location_consent boolean default false)
returns uuid language plpgsql security definer set search_path=public,auth
as $$
declare s public.examguard_sessions%rowtype; r public.examguard_roster%rowtype; existing public.examguard_student_profiles%rowtype; participant_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in before joining an examination.'; end if;
  if p_photo_path is not null and p_photo_path not like ('profiles/'||auth.uid()::text||'/%') then raise exception 'Profile photo path must be in your own private profile folder.'; end if;
  select * into s from public.examguard_sessions where session_code=upper(trim(p_session_code)) and status='active' and now() between starts_at and coalesce(ends_at,'infinity'::timestamptz) limit 1;
  if not found then raise exception 'Session code is invalid or the examination is not active.'; end if;
  select * into r from public.examguard_roster where session_id=s.id and upper(trim(matrix_number))=upper(trim(p_matrix_number)) and upper(trim(full_name))=upper(trim(p_full_name)) limit 1;
  if not found then raise exception 'Matrix number and full name do not match the lecturer uploaded class roster.'; end if;
  select * into existing from public.examguard_student_profiles where user_id=auth.uid();
  if found and (upper(trim(existing.matrix_number))<>upper(trim(p_matrix_number)) or upper(trim(existing.full_name))<>upper(trim(p_full_name))) then
    raise exception 'Your verified student identity cannot be changed through session join.';
  end if;
  insert into public.examguard_student_profiles(user_id,matrix_number,full_name,photo_path,institution)
  values(auth.uid(),trim(p_matrix_number),trim(p_full_name),p_photo_path,s.institution)
  on conflict(user_id) do update set photo_path=coalesce(excluded.photo_path,examguard_student_profiles.photo_path),updated_at=now();
  insert into public.examguard_participants(session_id,student_id,matrix_number,full_name,photo_path,location_consent_at,status)
  values(s.id,auth.uid(),trim(p_matrix_number),trim(p_full_name),p_photo_path,case when p_location_consent and s.location_enabled then now() else null end,'joined')
  on conflict(session_id,student_id) do update set last_seen_at=now(),photo_path=coalesce(excluded.photo_path,examguard_participants.photo_path)
  returning id into participant_id;
  return participant_id;
end;
$$;
revoke all on function public.examguard_join_session(text,text,text,text,boolean) from public,anon;
grant execute on function public.examguard_join_session(text,text,text,text,boolean) to authenticated;

-- Event writer only accepts events for the signed-in participant in a live session.
create or replace function public.examguard_record_event(p_session_id uuid,p_event_type text,p_event_result text default 'observed',p_source_app text default null,p_source_url text default null,p_content_type text default null,p_evidence jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path=public,auth
as $$
declare event_id bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if not exists(select 1 from public.examguard_sessions s join public.examguard_participants p on p.session_id=s.id
    where s.id=p_session_id and s.status='active' and p.student_id=auth.uid()) then
    raise exception 'You are not an active participant in this examination.';
  end if;
  insert into public.examguard_events(session_id,student_id,event_type,event_result,source_app,source_url,content_type,evidence)
  values(p_session_id,auth.uid(),left(p_event_type,80),p_event_result,p_source_app,p_source_url,p_content_type,coalesce(p_evidence,'{}'::jsonb))
  returning id into event_id;
  update public.examguard_participants set last_seen_at=now(),status='active' where session_id=p_session_id and student_id=auth.uid();
  return event_id;
end;
$$;
revoke all on function public.examguard_record_event(uuid,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.examguard_record_event(uuid,text,text,text,text,text,jsonb) to authenticated;

create or replace function public.examguard_record_question_view(p_question_id uuid)
returns integer language plpgsql security definer set search_path=public,auth
as $$
declare q public.examguard_questions%rowtype; total integer;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select * into q from public.examguard_questions where id=p_question_id;
  if not found or not exists(select 1 from public.examguard_sessions s join public.examguard_participants p on p.session_id=s.id
    where s.id=q.session_id and s.status='active' and p.student_id=auth.uid()) then
    raise exception 'Question is unavailable for this participant.';
  end if;
  insert into public.examguard_question_views(session_id,question_id,student_id)
  values(q.session_id,q.id,auth.uid())
  on conflict(question_id,student_id) do update set open_count=examguard_question_views.open_count+1,last_opened_at=now()
  returning open_count into total;
  insert into public.examguard_events(session_id,student_id,event_type,event_result,evidence)
  values(q.session_id,auth.uid(),'question_opened','observed',jsonb_build_object('question_id',q.id,'question_number',q.question_number,'open_count',total));
  return total;
end;
$$;
revoke all on function public.examguard_record_question_view(uuid) from public,anon;
grant execute on function public.examguard_record_question_view(uuid) to authenticated;

create or replace function public.examguard_set_location_consent(p_session_id uuid,p_consent boolean)
returns timestamptz language plpgsql security definer set search_path=public,auth
as $$
declare consent_time timestamptz;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if p_consent then
    update public.examguard_participants p set location_consent_at=now()
    from public.examguard_sessions s
    where p.session_id=p_session_id and p.student_id=auth.uid() and s.id=p.session_id and s.status='active' and s.location_enabled=true
    returning p.location_consent_at into consent_time;
    if consent_time is null then raise exception 'Location monitoring is not enabled for this active session.'; end if;
  else
    update public.examguard_participants set location_consent_at=null
    where session_id=p_session_id and student_id=auth.uid();
    consent_time:=null;
  end if;
  return consent_time;
end;
$$;
revoke all on function public.examguard_set_location_consent(uuid,boolean) from public,anon;
grant execute on function public.examguard_set_location_consent(uuid,boolean) to authenticated;

create or replace function public.examguard_record_location(p_session_id uuid,p_latitude double precision,p_longitude double precision,p_accuracy_m double precision default null)
returns bigint language plpgsql security definer set search_path=public,auth
as $$
declare location_id bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if not exists(select 1 from public.examguard_sessions s join public.examguard_participants p on p.session_id=s.id
    where s.id=p_session_id and s.status='active' and s.location_enabled=true and p.student_id=auth.uid() and p.location_consent_at is not null) then
    raise exception 'Active, session-specific location consent is required.';
  end if;
  insert into public.examguard_locations(session_id,student_id,latitude,longitude,accuracy_m,consented_at)
  select p_session_id,auth.uid(),p_latitude,p_longitude,p_accuracy_m,p.location_consent_at
  from public.examguard_participants p where p.session_id=p_session_id and p.student_id=auth.uid()
  returning id into location_id;
  return location_id;
end;
$$;
revoke all on function public.examguard_record_location(uuid,double precision,double precision,double precision) from public,anon;
grant execute on function public.examguard_record_location(uuid,double precision,double precision,double precision) to authenticated;

-- Storage bucket is private; access is scoped to the student and assigned monitors.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('examguard-private','examguard-private',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists examguard_storage_profile_insert on storage.objects;
create policy examguard_storage_profile_insert on storage.objects for insert to authenticated
with check(bucket_id='examguard-private' and split_part(name,'/',1)='profiles' and split_part(name,'/',2)=auth.uid()::text);
drop policy if exists examguard_storage_profile_select on storage.objects;
create policy examguard_storage_profile_select on storage.objects for select to authenticated
using(bucket_id='examguard-private' and split_part(name,'/',1)='profiles' and (
 split_part(name,'/',2)=auth.uid()::text or exists(
  select 1 from public.examguard_participants p
  where p.student_id::text=split_part(storage.objects.name,'/',2) and private.examguard_is_monitor(p.session_id)
 )
));
drop policy if exists examguard_storage_evidence_insert on storage.objects;
create policy examguard_storage_evidence_insert on storage.objects for insert to authenticated
with check(bucket_id='examguard-private' and split_part(name,'/',1)='evidence'
 and exists(select 1 from public.examguard_participants p where p.session_id::text=split_part(storage.objects.name,'/',2)
 and p.student_id::text=split_part(storage.objects.name,'/',3) and p.student_id=auth.uid()));
drop policy if exists examguard_storage_evidence_select on storage.objects;
create policy examguard_storage_evidence_select on storage.objects for select to authenticated
using(bucket_id='examguard-private' and split_part(name,'/',1)='evidence'
 and (split_part(storage.objects.name,'/',3)=auth.uid()::text or private.examguard_is_monitor(nullif(split_part(storage.objects.name,'/',2),'')::uuid)));

-- Table privileges are deliberately narrow; events and location writes use validated RPCs.
grant select,insert,update on public.examguard_student_profiles to authenticated;
grant select,insert,update on public.examguard_sessions to authenticated;
grant select,insert,update,delete on public.examguard_monitors to authenticated;
grant select,insert,delete on public.examguard_roster to authenticated;
grant select on public.examguard_participants to authenticated;
grant select,insert,update,delete on public.examguard_questions to authenticated;
grant select on public.examguard_question_views to authenticated;
grant select,update(activity_state) on public.examguard_events to authenticated;
grant select on public.examguard_locations to authenticated;
grant usage,select on sequence public.examguard_roster_id_seq to authenticated;
grant usage,select on sequence public.examguard_question_views_id_seq to authenticated;
grant usage,select on sequence public.examguard_events_id_seq to authenticated;
grant usage,select on sequence public.examguard_locations_id_seq to authenticated;
revoke insert,update,delete on public.examguard_events from authenticated;
revoke insert,update,delete on public.examguard_locations from authenticated;
