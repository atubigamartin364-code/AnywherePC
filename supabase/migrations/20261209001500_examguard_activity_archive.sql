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

-- Only an authorised session monitor may change archive metadata.
drop policy if exists examguard_events_update_archive on public.examguard_events;
create policy examguard_events_update_archive
  on public.examguard_events for update to authenticated
  using (
    exists (
      select 1 from public.examguard_sessions s
      where s.id = session_id and s.lecturer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.examguard_monitors m
      where m.session_id = session_id and m.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.examguard_sessions s
      where s.id = session_id and s.lecturer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.examguard_monitors m
      where m.session_id = session_id and m.user_id = (select auth.uid())
    )
  );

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

  if not (
    exists (
      select 1 from public.examguard_sessions s
      where s.id = old.session_id and s.lecturer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.examguard_monitors m
      where m.session_id = old.session_id and m.user_id = (select auth.uid())
    )
  ) then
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
