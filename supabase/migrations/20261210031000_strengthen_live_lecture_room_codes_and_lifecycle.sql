-- Use 48-bit room codes and prevent ended rooms from being reopened.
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
create or replace function public.lecture_set_live(p_room_id uuid,p_live boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_status text;
begin
 if auth.uid() is null or not exists(select 1 from public.lecture_rooms r where r.id=p_room_id and r.lecturer_id=auth.uid()) then raise exception 'Only the lecturer can control this room'; end if;
 select status into v_status from public.lecture_rooms where id=p_room_id for update;
 if p_live and v_status='ended' then raise exception 'An ended lecture cannot be restarted. Create a new room instead.'; end if;
 update public.lecture_rooms set status=case when p_live then 'live' else 'ended' end,updated_at=now() where id=p_room_id;
 if not p_live then
  update public.lecture_participants p set left_at=coalesce(p.left_at,now()),attendance_score=case when p.role='student' then round(r.attendance_max_points*least(1,p.attendance_minutes/nullif(greatest(1,extract(epoch from(r.ends_at-r.starts_at))/60),0)),2) else p.attendance_score end
  from public.lecture_rooms r where p.room_id=r.id and p.room_id=p_room_id;
 end if;
 return true;
end $$;