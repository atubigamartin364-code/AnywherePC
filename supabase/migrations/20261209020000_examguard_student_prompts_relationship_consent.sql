-- ExamGuard student assistance prompts, reusable question suggestions and encouragement.
create table if not exists public.examguard_student_requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  prompt_key text not null check (prompt_key in ('go_out','take_item','give_item','ask_question','start_exam','submit_exam','need_guidance')),
  prompt_label text not null,
  custom_text text,
  status text not null default 'pending' check (status in ('pending','accepted','declined','answered')),
  lecturer_response text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists examguard_student_requests_session_created_idx on public.examguard_student_requests(session_id,created_at desc);
create index if not exists examguard_student_requests_student_created_idx on public.examguard_student_requests(student_id,created_at desc);
alter table public.examguard_student_requests enable row level security;
revoke all on public.examguard_student_requests from anon,authenticated;
grant select on public.examguard_student_requests to authenticated;
grant insert(session_id,student_id,prompt_key,prompt_label,custom_text) on public.examguard_student_requests to authenticated;
grant update(status,lecturer_response,reviewed_by,reviewed_at) on public.examguard_student_requests to authenticated;
drop policy if exists examguard_student_requests_read on public.examguard_student_requests;
create policy examguard_student_requests_read on public.examguard_student_requests for select to authenticated
using(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)));
drop policy if exists examguard_student_requests_submit on public.examguard_student_requests;
create policy examguard_student_requests_submit on public.examguard_student_requests for insert to authenticated
with check(student_id=(select auth.uid()) and (select private.examguard_is_participant(session_id))
 and exists(select 1 from public.examguard_sessions s where s.id=session_id and s.status in ('draft','active') and now()<s.ends_at)
 and status='pending' and reviewed_by is null and reviewed_at is null and lecturer_response is null
 and (prompt_key<>'ask_question' or nullif(btrim(custom_text),'') is not null));
drop policy if exists examguard_student_requests_review on public.examguard_student_requests;
create policy examguard_student_requests_review on public.examguard_student_requests for update to authenticated
using((select private.examguard_is_monitor(session_id)))
with check((select private.examguard_is_monitor(session_id)) and reviewed_by=(select auth.uid()) and reviewed_at is not null);

create table if not exists public.examguard_question_bank (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.examguard_sessions(id) on delete cascade,
  source_student_id uuid not null references auth.users(id) on delete cascade,
  source_request_id uuid not null unique references public.examguard_student_requests(id) on delete cascade,
  question_text text not null,
  review_status text not null default 'new' check(review_status in ('new','reviewed','added_to_bank')),
  created_at timestamptz not null default now()
);
create index if not exists examguard_question_bank_session_created_idx on public.examguard_question_bank(session_id,created_at desc);
alter table public.examguard_question_bank enable row level security;
revoke all on public.examguard_question_bank from anon,authenticated;
grant select on public.examguard_question_bank to authenticated;
drop policy if exists examguard_question_bank_monitor_read on public.examguard_question_bank;
create policy examguard_question_bank_monitor_read on public.examguard_question_bank for select to authenticated
using((select private.examguard_is_monitor(session_id)));

create or replace function public.examguard_extract_student_question()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
 if new.prompt_key='ask_question' and nullif(btrim(new.custom_text),'') is not null then
  insert into public.examguard_question_bank(session_id,source_student_id,source_request_id,question_text)
  values(new.session_id,new.student_id,new.id,btrim(new.custom_text))
  on conflict(source_request_id) do nothing;
 end if;
 return new;
end;
$$;
revoke all on function public.examguard_extract_student_question() from public,anon,authenticated;
drop trigger if exists examguard_extract_student_question on public.examguard_student_requests;
create trigger examguard_extract_student_question after insert on public.examguard_student_requests
for each row execute function public.examguard_extract_student_question();

create table if not exists public.examguard_student_messages (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.examguard_sessions(id) on delete cascade,
 student_id uuid not null references auth.users(id) on delete cascade,
 message_type text not null default 'encouragement' check(message_type in ('encouragement','lecturer_notice')),
 body text not null,
 created_at timestamptz not null default now(),
 read_at timestamptz,
 unique(session_id,student_id,message_type)
);
create index if not exists examguard_student_messages_student_idx on public.examguard_student_messages(student_id,created_at desc);
alter table public.examguard_student_messages enable row level security;
revoke all on public.examguard_student_messages from anon,authenticated;
grant select on public.examguard_student_messages to authenticated;
drop policy if exists examguard_student_messages_read on public.examguard_student_messages;
create policy examguard_student_messages_read on public.examguard_student_messages for select to authenticated
using(student_id=(select auth.uid()) or (select private.examguard_is_monitor(session_id)));

create or replace function public.examguard_send_completion_encouragement()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
 if old.finalized_at is null and new.finalized_at is not null then
  insert into public.examguard_student_messages(session_id,student_id,message_type,body)
  select new.id,p.student_id,'encouragement',
    'Well done for completing your examination! 🌟 Your effort matters. Keep learning, keep growing, and wishing you every success. 💚'
  from public.examguard_participants p where p.session_id=new.id
  on conflict(session_id,student_id,message_type) do nothing;
 end if;
 return new;
end;
$$;
revoke all on function public.examguard_send_completion_encouragement() from public,anon,authenticated;
drop trigger if exists examguard_completion_encouragement on public.examguard_sessions;
create trigger examguard_completion_encouragement after update of finalized_at on public.examguard_sessions
for each row execute function public.examguard_send_completion_encouragement();

alter table public.relationship_sharing_settings
 add column if not exists share_whatsapp_screen boolean not null default false,
 add column if not exists share_browser_screen boolean not null default false,
 add column if not exists allow_partner_screen_share boolean not null default false;

drop policy if exists relationship_activity_read on public.relationship_activity_events;
create policy relationship_activity_read on public.relationship_activity_events for select to authenticated
using(actor_id=(select auth.uid()) or exists(
 select 1 from public.relationship_connections c
 join public.relationship_sharing_settings s on s.connection_id=c.id and s.user_id=relationship_activity_events.actor_id
 where c.id=relationship_activity_events.connection_id and c.status='active'
 and (c.user_a=(select auth.uid()) or c.user_b=(select auth.uid()))
 and (s.duration_until is null or s.duration_until>now())
 and case relationship_activity_events.category
  when 'app_usage' then s.share_app_usage
  when 'chat' then s.share_chat_activity
  when 'audio' then s.share_audio_activity
  when 'video' then s.share_video_activity
  when 'audio_call' then s.share_call_activity
  when 'video_call' then s.share_call_activity
  when 'photo' then s.share_photos
  when 'file' then s.share_files
  when 'presence' then s.share_presence
  when 'whatsapp_screen' then s.share_whatsapp_screen
  when 'browser_screen' then s.share_browser_screen
  else false end
));

do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_student_requests') then alter publication supabase_realtime add table public.examguard_student_requests; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='examguard_student_messages') then alter publication supabase_realtime add table public.examguard_student_messages; end if;
 end if;
end $$;
