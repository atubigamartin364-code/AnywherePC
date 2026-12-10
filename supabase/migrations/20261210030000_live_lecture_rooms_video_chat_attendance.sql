-- Live classroom rooms, one-to-one WebRTC signalling, discussion and attendance.
begin;
create table if not exists public.lecture_rooms (
 id uuid primary key default gen_random_uuid(), lecturer_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(title) between 3 and 140), course_code text, room_code text not null unique,
 status text not null default 'scheduled' check(status in('scheduled','live','ended')),
 starts_at timestamptz not null default now(), ends_at timestamptz not null,
 attendance_grace_minutes integer not null default 10 check(attendance_grace_minutes between 0 and 180),
 attendance_max_points numeric(8,2) not null default 5 check(attendance_max_points between 0 and 10000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check(ends_at>starts_at)
);
create index if not exists lecture_rooms_lecturer_created_idx on public.lecture_rooms(lecturer_id,created_at desc);
create index if not exists lecture_rooms_code_status_idx on public.lecture_rooms(room_code,status);
create table if not exists public.lecture_participants (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.lecture_rooms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, display_name text not null, matrix_number text,
 role text not null default 'student' check(role in('lecturer','student')),
 attendance_status text not null default 'present' check(attendance_status in('present','late','absent','excused')),
 joined_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), left_at timestamptz,
 attendance_minutes numeric(10,2) not null default 0 check(attendance_minutes>=0),
 attendance_score numeric(8,2) not null default 0 check(attendance_score>=0), unique(room_id,user_id)
);
create index if not exists lecture_participants_room_joined_idx on public.lecture_participants(room_id,joined_at);
create index if not exists lecture_participants_user_joined_idx on public.lecture_participants(user_id,joined_at desc);
create table if not exists public.lecture_messages (
 id bigint generated always as identity primary key, room_id uuid not null references public.lecture_rooms(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade, message text not null check(char_length(message) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists lecture_messages_room_created_idx on public.lecture_messages(room_id,created_at desc);
create table if not exists public.lecture_signals (
 id bigint generated always as identity primary key, room_id uuid not null references public.lecture_rooms(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade, recipient_id uuid not null references auth.users(id) on delete cascade,
 signal_type text not null check(signal_type in('offer','answer','ice','hangup','decline')),
 payload jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 check(sender_id<>recipient_id), check(octet_length(payload::text)<=24000)
);
create index if not exists lecture_signals_recipient_created_idx on public.lecture_signals(recipient_id,created_at);
create or replace function private.lecture_is_member(p_room_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select auth.uid() is not null and exists(select 1 from public.lecture_participants p where p.room_id=p_room_id and p.user_id=auth.uid() and p.left_at is null); $$;
create or replace function private.lecture_is_owner(p_room_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select auth.uid() is not null and exists(select 1 from public.lecture_rooms r where r.id=p_room_id and r.lecturer_id=auth.uid()); $$;
revoke all on function private.lecture_is_member(uuid),private.lecture_is_owner(uuid) from public,anon;
grant execute on function private.lecture_is_member(uuid),private.lecture_is_owner(uuid) to authenticated;
alter table public.lecture_rooms enable row level security;
alter table public.lecture_participants enable row level security;
alter table public.lecture_messages enable row level security;
alter table public.lecture_signals enable row level security;
drop policy if exists lecture_rooms_read_members on public.lecture_rooms;
create policy lecture_rooms_read_members on public.lecture_rooms for select to authenticated using(lecturer_id=(select auth.uid()) or private.lecture_is_member(id));
drop policy if exists lecture_participants_read_members on public.lecture_participants;
create policy lecture_participants_read_members on public.lecture_participants for select to authenticated using(user_id=(select auth.uid()) or private.lecture_is_owner(room_id) or private.lecture_is_member(room_id));
drop policy if exists lecture_participants_owner_update on public.lecture_participants;
create policy lecture_participants_owner_update on public.lecture_participants for update to authenticated using(private.lecture_is_owner(room_id)) with check(private.lecture_is_owner(room_id));
drop policy if exists lecture_messages_member_read on public.lecture_messages;
create policy lecture_messages_member_read on public.lecture_messages for select to authenticated using(private.lecture_is_member(room_id) or private.lecture_is_owner(room_id));
drop policy if exists lecture_messages_member_insert on public.lecture_messages;
create policy lecture_messages_member_insert on public.lecture_messages for insert to authenticated with check(sender_id=(select auth.uid()) and (private.lecture_is_member(room_id) or private.lecture_is_owner(room_id)));
drop policy if exists lecture_signals_sender_insert on public.lecture_signals;
create policy lecture_signals_sender_insert on public.lecture_signals for insert to authenticated with check(sender_id=(select auth.uid()) and (private.lecture_is_member(room_id) or private.lecture_is_owner(room_id)) and exists(select 1 from public.lecture_participants p where p.room_id=lecture_signals.room_id and p.user_id=lecture_signals.recipient_id and p.left_at is null));
drop policy if exists lecture_signals_participant_read on public.lecture_signals;
create policy lecture_signals_participant_read on public.lecture_signals for select to authenticated using(sender_id=(select auth.uid()) or recipient_id=(select auth.uid()));
drop policy if exists lecture_signals_participant_delete on public.lecture_signals;
create policy lecture_signals_participant_delete on public.lecture_signals for delete to authenticated using(sender_id=(select auth.uid()) or recipient_id=(select auth.uid()));
grant select on public.lecture_rooms,public.lecture_participants,public.lecture_messages,public.lecture_signals to authenticated;
grant update(attendance_status,attendance_score,left_at) on public.lecture_participants to authenticated;
grant insert on public.lecture_messages,public.lecture_signals to authenticated;
grant delete on public.lecture_signals to authenticated;
create or replace function public.lecture_create_room(p_title text,p_course_code text,p_starts_at timestamptz,p_ends_at timestamptz,p_grace_minutes integer default 10,p_max_points numeric default 5)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_code text; v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 if not exists(select 1 from public.lecturer_profiles lp where lp.user_id=v_user and lp.status='approved') and not exists(select 1 from public.platform_admins a where a.user_id=v_user and a.is_active=true) then raise exception 'Approved lecturer access is required'; end if;
 if coalesce(length(trim(p_title)),0)<3 or length(p_title)>140 then raise exception 'Lecture title must be 3–140 characters'; end if;
 if p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at or p_ends_at-p_starts_at>interval '8 hours' then raise exception 'Choose a valid lecture duration up to 8 hours'; end if;
 if p_grace_minutes<0 or p_grace_minutes>180 or p_max_points<0 or p_max_points>10000 then raise exception 'Invalid attendance settings'; end if;
 v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,12));
 insert into public.lecture_rooms(lecturer_id,title,course_code,room_code,starts_at,ends_at,attendance_grace_minutes,attendance_max_points)
 values(v_user,trim(p_title),nullif(trim(coalesce(p_course_code,'')),''),v_code,p_starts_at,p_ends_at,p_grace_minutes,p_max_points) returning id into v_id;
 insert into public.lecture_participants(room_id,user_id,display_name,role) values(v_id,v_user,coalesce(nullif(auth.jwt()->>'email',''),'Lecturer'),'lecturer');
 return v_id;
end $$;
create or replace function public.lecture_join_room(p_room_code text,p_display_name text,p_matrix_number text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_room public.lecture_rooms%rowtype; v_user uuid:=auth.uid(); v_name text;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where room_code=upper(trim(p_room_code)) and status in('scheduled','live') and now()<=ends_at;
 if not found then raise exception 'Lecture code is invalid or the lecture has ended'; end if;
 v_name:=left(trim(coalesce(p_display_name,'')),100); if length(v_name)<2 then raise exception 'Enter your full name'; end if;
 insert into public.lecture_participants(room_id,user_id,display_name,matrix_number,role,attendance_status)
 values(v_room.id,v_user,v_name,nullif(left(trim(coalesce(p_matrix_number,'')),40),''),'student',case when now()>v_room.starts_at+make_interval(mins=>v_room.attendance_grace_minutes) then 'late' else 'present' end)
 on conflict(room_id,user_id) do update set display_name=excluded.display_name,matrix_number=coalesce(excluded.matrix_number,lecture_participants.matrix_number),left_at=null,last_seen_at=now();
 return v_room.id;
end $$;
create or replace function public.lecture_set_live(p_room_id uuid,p_live boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.lecture_rooms r where r.id=p_room_id and r.lecturer_id=auth.uid()) then raise exception 'Only the lecturer can control this room'; end if;
 update public.lecture_rooms set status=case when p_live then 'live' else 'ended' end,updated_at=now() where id=p_room_id;
 if not p_live then update public.lecture_participants p set left_at=coalesce(p.left_at,now()),attendance_score=case when p.role='student' then round(r.attendance_max_points*least(1,p.attendance_minutes/nullif(greatest(1,extract(epoch from(r.ends_at-r.starts_at))/60),0)),2) else p.attendance_score end from public.lecture_rooms r where p.room_id=r.id and p.room_id=p_room_id; end if;
 return true;
end $$;
create or replace function public.lecture_attendance_heartbeat(p_room_id uuid)
returns table(attendance_minutes numeric,attendance_score numeric,attendance_status text) language plpgsql security definer set search_path='' as $$
declare v_row public.lecture_participants%rowtype; v_room public.lecture_rooms%rowtype; v_add numeric; v_minutes numeric; v_score numeric;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where id=p_room_id and status in('scheduled','live') and now()<=ends_at;
 if not found then raise exception 'Lecture is not active'; end if;
 select * into v_row from public.lecture_participants where room_id=p_room_id and user_id=auth.uid() and left_at is null for update;
 if not found then raise exception 'Join the lecture first'; end if;
 v_add:=greatest(0,least(60,extract(epoch from(now()-v_row.last_seen_at))))/60.0; v_minutes:=v_row.attendance_minutes+v_add;
 v_score:=case when v_row.role='student' then round(v_room.attendance_max_points*least(1,v_minutes/nullif(greatest(1,extract(epoch from(v_room.ends_at-v_room.starts_at))/60),0)),2) else 0 end;
 update public.lecture_participants set last_seen_at=now(),attendance_minutes=v_minutes,attendance_score=v_score where id=v_row.id;
 return query select v_minutes,v_score,v_row.attendance_status;
end $$;
create or replace function public.lecture_leave_room(p_room_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare v_row public.lecture_participants%rowtype; v_room public.lecture_rooms%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where id=p_room_id;
 select * into v_row from public.lecture_participants where room_id=p_room_id and user_id=auth.uid() and left_at is null for update;
 if not found then return true; end if;
 update public.lecture_participants set left_at=now(),attendance_score=case when role='student' then round(v_room.attendance_max_points*least(1,attendance_minutes/nullif(greatest(1,extract(epoch from(v_room.ends_at-v_room.starts_at))/60),0)),2) else attendance_score end where id=v_row.id;
 return true;
end $$;
revoke all on function public.lecture_create_room(text,text,timestamptz,timestamptz,integer,numeric),public.lecture_join_room(text,text,text),public.lecture_set_live(uuid,boolean),public.lecture_attendance_heartbeat(uuid),public.lecture_leave_room(uuid) from public,anon;
grant execute on function public.lecture_create_room(text,text,timestamptz,timestamptz,integer,numeric),public.lecture_join_room(text,text,text),public.lecture_set_live(uuid,boolean),public.lecture_attendance_heartbeat(uuid),public.lecture_leave_room(uuid) to authenticated;
do $$ begin alter publication supabase_realtime add table public.lecture_participants; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.lecture_messages; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.lecture_signals; exception when duplicate_object then null; when undefined_object then null; end $$;
commit;