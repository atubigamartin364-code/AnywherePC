ALTER TABLE public.device_sync_items
  DROP CONSTRAINT IF EXISTS device_sync_items_item_type_check;

ALTER TABLE public.device_sync_items
  ADD CONSTRAINT device_sync_items_item_type_check
  CHECK (item_type = ANY (ARRAY[
    'file'::text,
    'note'::text,
    'link'::text,
    'clipboard'::text,
    'study_reminder'::text,
    'activity_history'::text,
    'edu_ai_conversation'::text
  ]));
