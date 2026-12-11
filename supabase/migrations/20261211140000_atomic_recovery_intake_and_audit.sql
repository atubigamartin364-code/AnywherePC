-- Atomic recovery intake and audit operations.
-- These RPCs are callable only by the Edge Function's service-role client.
create or replace function public.submit_recovery_report_atomic(
  p_case_number text,
  p_report jsonb,
  p_ip_hash text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_count integer;
  v_report public.recovery_reports%rowtype;
begin
  if p_case_number is null or length(p_case_number) > 40
     or p_report is null or jsonb_typeof(p_report) <> 'object'
     or p_ip_hash is null or length(p_ip_hash) > 128 then
    raise exception 'Invalid recovery submission' using errcode = '22023';
  end if;

  -- Serialize submissions for this hashed network identity so parallel
  -- requests cannot all pass the hourly threshold.
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  select count(*) into v_count
  from public.recovery_reports
  where ip_hash = p_ip_hash
    and created_at >= now() - interval '1 hour';
  if v_count >= 5 then
    raise exception 'Recovery submission rate limit exceeded' using errcode = 'P0001';
  end if;

  insert into public.recovery_reports (
    case_number,status,reporter_name,reporter_email,reporter_phone,
    country,incident_city,incident_area,incident_at,
    device_make,device_model,device_color,device_serial,device_imei,
    device_phone_number,last_known_location,description,device_registered,
    owner_attestation,contact_consent,ip_hash
  ) values (
    p_case_number,'submitted',
    p_report->>'reporter_name',nullif(p_report->>'reporter_email',''),nullif(p_report->>'reporter_phone',''),
    p_report->>'country',p_report->>'incident_city',nullif(p_report->>'incident_area',''),
    nullif(p_report->>'incident_at','')::timestamptz,
    p_report->>'device_make',p_report->>'device_model',nullif(p_report->>'device_color',''),
    nullif(p_report->>'device_serial',''),nullif(p_report->>'device_imei',''),
    nullif(p_report->>'device_phone_number',''),nullif(p_report->>'last_known_location',''),
    p_report->>'description',coalesce((p_report->>'device_registered')::boolean,false),
    true,true,p_ip_hash
  ) returning * into v_report;

  insert into public.recovery_report_events(report_id,actor_id,event_type,note)
  values (v_report.id,null,'submitted','Public recovery report received.');

  return jsonb_build_object(
    'id',v_report.id,'case_number',v_report.case_number,
    'status',v_report.status,'created_at',v_report.created_at
  );
end;
$$;

create or replace function public.update_recovery_case_atomic(
  p_id uuid,
  p_status text,
  p_notes text,
  p_actor_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_before_status text;
  v_updated public.recovery_reports%rowtype;
begin
  if p_id is null or p_actor_id is null or p_status not in
    ('under_review','accepted','declined','more_information','recovery_in_progress','recovered','closed') then
    raise exception 'Invalid recovery case update' using errcode = '22023';
  end if;

  select status into v_before_status
  from public.recovery_reports
  where id = p_id
  for update;
  if not found then
    raise exception 'Recovery case not found' using errcode = 'P0002';
  end if;

  update public.recovery_reports
  set status = p_status,
      admin_notes = nullif(p_notes,''),
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      updated_at = now()
  where id = p_id
  returning * into v_updated;

  insert into public.recovery_report_events(report_id,actor_id,event_type,note)
  values (
    p_id,p_actor_id,p_status,
    coalesce(nullif(p_notes,''),'Status changed from ' || v_before_status || ' to ' || p_status || '.')
  );

  return jsonb_build_object(
    'id',v_updated.id,'case_number',v_updated.case_number,
    'status',v_updated.status,'updated_at',v_updated.updated_at
  );
end;
$$;

revoke all on function public.submit_recovery_report_atomic(text,jsonb,text) from public, anon, authenticated;
revoke all on function public.update_recovery_case_atomic(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.submit_recovery_report_atomic(text,jsonb,text) to service_role;
grant execute on function public.update_recovery_case_atomic(uuid,text,text,uuid) to service_role;
