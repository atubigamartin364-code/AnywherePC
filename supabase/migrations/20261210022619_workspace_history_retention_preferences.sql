create table if not exists public.workspace_history_retention (
  user_id uuid primary key references auth.users(id) on delete cascade,
  retention_days integer not null default 7
    check (retention_days in (1,3,7,14,21,-1)),
  updated_at timestamptz not null default now()
);
alter table public.workspace_history_retention enable row level security;
drop policy if exists workspace_history_retention_owner_select on public.workspace_history_retention;
create policy workspace_history_retention_owner_select on public.workspace_history_retention
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists workspace_history_retention_owner_insert on public.workspace_history_retention;
create policy workspace_history_retention_owner_insert on public.workspace_history_retention
for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists workspace_history_retention_owner_update on public.workspace_history_retention;
create policy workspace_history_retention_owner_update on public.workspace_history_retention
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
grant select, insert, update on public.workspace_history_retention to authenticated;
