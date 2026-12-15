-- Add covering indexes for foreign keys flagged by Supabase performance advisors.
create index if not exists idx_lecture_answers_responder_id on public.lecture_answers(responder_id);
create index if not exists idx_lecture_messages_sender_id on public.lecture_messages(sender_id);
create index if not exists idx_lecture_questions_author_id on public.lecture_questions(author_id);
create index if not exists idx_lecture_recording_consents_user_id on public.lecture_recording_consents(user_id);
create index if not exists idx_lecture_recordings_uploader_id on public.lecture_recordings(uploader_id);
create index if not exists idx_lecture_reports_lecturer_id on public.lecture_reports(lecturer_id);
create index if not exists idx_lecture_signals_room_id on public.lecture_signals(room_id);
create index if not exists idx_lecture_signals_sender_id on public.lecture_signals(sender_id);
create index if not exists idx_platform_app_settings_updated_by on public.platform_app_settings(updated_by);
