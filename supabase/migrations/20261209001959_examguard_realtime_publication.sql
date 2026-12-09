do $examguard_pub$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_events') then
    alter publication supabase_realtime add table public.examguard_events;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_participants') then
    alter publication supabase_realtime add table public.examguard_participants;
  end if;
end;
$examguard_pub$;