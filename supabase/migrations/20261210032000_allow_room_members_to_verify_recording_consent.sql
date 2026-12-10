begin;
drop policy if exists lecture_consent_read_room on public.lecture_recording_consents;
create policy lecture_consent_read_room
on public.lecture_recording_consents
for select to authenticated
using (private.lecture_is_member(room_id) or private.lecture_is_owner(room_id));
commit;