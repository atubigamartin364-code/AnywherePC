-- Durable per-student lecture attendance records, mark review and publication.
begin;

alter table public.lecture_rooms
  add column if not exists participation_max_points numeric(8,2) not null default 5
  check (participation_max_points between 0 and 10000);

create table if not exists public.lecture_student_records (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.lecture_rooms(id) on delete cascade,
  student_user_id uuid not null references auth.users(id) on delete cascade,
  lecturer_id uuid not null references auth.users(id) on delete cascade,
  lecture_title text not null, course_code text, full_name text not null, matrix_number text not null,
  joined_at timestamptz not null, last_seen_at timestamptz not null, left_at timestamptz,
  attendance_status text not null check(attendance_status in ('present','late','absent','excused')),
  attendance_minutes numeric(10,2) not null default 0 check(attendance_minutes>=0),
  attendance_points numeric(8,2) not null default 0 check(attendance_points>=0),
  participation_points numeric(8,2) not null default 0 check(participation_points>=0),
  attendance_max_points numeric(8,2) not null default 5 check(attendance_max_points>=0),
  participation_max_points numeric(8,2) not null default 5 check(participation_max_points>=0),
  total_points numeric(8,2) not null default 0 check(total_points>=0),
  maximum_points numeric(8,2) not null default 10 check(maximum_points>=0),
  lecturer_note text,
  record_status text not null default 'draft' check(record_status in ('draft','published')),
  generated_at timestamptz not null default now(), published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(room_id,student_user_id),
  check(attendance_points<=attendance_max_points),
  check(participation_points<=participation_max_points),
  check(total_points<=maximum_points)
);
create index if not exists lecture_student_records_student_idx on public.lecture_student_records(student_user_id,generated_at desc);
create index if not exists lecture_student_records_lecturer_idx on public.lecture_student_records(lecturer_id,generated_at desc);
create index if not exists lecture_student_records_room_idx on public.lecture_student_records(room_id,matrix_number);
alter table public.lecture_student_records enable row level security;
drop policy if exists lecture_student_records_read_owner on public.lecture_student_records;
create policy lecture_student_records_read_owner on public.lecture_student_records for select to authenticated
using(student_user_id=(select auth.uid()) or lecturer_id=(select auth.uid()));
revoke all on public.lecture_student_records from public,anon,authenticated;
grant select on public.lecture_student_records to authenticated;

