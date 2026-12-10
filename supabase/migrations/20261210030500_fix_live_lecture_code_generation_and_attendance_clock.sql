-- Qualify pgcrypto and avoid accruing attendance before the scheduled start.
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
create or replace function public.lecture_attendance_heartbeat(p_room_id uuid)
returns table(attendance_minutes numeric,attendance_score numeric,attendance_status text) language plpgsql security definer set search_path='' as $$
declare v_row public.lecture_participants%rowtype; v_room public.lecture_rooms%rowtype; v_add numeric; v_minutes numeric; v_score numeric;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_room from public.lecture_rooms where id=p_room_id and status in('scheduled','live') and now()<=ends_at;
 if not found then raise exception 'Lecture is not active'; end if;
 select * into v_row from public.lecture_participants where room_id=p_room_id and user_id=auth.uid() and left_at is null for update;
 if not found then raise exception 'Join the lecture first'; end if;
 v_add:=case when now()<v_room.starts_at then 0 else greatest(0,least(60,extract(epoch from(now()-v_row.last_seen_at))))/60.0 end;
 v_minutes:=v_row.attendance_minutes+v_add;
 v_score:=case when v_row.role='student' then round(v_room.attendance_max_points*least(1,v_minutes/nullif(greatest(1,extract(epoch from(v_room.ends_at-v_room.starts_at))/60),0)),2) else 0 end;
 update public.lecture_participants set last_seen_at=now(),attendance_minutes=v_minutes,attendance_score=v_score where id=v_row.id;
 return query select v_minutes,v_score,v_row.attendance_status;
end $$;