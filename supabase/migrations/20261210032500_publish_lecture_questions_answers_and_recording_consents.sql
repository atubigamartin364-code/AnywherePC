begin;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lecture_recording_consents') then
    alter publication supabase_realtime add table public.lecture_recording_consents;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lecture_questions') then
    alter publication supabase_realtime add table public.lecture_questions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lecture_answers') then
    alter publication supabase_realtime add table public.lecture_answers;
  end if;
end $$;
commit;