create or replace function public.lecture_finalize_report(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_room public.lecture_rooms%rowtype; v_report jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where id=p_room_id;
 if not found or v_room.lecturer_id<>auth.uid() then raise exception 'Only the lecture owner can generate this report'; end if;
 if v_room.status<>'ended' then raise exception 'End the lecture before generating its report'; end if;

 insert into public.lecture_student_records(
  room_id,student_user_id,lecturer_id,lecture_title,course_code,full_name,matrix_number,
  joined_at,last_seen_at,left_at,attendance_status,attendance_minutes,attendance_points,
  attendance_max_points,participation_max_points,total_points,maximum_points,generated_at,updated_at
 )
 select p.room_id,p.user_id,v_room.lecturer_id,v_room.title,v_room.course_code,p.display_name,p.matrix_number,
  p.joined_at,p.last_seen_at,p.left_at,p.attendance_status,p.attendance_minutes,
  least(v_room.attendance_max_points,p.attendance_score),v_room.attendance_max_points,
  v_room.participation_max_points,least(v_room.attendance_max_points,p.attendance_score),
  v_room.attendance_max_points+v_room.participation_max_points,now(),now()
 from public.lecture_participants p where p.room_id=p_room_id and p.role='student'
 on conflict(room_id,student_user_id) do update set
  lecture_title=excluded.lecture_title,course_code=excluded.course_code,full_name=excluded.full_name,
  matrix_number=excluded.matrix_number,last_seen_at=excluded.last_seen_at,left_at=excluded.left_at,
  attendance_status=excluded.attendance_status,attendance_minutes=excluded.attendance_minutes,
  attendance_points=excluded.attendance_points,attendance_max_points=excluded.attendance_max_points,
  participation_max_points=excluded.participation_max_points,
  total_points=excluded.attendance_points+public.lecture_student_records.participation_points,
  maximum_points=excluded.maximum_points,generated_at=now(),updated_at=now();

 select jsonb_build_object(
  'lecture',jsonb_build_object('id',v_room.id,'title',v_room.title,'course_code',v_room.course_code,
   'starts_at',v_room.starts_at,'ends_at',v_room.ends_at,'ended_at',now()),
  'participants',coalesce((select jsonb_agg(jsonb_build_object(
   'full_name',p.display_name,'matrix_number',p.matrix_number,'joined_at',p.joined_at,
   'last_seen_at',p.last_seen_at,'left_at',p.left_at,'attendance_status',p.attendance_status,
   'attendance_minutes',p.attendance_minutes,'attendance_marks',p.attendance_score
  ) order by p.joined_at) from public.lecture_participants p
    where p.room_id=p_room_id and p.role='student'),'[]'::jsonb),
  'student_records',coalesce((select jsonb_agg(jsonb_build_object(
   'full_name',s.full_name,'matrix_number',s.matrix_number,'joined_at',s.joined_at,
   'last_seen_at',s.last_seen_at,'left_at',s.left_at,'attendance_status',s.attendance_status,
   'attendance_minutes',s.attendance_minutes,'attendance_points',s.attendance_points,
   'participation_points',s.participation_points,'total_points',s.total_points,
   'maximum_points',s.maximum_points,'record_status',s.record_status
  ) order by s.matrix_number) from public.lecture_student_records s where s.room_id=p_room_id),'[]'::jsonb),
  'discussion',coalesce((select jsonb_agg(jsonb_build_object('sender',p.display_name,
   'matrix_number',p.matrix_number,'message',m.message,'created_at',m.created_at) order by m.created_at)
   from public.lecture_messages m left join public.lecture_participants p
    on p.room_id=m.room_id and p.user_id=m.sender_id where m.room_id=p_room_id),'[]'::jsonb),
  'questions',coalesce((select jsonb_agg(jsonb_build_object('question',q.question_text,
   'asked_by',p.display_name,'asked_at',q.created_at,'answers',coalesce((
    select jsonb_agg(jsonb_build_object('answer',a.answer_text,'answered_by',ap.display_name,'answered_at',a.created_at) order by a.created_at)
    from public.lecture_answers a left join public.lecture_participants ap
     on ap.room_id=p_room_id and ap.user_id=a.responder_id where a.question_id=q.id),'[]'::jsonb))
   order by q.created_at) from public.lecture_questions q left join public.lecture_participants p
    on p.room_id=p_room_id and p.user_id=q.author_id where q.room_id=p_room_id),'[]'::jsonb),
  'recordings',coalesce((select jsonb_agg(jsonb_build_object('file_name',file_name,'object_path',object_path,
   'mime_type',mime_type,'file_size_bytes',file_size_bytes,'uploaded_at',created_at) order by created_at)
   from public.lecture_recordings where room_id=p_room_id),'[]'::jsonb)
 ) into v_report;
 insert into public.lecture_reports(room_id,lecturer_id,report,generated_at)
 values(p_room_id,auth.uid(),v_report,now())
 on conflict(room_id) do update set report=excluded.report,generated_at=now();
 return v_report;
end $$;

create or replace function public.lecture_update_student_record(
 p_record_id uuid,p_participation_points numeric default 0,p_lecturer_note text default null,p_publish boolean default false
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_record public.lecture_student_records%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_record from public.lecture_student_records where id=p_record_id for update;
 if not found or v_record.lecturer_id<>auth.uid() then raise exception 'Only the lecturer who owns this record can update it'; end if;
 if p_participation_points is null or p_participation_points<0 or p_participation_points>v_record.participation_max_points then
  raise exception 'Participation marks must be within the configured maximum';
 end if;
 if length(coalesce(p_lecturer_note,''))>2000 then raise exception 'Lecturer note is too long'; end if;
 update public.lecture_student_records set participation_points=p_participation_points,
  total_points=attendance_points+p_participation_points,
  lecturer_note=nullif(trim(coalesce(p_lecturer_note,'')),''),
  record_status=case when p_publish then 'published' else 'draft' end,
  published_at=case when p_publish then coalesce(published_at,now()) else null end,updated_at=now()
 where id=p_record_id;
 return true;
end $$;
revoke all on function public.lecture_finalize_report(uuid) from public,anon;
grant execute on function public.lecture_finalize_report(uuid) to authenticated;
revoke all on function public.lecture_update_student_record(uuid,numeric,text,boolean) from public,anon;
grant execute on function public.lecture_update_student_record(uuid,numeric,text,boolean) to authenticated;

create or replace function public.lecture_set_live(p_room_id uuid,p_live boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.lecture_rooms r where r.id=p_room_id and r.lecturer_id=auth.uid()) then
  raise exception 'Only the lecturer can control this room';
 end if;
 if p_live and exists(select 1 from public.lecture_rooms where id=p_room_id and status='ended') then
  raise exception 'An ended lecture cannot be restarted';
 end if;
 update public.lecture_rooms set status=case when p_live then 'live' else 'ended' end,updated_at=now() where id=p_room_id;
 if not p_live then
  update public.lecture_participants p set
   attendance_minutes=p.attendance_minutes+case when now()>=r.starts_at then greatest(0,least(60,extract(epoch from(now()-p.last_seen_at))))/60.0 else 0 end,
   left_at=coalesce(p.left_at,now()),
   attendance_score=case when p.role='student' then round(r.attendance_max_points*least(1,
    (p.attendance_minutes+case when now()>=r.starts_at then greatest(0,least(60,extract(epoch from(now()-p.last_seen_at))))/60.0 else 0 end)
    /nullif(greatest(1,extract(epoch from(r.ends_at-r.starts_at))/60),0)),2) else p.attendance_score end
  from public.lecture_rooms r where p.room_id=r.id and p.room_id=p_room_id and p.left_at is null;
  perform public.lecture_finalize_report(p_room_id);
 end if;
 return true;
end $$;

create or replace function public.lecture_leave_room(p_room_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_row public.lecture_participants%rowtype; v_room public.lecture_rooms%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where id=p_room_id;
 select * into v_row from public.lecture_participants where room_id=p_room_id and user_id=auth.uid() and left_at is null for update;
 if not found then return true; end if;
 update public.lecture_participants set
  attendance_minutes=attendance_minutes+case when now()>=v_room.starts_at then greatest(0,least(60,extract(epoch from(now()-last_seen_at))))/60.0 else 0 end,
  left_at=now(),
  attendance_score=case when role='student' then round(v_room.attendance_max_points*least(1,
   (attendance_minutes+case when now()>=v_room.starts_at then greatest(0,least(60,extract(epoch from(now()-last_seen_at))))/60.0 else 0 end)
   /nullif(greatest(1,extract(epoch from(v_room.ends_at-v_room.starts_at))/60),0)),2) else attendance_score end
 where id=v_row.id;
 return true;
end $$;
revoke all on function public.lecture_set_live(uuid,boolean),public.lecture_leave_room(uuid) from public,anon;
grant execute on function public.lecture_set_live(uuid,boolean),public.lecture_leave_room(uuid) to authenticated;
commit;
