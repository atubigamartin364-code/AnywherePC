create or replace function public.examguard_process_sessions()
returns integer language plpgsql security definer set search_path=pg_catalog,public
as $$
declare s record; person record; affected integer:=0;
begin
  update public.examguard_sessions set status='active'
    where status='draft' and starts_at<=now() and ends_at>now();
  for s in
    select id from public.examguard_sessions
    where finalized_at is null
      and ((status in ('draft','active','paused') and ends_at<=now()) or status='ended')
  loop
    update public.examguard_sessions set status='ended' where id=s.id;
    insert into public.examguard_answers(session_id,question_id,student_id,answer_text,answer_status,submitted_at)
    select s.id,q.id,part.student_id,'','submitted',now()
    from public.examguard_participants part cross join public.examguard_questions q
    where part.session_id=s.id and q.session_id=s.id
      and not exists(select 1 from public.examguard_answers a where a.session_id=s.id and a.question_id=q.id and a.student_id=part.student_id)
    on conflict(question_id,student_id) do nothing;
    update public.examguard_answers a
      set answer_status='submitted',
          submitted_at=coalesce(a.submitted_at,now()),
          marks_awarded=case when q.auto_mark and a.marks_awarded is null then
            case when exists(select 1 from jsonb_array_elements_text(q.accepted_answers) k(v)
                             where lower(btrim(k.v))=lower(btrim(a.answer_text))) then q.max_marks else 0 end
            else a.marks_awarded end,
          feedback=case when q.auto_mark and a.marks_awarded is null then coalesce(q.auto_feedback,
             case when exists(select 1 from jsonb_array_elements_text(q.accepted_answers) k(v)
                              where lower(btrim(k.v))=lower(btrim(a.answer_text))) then 'Correct answer.' else 'Answer did not match the lecturer answer key.' end)
             else a.feedback end,
          marked_at=case when q.auto_mark and a.marks_awarded is null then now() else a.marked_at end
    from public.examguard_questions q
    where a.session_id=s.id and q.id=a.question_id
      and (a.answer_status='draft' or (q.auto_mark and a.marks_awarded is null));
    for person in select student_id from public.examguard_participants where session_id=s.id loop
      perform public.examguard_refresh_result(s.id,person.student_id);
    end loop;
    update public.examguard_sessions set finalized_at=now() where id=s.id;
    affected:=affected+1;
  end loop;
  return affected;
end;
$$;
revoke all on function public.examguard_process_sessions() from public,anon,authenticated;
