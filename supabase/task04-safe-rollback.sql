-- Safe pause only, no data deletion. Execute only when choosing to suspend mailbox APIs.
begin;
revoke execute on function public.task04_mailbox_summary(),public.task04_mailbox_list(text,integer,timestamptz,uuid,uuid),public.task04_mailbox_reply(uuid),public.task04_mailbox_mark_read(uuid) from authenticated;
revoke execute on function mailbox_private.summary(),mailbox_private.list_entries(text,integer,timestamptz,uuid,uuid),mailbox_private.reply_detail(uuid),mailbox_private.mark_read(uuid) from authenticated;
notify pgrst,'reload schema';
commit;
-- Keep receipt table and all business records. Restore exact GRANTs from migration to resume.
-- Task02/03 functions, policies, photos, wishes and replies remain unchanged.
