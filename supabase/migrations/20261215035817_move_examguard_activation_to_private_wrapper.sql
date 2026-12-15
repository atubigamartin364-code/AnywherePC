create or replace function private.examguard_activate_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'auth'
as $function$
declare
  v_session public.examguard_sessions%rowtype;
  v_roster_count integer;
  v_question_count integer;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Sign in before activating this assessment.';
  end if;
  select * into v_session from public.examguard_sessions where id=p_session_id for update;
  if not found then raise exception 'Assessment not found. Refresh the lecturer workspace.'; end if;
  if v_session.lecturer_id<>auth.uid() and not private.examguard_is_platform_admin() then
    raise exception 'You are not authorized to activate this assessment.';
  end if;
  if not private.examguard_is_platform_admin() and not exists(
    select 1 from public.lecturer_profiles lp
    where lp.user_id=auth.uid() and lp.status='approved'
  ) then
    raise exception 'Administrator approval is required before activating assessments.';
  end if;
  if v_session.status='ended' then
    raise exception 'This assessment has already ended. Create a new assessment to run it again.';
  end if;
  select count(*) into v_roster_count from public.examguard_roster where session_id=p_session_id;
  select count(*) into v_question_count from public.examguard_questions where session_id=p_session_id;
  update public.examguard_sessions set status='active',starts_at=v_now,
    ends_at=case when ends_at<=v_now+interval '5 seconds' then v_now+interval '1 hour' else ends_at end
  where id=p_session_id returning * into v_session;
  return jsonb_build_object('id',v_session.id,'status',v_session.status,'starts_at',v_session.starts_at,
    'ends_at',v_session.ends_at,'session_code',v_session.session_code,
    'roster_count',v_roster_count,'question_count',v_question_count);
end;
$function$;

revoke execute on function private.examguard_activate_session(uuid) from public, anon;
grant execute on function private.examguard_activate_session(uuid) to authenticated;

create or replace function public.examguard_activate_session(p_session_id uuid)
returns jsonb
language sql
security invoker
set search_path to ''
as $function$
  select private.examguard_activate_session(p_session_id);
$function$;

revoke execute on function public.examguard_activate_session(uuid) from public, anon;
grant execute on function public.examguard_activate_session(uuid) to authenticated;
