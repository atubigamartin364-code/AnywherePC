-- Correctly correlate recording consent checks to the target lecture.
-- Prevent a consent in one room (or for another user) from satisfying another room's gate.
begin;

drop policy if exists lecture_recordings_insert_consented on public.lecture_recordings;
create policy lecture_recordings_insert_consented
on public.lecture_recordings
for insert to authenticated
with check (
  uploader_id = (select auth.uid())
  and private.lecture_is_member(room_id)
  and exists (
    select 1 from public.lecture_rooms r
    where r.id = public.lecture_recordings.room_id
      and r.recording_allowed = true
  )
  and not exists (
    select 1
    from public.lecture_participants p
    where p.room_id = public.lecture_recordings.room_id
      and p.left_at is null
      and not exists (
        select 1
        from public.lecture_recording_consents c
        where c.room_id = p.room_id
          and c.user_id = p.user_id
          and c.consented = true
      )
  )
);

drop policy if exists lecture_recording_storage_insert on storage.objects;
create policy lecture_recording_storage_insert
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'lecture-recordings'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.lecture_rooms r
    where r.id = ((storage.foldername(name))[1])::uuid
      and r.recording_allowed = true
  )
  and private.lecture_is_member(((storage.foldername(name))[1])::uuid)
  and not exists (
    select 1
    from public.lecture_participants p
    where p.room_id = ((storage.foldername(name))[1])::uuid
      and p.left_at is null
      and not exists (
        select 1
        from public.lecture_recording_consents c
        where c.room_id = p.room_id
          and c.user_id = p.user_id
          and c.consented = true
      )
  )
);

commit;
