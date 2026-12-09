-- ExamGuard written answers, lecturer marking and live projection support.
alter table public.examguard_questions
  add column if not exists max_marks numeric(8,2) not null default 10
  check (max_marks >= 0 and max_marks <= 100000);

create table if not exists public.examguard_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  question_id uuid not null references public.examguard_questions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  answer_text text not null default '',
  answer_status text not null default 'draft' check(answer_status in ('draft','submitted')),
  last_saved_at timestamptz not null default now(),
  submitted_at timestamptz,
  marks_awarded numeric(8,2),
  feedback text,
  marked_by uuid references auth.users(id),
  marked_at timestamptz,
  unique(question_id,student_id),
  check(marks_awarded is null or marks_awarded >= 0)
);
create index if not exists examguard_answers_session_question_idx
on public.examguard_answers(session_id,question_id,answer_status,last_saved_at desc);
create index if not exists examguard_answers_student_idx
on public.examguard_answers(session_id,student_id);

alter table public.examguard_answers enable row level security;
drop policy if exists examguard_answers_select on public.examguard_answers;
create policy examguard_answers_select on public.examguard_answers
for select to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id));

drop policy if exists examguard_answers_student_insert on public.examguard_answers;
create policy examguard_answers_student_insert on public.examguard_answers
for insert to authenticated
with check(student_id=auth.uid() and exists(
  select 1 from public.examguard_participants p
  join public.examguard_sessions s on s.id=p.session_id
  where p.session_id=examguard_answers.session_id and p.student_id=auth.uid() and s.status='active'
));

drop policy if exists examguard_answers_update on public.examguard_answers;
create policy examguard_answers_update on public.examguard_answers
for update to authenticated
using(student_id=auth.uid() or private.examguard_is_monitor(session_id))
with check(student_id=auth.uid() or private.examguard_is_monitor(session_id));

create or replace function public.examguard_guard_answer_write()
returns trigger language plpgsql set search_path=pg_catalog,public
as $$
declare q_max numeric(8,2); monitor_ok boolean;
begin
  select q.max_marks into q_max from public.examguard_questions q
  where q.id=new.question_id and q.session_id=new.session_id;
  if not found then raise exception 'Question does not belong to this examination.'; end if;
  monitor_ok := private.examguard_is_monitor(new.session_id);
  if not monitor_ok then
    if auth.uid() is null or new.student_id<>auth.uid() then raise exception 'You may only submit your own answer.'; end if;
    if not exists(select 1 from public.examguard_sessions es where es.id=new.session_id and es.status='active') then raise exception 'This examination is no longer accepting answer changes.'; end if;
    if tg_op='INSERT' then
      if new.marks_awarded is not null or new.feedback is not null or new.marked_by is not null or new.marked_at is not null then
        raise exception 'Students cannot assign marks or lecturer feedback.';
      end if;
    else
      if new.session_id is distinct from old.session_id or new.question_id is distinct from old.question_id or new.student_id is distinct from old.student_id then
        raise exception 'Answer ownership and question association cannot be changed.';
      end if;
      if new.marks_awarded is distinct from old.marks_awarded
        or new.feedback is distinct from old.feedback
        or new.marked_by is distinct from old.marked_by
        or new.marked_at is distinct from old.marked_at then
        raise exception 'Only an assigned lecturer or monitor can mark answers.';
      end if;
      if old.answer_status='submitted' and (new.answer_text is distinct from old.answer_text or new.answer_status is distinct from old.answer_status) then
        raise exception 'Submitted answers are locked. Ask the lecturer to reopen the answer if corrections are required.';
      end if;
    end if;
    new.submitted_at := case when new.answer_status='submitted' then coalesce(old.submitted_at,now()) else null end;
  else
    if new.marks_awarded is not null and (new.marks_awarded<0 or new.marks_awarded>q_max) then
      raise exception 'Marks awarded must be between zero and the question maximum.';
    end if;
    if new.marks_awarded is not null then new.marked_by:=auth.uid();new.marked_at:=now();end if;
  end if;
  new.last_saved_at:=now();
  return new;
end;
$$;
revoke all on function public.examguard_guard_answer_write() from public,anon,authenticated;
drop trigger if exists examguard_guard_answer_write on public.examguard_answers;
create trigger examguard_guard_answer_write before insert or update on public.examguard_answers
for each row execute function public.examguard_guard_answer_write();

grant select,insert,update on public.examguard_answers to authenticated;

do $examguard_pub$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_answers') then
    alter publication supabase_realtime add table public.examguard_answers;
  end if;
end;
$examguard_pub$;
