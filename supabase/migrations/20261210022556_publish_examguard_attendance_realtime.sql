do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_catalog.pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'examguard_attendance'
     ) then
    alter publication supabase_realtime add table public.examguard_attendance;
  end if;
end $$;
