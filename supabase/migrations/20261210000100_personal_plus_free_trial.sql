-- One-time Personal Plus free-trial activation.
-- Trial duration is controlled by subscription_plans.trial_days (0-90).
-- Existing trial end dates are immutable when the plan duration is later edited.

create or replace function private.start_personal_plus_trial()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_days integer;
  v_sub public.user_subscriptions%rowtype;
  v_started timestamptz := now();
  v_ends timestamptz;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if public.is_platform_owner() then raise exception 'Platform owner access is already complimentary'; end if;

  select trial_days into v_days
  from public.subscription_plans
  where plan_key = 'personal_plus' and is_active = true
  for share;

  if v_days is null or v_days < 1 or v_days > 90 then
    raise exception 'The free trial is not currently available';
  end if;

  insert into public.user_subscriptions(user_id, plan_key, status)
  values (v_uid, 'personal_free', 'active')
  on conflict (user_id) do nothing;

  select * into v_sub from public.user_subscriptions where user_id = v_uid for update;
  if v_sub.trial_started_at is not null then raise exception 'This account has already used its free trial'; end if;
  if v_sub.plan_key <> 'personal_free' or v_sub.status <> 'active' then
    raise exception 'A free trial can only be started from the Personal Free plan';
  end if;

  v_ends := v_started + make_interval(days => v_days);
  update public.user_subscriptions
  set plan_key = 'personal_plus', status = 'trialing',
      trial_started_at = v_started, trial_ends_at = v_ends,
      current_period_start = v_started, current_period_end = v_ends,
      cancel_at_period_end = false, payment_provider = null,
      provider_customer_id = null, provider_subscription_id = null,
      updated_at = v_started
  where user_id = v_uid;

  insert into public.subscription_audit_log(user_id, actor_type, event_type, old_plan_key, new_plan_key, details)
  values (v_uid, 'user', 'free_trial_started', v_sub.plan_key, 'personal_plus',
          jsonb_build_object('trial_days', v_days, 'trial_started_at', v_started,
                             'trial_ends_at', v_ends, 'payment_collected', false));

  return jsonb_build_object('success', true, 'plan_key', 'personal_plus',
    'display_name', 'Personal Plus', 'status', 'trialing', 'trial_days', v_days,
    'trial_started_at', v_started, 'trial_ends_at', v_ends, 'payment_collected', false);
end;
$$;

create or replace function public.start_personal_plus_trial()
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.start_personal_plus_trial() $$;

revoke all on function private.start_personal_plus_trial() from public, anon;
revoke all on function public.start_personal_plus_trial() from public, anon;
grant execute on function private.start_personal_plus_trial() to authenticated;
grant execute on function public.start_personal_plus_trial() to authenticated;

-- Keep the admin editor aligned with the database constraint (0-90 days).
create or replace function private.admin_manage_subscription_plan(
  p_plan_key text, p_display_name text, p_monthly_pesewas integer,
  p_yearly_pesewas integer, p_trial_days integer, p_entitlements jsonb,
  p_is_active boolean, p_is_public boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_platform_owner() then
    raise exception 'Platform owner access required';
  end if;
  if p_plan_key is null or length(trim(p_plan_key)) not between 2 and 60
     or p_display_name is null or length(trim(p_display_name)) not between 2 and 100
     or p_monthly_pesewas is null or p_yearly_pesewas is null
     or p_trial_days is null or p_is_active is null or p_is_public is null then
    raise exception 'Required plan fields are missing';
  end if;
  if p_monthly_pesewas < 0 or p_yearly_pesewas < 0
     or p_trial_days < 0 or p_trial_days > 90 then
    raise exception 'Invalid price or trial duration (trial must be 0-90 days)';
  end if;
  if p_entitlements is null or jsonb_typeof(p_entitlements) <> 'object' then
    raise exception 'Entitlements must be a JSON object';
  end if;

  update public.subscription_plans
  set display_name = left(p_display_name,100),
      price_monthly_pesewas = p_monthly_pesewas,
      price_yearly_pesewas = p_yearly_pesewas,
      trial_days = p_trial_days, entitlements = p_entitlements,
      is_active = p_is_active, is_public = p_is_public, updated_at = now()
  where plan_key = p_plan_key;
  if not found then raise exception 'Plan not found'; end if;

  insert into public.subscription_audit_log(actor_type,event_type,new_plan_key,details)
  values ('admin','subscription_plan_updated',p_plan_key,
          jsonb_build_object('monthly_pesewas',p_monthly_pesewas,
                             'yearly_pesewas',p_yearly_pesewas,
                             'trial_days',p_trial_days));
  return jsonb_build_object('success',true,'plan_key',p_plan_key,'trial_days',p_trial_days);
end;
$$;
