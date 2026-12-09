-- Expose answer keys only through a lecturer-verified RPC; never grant students column access.
create or replace function public.examguard_get_marking_key(p_session_id uuid)
returns table(question_id uuid,question_number integer,max_marks numeric,auto_mark boolean,accepted_answers jsonb)
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
begin
  if auth.uid() is null or not private.examguard_is_monitor(p_session_id) then
    raise exception 'Only an assigned lecturer or monitor can access this marking key.';
  end if;
  return query
    select q.id,q.question_number,q.max_marks,q.auto_mark,q.accepted_answers
    from public.examguard_questions q
    where q.session_id=p_session_id
    order by q.question_number;
end;
$$;
revoke all on function public.examguard_get_marking_key(uuid) from public,anon;
grant execute on function public.examguard_get_marking_key(uuid) to authenticated;
