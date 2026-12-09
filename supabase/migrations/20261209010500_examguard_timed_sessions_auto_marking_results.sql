-- ExamGuard timed sessions, automatic answer-key marking and student result portal.
alter table public.examguard_sessions
  alter column ends_at set default (now() + interval '1 hour');
update public.examguard_sessions set ends_at=coalesce(ends_at,starts_at+interval '1 hour');
alter table public.examguard_sessions alter column ends_at set not null;
alter table public.examguard_sessions drop constraint if exists examguard_session_duration_range;
alter table public.examguard_sessions add constraint examguard_session_duration_range
  check (ends_at >= starts_at + interval '5 seconds' and ends_at <= starts_at + interval '73 hours');

alter table public.examguard_questions
  add column if not exists auto_mark boolean not null default false,
  add column if not exists accepted_answers jsonb not null default '[]'::jsonb,
  add column if not exists auto_feedback text;
alter table public.examguard_questions drop constraint if exists examguard_question_answer_key_valid;
alter table public.examguard_questions add constraint examguard_question_answer_key_valid
  check (jsonb_typeof(accepted_answers)='array' and (not auto_mark or jsonb_array_length(accepted_answers)>0));

create table if not exists public.examguard_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  total_awarded numeric(10,2) not null default 0 check(total_awarded>=0),
  total_possible numeric(10,2) not null default 0 check(total_possible>=0),
  result_status text not null default 'provisional' check(result_status in ('provisional','final')),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(session_id,student_id)
);
create index if not exists examguard_results_student_idx on public.examguard_results(student_id,published_at desc);
alter table public.examguard_results enable row level security;
drop policy if exists examguard_results_student_read on public.examguard_results;
create policy examguard_results_student_read on public.examguard_results
for select to authenticated using(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)));
grant select on public.examguard_results to authenticated;

create or replace function public.examguard_guard_answer_write()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private,auth
as $$
declare q_max numeric(8,2); monitor_ok boolean; server_job boolean;
begin
  select q.max_marks into q_max from public.examguard_questions q
  where q.id=new.question_id and q.session_id=new.session_id;
  if not found then raise exception 'Question does not belong to this examination.'; end if;
  server_job := current_user in ('postgres','service_role');
  monitor_ok := private.examguard_is_monitor(new.session_id);
  if server_job then
    if new.marks_awarded is not null and (new.marks_awarded<0 or new.marks_awarded>q_max) then raise exception 'Marks awarded must be between zero and the question maximum.'; end if;
    new.last_saved_at:=now();
    if new.answer_status='submitted' then new.submitted_at:=coalesce(new.submitted_at,now()); end if;
    return new;
  elsif not monitor_ok then
    if auth.uid() is null or new.student_id<>auth.uid() then raise exception 'You may only submit your own answer.'; end if;
    if not exists(select 1 from public.examguard_sessions es where es.id=new.session_id and es.status='active' and now() between es.starts_at and es.ends_at) then raise exception 'This examination is not accepting answer changes.'; end if;
    if tg_op='INSERT' then
      if new.marks_awarded is not null or new.feedback is not null or new.marked_by is not null or new.marked_at is not null then raise exception 'Students cannot assign marks or lecturer feedback.'; end if;
    else
      if new.session_id is distinct from old.session_id or new.question_id is distinct from old.question_id or new.student_id is distinct from old.student_id then raise exception 'Answer ownership and question association cannot be changed.'; end if;
      if new.marks_awarded is distinct from old.marks_awarded or new.feedback is distinct from old.feedback or new.marked_by is distinct from old.marked_by or new.marked_at is distinct from old.marked_at then raise exception 'Only an assigned lecturer or monitor can mark answers.'; end if;
      if old.answer_status='submitted' and (new.answer_text is distinct from old.answer_text or new.answer_status is distinct from old.answer_status) then raise exception 'Submitted answers are locked.'; end if;
    end if;
    new.submitted_at:=case when new.answer_status='submitted' then coalesce(old.submitted_at,now()) else null end;
  else
    if new.marks_awarded is not null and (new.marks_awarded<0 or new.marks_awarded>q_max) then raise exception 'Marks awarded must be between zero and the question maximum.'; end if;
    if new.marks_awarded is not null then new.marked_by:=auth.uid();new.marked_at:=now(); end if;
  end if;
  new.last_saved_at:=now();return new;
