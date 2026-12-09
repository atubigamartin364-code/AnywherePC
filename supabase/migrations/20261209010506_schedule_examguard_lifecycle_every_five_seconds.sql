create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
do $$
declare old_job bigint;
begin
 select jobid into old_job from cron.job where jobname='examguard-session-lifecycle';
 if old_job is not null then perform cron.unschedule(old_job);end if;
 perform cron.schedule('examguard-session-lifecycle','5 seconds','select public.examguard_process_sessions();');
end $$;
