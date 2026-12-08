-- SAFE FAIL-CLOSED ROLLBACK, NOT EXECUTED.
-- Keeps ALL data, private files, verification columns and anti-abuse rules.
-- Prefer this to restoring the old vulnerable business functions.
begin;
revoke execute on function public.task03_prepare_photo(uuid,uuid),public.task03_submit_reply(uuid,uuid,text,date,text,uuid),public.task03_confirm_processed_photo(uuid,text,integer,text) from authenticated;
revoke execute on function task03_private.prepare_photo(uuid,uuid),task03_private.submit_reply(uuid,uuid,text,date,text,uuid),task03_private.confirm_processed_photo(uuid,text,integer,text) from authenticated;
alter policy task03_photo_upload on storage.objects with check(false);
notify pgrst,'reload schema';
commit;
-- Reads, auth and task03_cancel_photo cleanup remain available.
-- An old application build may be restored ONLY while these writes stay closed.
-- To resume: deploy corrected processing code and server key first, then apply
-- a reviewed forward migration restoring the exact grants/upload policy.
-- Do not drop the verified checks, re-enable self replies, or delete photos.
