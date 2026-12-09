create or replace function public.examguard_refresh_result(p_session_id uuid,p_student_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public
as $$
declare earned numeric(10,2); possible numeric(10,2); all_marked boolean; q_count integer;
begin
  if not exists(select 1 from public.examguard_sessions s where s.id=p_session_id and s.status='ended') then return; end if;
  select coalesce(sum(coalesce(a.marks_awarded,0)),0),coalesce(sum(q.max_marks),0),
         coalesce(bool_and(a.marks_awarded is not null),false),count(*)
    into earned,possible,all_marked,q_count
  from public.examguard_questions q
  left join public.examguard_answers a on a.question_id=q.id and a.student_id=p_student_id and a.session_id=p_session_id
  where q.session_id=p_session_id;
  insert into public.examguard_results(session_id,student_id,total_awarded,total_possible,result_status,published_at,updated_at)
  values(p_session_id,p_student_id,earned,possible,case when q_count>0 and all_marked then 'final' else 'provisional' end,now(),now())
  on conflict(session_id,student_id) do update set total_awarded=excluded.total_awarded,total_possible=excluded.total_possible,
    result_status=excluded.result_status,updated_at=now();
end;
$$;
revoke all on function public.examguard_refresh_result(uuid,uuid) from public,anon,authenticated;
