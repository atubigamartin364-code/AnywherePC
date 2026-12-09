-- ExamGuard activity clearing: archive alerts without deleting original evidence.
alter table public.examguard_events
  add column if not exists activity_state text not null default 'active'
    check (activity_state in ('active','archived')),
  add column if not exists cleared_by uuid references auth.users(id),
  add column if not exists cleared_at timestamptz,
  add column if not exists restored_by uuid references auth.users(id),
  add column if not exists restored_at timestamptz;

create index if not exists examguard_events_session_state_time_idx
  on public.examguard_events(session_id, activity_state, occurred_at desc);

-- Use non-exposed SECURITY DEFINER predicates to avoid RLS policy recursion.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.examguard_is_monitor(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $
  select exists (
    select 1 from public.examguard_sessions s
    where s.id = p_session_id and s.lecturer_id = (select auth.uid())
  ) or exists (
    select 1 from public.examguard_monitors m
    where m.session_id = p_session_id and m.user_id = (select auth.uid())
  );
$;
revoke all on function private.examguard_is_monitor(uuid) from public;
grant execute on function private.examguard_is_monitor(uuid) to authenticated;

drop policy if exists examguard_sessions_select on public.examguard_sessions;
create policy examguard_sessions_select on public.examguard_sessions
for select to authenticated
using (lecturer_id = (select auth.uid()) or private.examguard_is_monitor(id));

drop policy if exists examguard_monitors_select on public.examguard_monitors;
create policy examguard_monitors_select on public.examguard_monitors
for select to authenticated
using (user_id = (select auth.uid()) or private.examguard_is_monitor(session_id));

drop policy if exists examguard_participants_select on public.examguard_participants;
create policy examguard_participants_select on public.examguard_participants
for select to authenticated
using (student_id = (select auth.uid()) or private.examguard_is_monitor(session_id));

drop policy if exists examguard_student_profile_select on public.examguard_student_profiles;
drop policy if exists examguard_profile_select on public.examguard_student_profiles;
create policy examguard_profile_select on public.examguard_student_profiles
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.examguard_participants p
    where p.student_id = examguard_student_profiles.user_id
      and private.examguard_is_monitor(p.session_id)
  )
);

drop policy if exists examguard_events_select on public.examguard_events;
create policy examguard_events_select on public.examguard_events
for select to authenticated
using (student_id = (select auth.uid()) or private.examguard_is_monitor(session_id));

-- Only an authorised session monitor may change archive metadata.
drop policy if exists examguard_events_update_archive on public.examguard_events;
create policy examguard_events_update_archive
  on public.examguard_events for update to authenticated
  using (private.examguard_is_monitor(session_id))
  with check (private.examguard_is_monitor(session_id));

-- Keep event evidence immutable; only archive/restore metadata may change.
create or replace function public.examguard_guard_event_archive_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (to_jsonb(new) - array['activity_state','cleared_by','cleared_at','restored_by','restored_at'])
     is distinct from
     (to_jsonb(old) - array['activity_state','cleared_by','cleared_at','restored_by','restored_at']) then
    raise exception 'ExamGuard evidence is immutable; only activity archive state can be changed.';
  end if;

  if not private.examguard_is_monitor(old.session_id) then
    raise exception 'Only an assigned examination monitor can clear or restore activities.';
  end if;

  if old.activity_state = 'active' and new.activity_state = 'archived' then
    new.cleared_by := (select auth.uid());
    new.cleared_at := now();
    new.restored_by := null;
    new.restored_at := null;
  elsif old.activity_state = 'archived' and new.activity_state = 'active' then
    new.restored_by := (select auth.uid());
    new.restored_at := now();
  else
    raise exception 'Invalid ExamGuard activity state transition.';
  end if;
  return new;
end;
$$;

drop trigger if exists examguard_guard_event_archive_update on public.examguard_events;
create trigger examguard_guard_event_archive_update
before update on public.examguard_events
for each row execute function public.examguard_guard_event_archive_update();

grant update (activity_state) on public.examguard_events to authenticated;