end;
$$;

create or replace function public.examguard_refresh_result(p_session_id uuid,p_student_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public
as $$
declare earned numeric(10,2); possible numeric(10,2); all_marked boolean; q_count integer;
begin
  select coalesce(sum(coalesce(a.marks_awarded,0)),0),coalesce(sum(q.max_marks),0),coalesce(bool_and(a.marks_awarded is not null),false),count(*)
    into earned,possible,all_marked,q_count
  from public.examguard_questions q
  left join public.examguard_answers a on a.question_id=q.id and a.student_id=p_student_id and a.session_id=p_session_id
  where q.session_id=p_session_id;
  insert into public.examguard_results(session_id,student_id,total_awarded,total_possible,result_status,published_at,updated_at)
  values(p_session_id,p_student_id,earned,possible,case when q_count>0 and all_marked then 'final' else 'provisional' end,now(),now())
  on conflict(session_id,student_id) do update set total_awarded=excluded.total_awarded,total_possible=excluded.total_possible,result_status=excluded.result_status,updated_at=now();
end;
$$;
revoke all on function public.examguard_refresh_result(uuid,uuid) from public,anon,authenticated;

create or replace function public.examguard_answer_result_refresh_trigger()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$ begin perform public.examguard_refresh_result(new.session_id,new.student_id);return new;end; $$;
revoke all on function public.examguard_answer_result_refresh_trigger() from public,anon,authenticated;
drop trigger if exists examguard_answer_result_refresh on public.examguard_answers;
create trigger examguard_answer_result_refresh after insert or update of marks_awarded,feedback,answer_status on public.examguard_answers
for each row execute function public.examguard_answer_result_refresh_trigger();

create or replace function public.examguard_process_sessions()
returns integer language plpgsql security definer set search_path=pg_catalog,public
as $$
declare s record; p record; affected integer:=0;
begin
  update public.examguard_sessions set status='active' where status='draft' and starts_at<=now() and ends_at>now();
  for s in select id from public.examguard_sessions where status in ('draft','active','paused') and ends_at<=now() loop
    update public.examguard_sessions set status='ended' where id=s.id;
    insert into public.examguard_answers(session_id,question_id,student_id,answer_text,answer_status,submitted_at)
    select s.id,q.id,p.student_id,'','submitted',now() from public.examguard_participants p cross join public.examguard_questions q
    where p.session_id=s.id and q.session_id=s.id and not exists(select 1 from public.examguard_answers a where a.session_id=s.id and a.question_id=q.id and a.student_id=p.student_id)
    on conflict(question_id,student_id) do nothing;
    update public.examguard_answers a set answer_status='submitted',submitted_at=coalesce(a.submitted_at,now()),
      marks_awarded=case when q.auto_mark then case when exists(select 1 from jsonb_array_elements_text(q.accepted_answers) k(v) where lower(btrim(k.v))=lower(btrim(a.answer_text))) then q.max_marks else 0 end else a.marks_awarded end,
      feedback=case when q.auto_mark then coalesce(q.auto_feedback,'Automatically marked using lecturer answer key.') else a.feedback end,
      marked_at=case when q.auto_mark then now() else a.marked_at end
    from public.examguard_questions q where a.session_id=s.id and q.id=a.question_id and a.answer_status='draft';
    for p in select student_id from public.examguard_participants where session_id=s.id loop perform public.examguard_refresh_result(s.id,p.student_id);end loop;
    affected:=affected+1;
  end loop;return affected;
end;
$$;
revoke all on function public.examguard_process_sessions() from public,anon,authenticated;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_results') then
  alter publication supabase_realtime add table public.examguard_results;
 end if;
end $$;
