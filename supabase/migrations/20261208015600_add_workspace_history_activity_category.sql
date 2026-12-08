ALTER TABLE public.device_activity_preferences
  DROP CONSTRAINT IF EXISTS device_activity_preferences_category_check;

ALTER TABLE public.device_activity_preferences
  ADD CONSTRAINT device_activity_preferences_category_check
  CHECK (category = ANY (ARRAY[
    'app_usage'::text,
    'web_history'::text,
    'screen_time'::text,
    'continue_anywhere'::text,
    'workspace_history'::text,
    'account_security'::text,
    'file_activity'::text,
    'media_activity'::text,
    'call_metadata'::text,
    'notification_activity'::text,
    'screen_sessions'::text,
    'location_history'::text,
    'device_health'::text,
    'connection_events'::text
  ]));