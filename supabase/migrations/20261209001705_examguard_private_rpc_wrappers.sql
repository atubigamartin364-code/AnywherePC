-- Move privileged RPC implementations to the non-exposed private schema.
alter function public.examguard_join_session(text,text,text,text,boolean) set schema private;
alter function public.examguard_record_event(uuid,text,text,text,text,text,jsonb) set schema private;
alter function public.examguard_record_question_view(uuid) set schema private;
alter function public.examguard_set_location_consent(uuid,boolean) set schema private;
alter function public.examguard_record_location(uuid,double precision,double precision,double precision) set schema private;

revoke all on function private.examguard_join_session(text,text,text,text,boolean) from public,anon;
revoke all on function private.examguard_record_event(uuid,text,text,text,text,text,jsonb) from public,anon;
revoke all on function private.examguard_record_question_view(uuid) from public,anon;
revoke all on function private.examguard_set_location_consent(uuid,boolean) from public,anon;
revoke all on function private.examguard_record_location(uuid,double precision,double precision,double precision) from public,anon;
grant execute on function private.examguard_join_session(text,text,text,text,boolean) to authenticated;
grant execute on function private.examguard_record_event(uuid,text,text,text,text,text,jsonb) to authenticated;
grant execute on function private.examguard_record_question_view(uuid) to authenticated;
grant execute on function private.examguard_set_location_consent(uuid,boolean) to authenticated;
grant execute on function private.examguard_record_location(uuid,double precision,double precision,double precision) to authenticated;

create or replace function public.examguard_join_session(p_session_code text,p_matrix_number text,p_full_name text,p_photo_path text default null,p_location_consent boolean default false)
returns uuid language sql security invoker set search_path=pg_catalog,private
as $$ select private.examguard_join_session(p_session_code,p_matrix_number,p_full_name,p_photo_path,p_location_consent); $$;
create or replace function public.examguard_record_event(p_session_id uuid,p_event_type text,p_event_result text default 'observed',p_source_app text default null,p_source_url text default null,p_content_type text default null,p_evidence jsonb default '{}'::jsonb)
returns bigint language sql security invoker set search_path=pg_catalog,private
as $$ select private.examguard_record_event(p_session_id,p_event_type,p_event_result,p_source_app,p_source_url,p_content_type,p_evidence); $$;
create or replace function public.examguard_record_question_view(p_question_id uuid)
returns integer language sql security invoker set search_path=pg_catalog,private
as $$ select private.examguard_record_question_view(p_question_id); $$;
create or replace function public.examguard_set_location_consent(p_session_id uuid,p_consent boolean)
returns timestamptz language sql security invoker set search_path=pg_catalog,private
as $$ select private.examguard_set_location_consent(p_session_id,p_consent); $$;
create or replace function public.examguard_record_location(p_session_id uuid,p_latitude double precision,p_longitude double precision,p_accuracy_m double precision default null)
returns bigint language sql security invoker set search_path=pg_catalog,private
as $$ select private.examguard_record_location(p_session_id,p_latitude,p_longitude,p_accuracy_m); $$;

revoke all on function public.examguard_join_session(text,text,text,text,boolean) from public,anon;
revoke all on function public.examguard_record_event(uuid,text,text,text,text,text,jsonb) from public,anon;
revoke all on function public.examguard_record_question_view(uuid) from public,anon;
revoke all on function public.examguard_set_location_consent(uuid,boolean) from public,anon;
revoke all on function public.examguard_record_location(uuid,double precision,double precision,double precision) from public,anon;
grant execute on function public.examguard_join_session(text,text,text,text,boolean) to authenticated;
grant execute on function public.examguard_record_event(uuid,text,text,text,text,text,jsonb) to authenticated;
grant execute on function public.examguard_record_question_view(uuid) to authenticated;
grant execute on function public.examguard_set_location_consent(uuid,boolean) to authenticated;
grant execute on function public.examguard_record_location(uuid,double precision,double precision,double precision) to authenticated;
