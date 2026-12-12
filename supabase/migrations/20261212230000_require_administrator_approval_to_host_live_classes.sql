-- Require explicit administrator review before a user can host a live class.
-- Active platform administrators remain able to host without a lecturer profile.
CREATE OR REPLACE FUNCTION private.lecture_create_room(
  p_title text,
  p_course_code text,
  p_starts_at timestamp with time zone,
  p_ends_at timestamp with time zone,
  p_grace_minutes integer DEFAULT 10,
  p_max_points numeric DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_code text;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING errcode='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.platform_admins a
    WHERE a.user_id = v_user AND a.is_active = true
  ) AND NOT EXISTS (
    SELECT 1 FROM public.lecturer_profiles lp
    WHERE lp.user_id = v_user
      AND lp.status = 'approved'
      AND lp.reviewed_by IS NOT NULL
      AND lp.reviewed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Administrator approval is required before you can host a class. Apply for lecturer access and wait for an administrator to approve it.'
      USING errcode='42501';
  END IF;

  IF coalesce(length(btrim(p_title)),0) < 3 OR length(p_title) > 140 THEN
    RAISE EXCEPTION 'Lecture title must be 3–140 characters';
  END IF;
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at
     OR p_ends_at - p_starts_at > interval '8 hours' THEN
    RAISE EXCEPTION 'Choose a valid lecture duration up to 8 hours';
  END IF;
  IF p_grace_minutes IS NULL OR p_max_points IS NULL
     OR p_grace_minutes < 0 OR p_grace_minutes > 180
     OR p_max_points < 0 OR p_max_points > 10000 THEN
    RAISE EXCEPTION 'Invalid attendance settings';
  END IF;

  v_code := upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,12));
  INSERT INTO public.lecture_rooms(
    lecturer_id,title,course_code,room_code,starts_at,ends_at,
    attendance_grace_minutes,attendance_max_points
  )
  VALUES(
    v_user,btrim(p_title),nullif(btrim(coalesce(p_course_code,'')),''),
    v_code,p_starts_at,p_ends_at,p_grace_minutes,p_max_points
  )
  RETURNING id INTO v_id;

  INSERT INTO public.lecture_participants(room_id,user_id,display_name,role)
  VALUES(
    v_id,v_user,
    coalesce(nullif(auth.jwt()->>'email',''),'Lecturer'),
    'lecturer'
  );
  RETURN v_id;
END;
$function$;
