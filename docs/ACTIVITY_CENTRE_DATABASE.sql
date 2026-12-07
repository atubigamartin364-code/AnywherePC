-- AnywherePC Activity Centre additive schema.
-- Applied to Supabase project eaacprilevlxphhipldr on 2026-12-07.
-- User-selected categories default to OFF. All access is owner-scoped by RLS.

create table if not exists public.device_activity_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.device_records(id) on delete cascade,
  category text not null check (category in ('app_usage','web_history','screen_time','continue_anywhere','account_security','file_activity','media_activity','call_metadata','notification_activity','screen_sessions','location_history')),
  enabled boolean not null default false,
  consent_version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id, category)
);

create table if not exists public.device_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.device_records(id) on delete cascade,
  category text not null check (category in ('app_usage','web_history','screen_time','continue_anywhere','account_security','file_activity','media_activity','call_metadata','notification_activity','screen_sessions','location_history')),
  event_type text not null,
  app_package text,
  app_name text,
  resource_title text,
  resource_url text,
  started_at timestamptz,
  ended_at timestamptz,
  duration_ms bigint check (duration_ms is null or duration_ms >= 0),
  source text not null default 'user_enabled_device_agent',
  idempotency_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, device_id, idempotency_key)
);

create index if not exists device_activity_events_user_time_idx on public.device_activity_events(user_id, created_at desc);
create index if not exists device_activity_events_device_time_idx on public.device_activity_events(device_id, started_at desc);

alter table public.device_activity_preferences enable row level security;
alter table public.device_activity_events enable row level security;

drop policy if exists "activity_preferences_owner_all" on public.device_activity_preferences;
create policy "activity_preferences_owner_all" on public.device_activity_preferences
for all to authenticated using ((select auth.uid()) = user_id and exists (select 1 from public.device_records d where d.id=device_id and d.user_id=(select auth.uid())))
with check ((select auth.uid()) = user_id and exists (select 1 from public.device_records d where d.id=device_id and d.user_id=(select auth.uid())));

drop policy if exists "activity_events_owner_select" on public.device_activity_events;
create policy "activity_events_owner_select" on public.device_activity_events
for select to authenticated using ((select auth.uid()) = user_id and exists (select 1 from public.device_records d where d.id=device_id and d.user_id=(select auth.uid())));

drop policy if exists "activity_events_owner_insert" on public.device_activity_events;
create policy "activity_events_owner_insert" on public.device_activity_events
for insert to authenticated with check ((select auth.uid()) = user_id and exists (select 1 from public.device_records d where d.id=device_id and d.user_id=(select auth.uid())));

drop policy if exists "activity_events_owner_delete" on public.device_activity_events;
create policy "activity_events_owner_delete" on public.device_activity_events
for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.device_activity_preferences to authenticated;
grant select, insert, delete on public.device_activity_events to authenticated;
