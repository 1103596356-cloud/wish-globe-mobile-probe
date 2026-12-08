-- NOT EXECUTED. Run only after export/backup and explicit deletion approval.
-- First roll Render back to b9c98ca74a6625ffdaf3871a4e114a54ce5f8209
-- and restore/remove only the two task03 add-on assets from Sites (Task02 v6).
-- Download/export all reply/photo metadata and private files BEFORE deletion.
-- Use Storage API to remove every object from task03-reply-photos, then remove
-- that bucket with Storage API. Never delete storage.objects using SQL.
-- This guard refuses rollback while the bucket still contains objects.
begin;
do $$begin
 if exists(select 1 from storage.objects where bucket_id='task03-reply-photos') then
  raise exception 'Export and remove bucket objects via Storage API first';
 end if;
end$$;
drop policy if exists task03_photo_upload on storage.objects;
drop policy if exists task03_photo_read on storage.objects;
drop policy if exists task03_photo_delete on storage.objects;
drop function if exists public.task03_prepare_photo(uuid,uuid);
drop function if exists public.task03_submit_reply(uuid,uuid,text,date,text,uuid);
drop function if exists public.task03_cancel_photo(uuid,boolean);
drop table public.replies;
drop table public.photos;
drop schema task03_private cascade;
alter table public.wishes drop column accepting_replies;
notify pgrst,'reload schema';
commit;
-- Reconcile ONLY task03 migration history with official CLI migration repair,
-- after confirming rollback. Do not alter Task01/Task02 history or Auth/SMS.
