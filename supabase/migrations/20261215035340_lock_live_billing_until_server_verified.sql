-- Live billing must remain disabled until a trusted server-side payment
-- verification flow marks billing_checkout_verified=true. The public owner
-- settings RPC deliberately does not accept that protected key.
create or replace function private.admin_set_billing_enabled(p_enabled boolean, p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_expected text;
begin
  if auth.uid() is null or not public.is_platform_owner() then
    raise exception 'Platform owner access required' using errcode = '42501';
  end if;

  v_expected := case when p_enabled then 'ENABLE LIVE PAYMENTS' else 'DISABLE LIVE PAYMENTS' end;
  if p_confirmation is distinct from v_expected then
    raise exception 'Confirmation phrase does not match' using errcode = '22023';
  end if;

  select settings into v_old
  from public.platform_app_settings
  where singleton = true
  for update;

  if v_old is null then
    raise exception 'Platform settings row is missing';
  end if;

  -- Fail closed: only trusted server-side code using the service role may set
  -- this readiness flag after payment processing has been fully verified.
  if p_enabled and coalesce(v_old->'billing_checkout_verified', 'false'::jsonb) <> 'true'::jsonb then
    raise exception 'Live billing is locked until server-side checkout and webhook verification is complete.'
      using errcode = '55000';
  end if;

  v_new := jsonb_set(v_old, '{billing_enabled}', to_jsonb(p_enabled), true);
  update public.platform_app_settings
    set settings = v_new, updated_by = auth.uid(), updated_at = now()
    where singleton = true;

  insert into public.subscription_audit_log(user_id, actor_type, event_type, details)
  values (
    auth.uid(),
    'admin',
    case when p_enabled then 'live_billing_enabled' else 'live_billing_disabled' end,
    jsonb_build_object('billing_enabled', p_enabled, 'changed_at', now())
  );

  return jsonb_build_object('billing_enabled', p_enabled);
end;
$function$;
