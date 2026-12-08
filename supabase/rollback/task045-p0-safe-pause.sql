-- Emergency PUBLICATION pause only; manual review, not executed automatically.
-- Never restore v1 HMAC / null-version eligibility / buggy image processing.
begin;
revoke execute on function public.mvp_prepare_publication(uuid,uuid,text,boolean),public.mvp_confirm_publication(uuid,text,integer,text),public.mvp_public_replies(text,uuid,integer,timestamptz,uuid,uuid),public.mvp_publication_media(uuid) from public,anon,authenticated;
revoke execute on function mvp_private.api_mvp_prepare_publication(uuid,uuid,text,boolean),mvp_private.api_mvp_confirm_publication(uuid,text,integer,text),mvp_private.api_mvp_public_replies(text,uuid,integer,timestamptz,uuid,uuid),mvp_private.api_mvp_publication_media(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
-- Keep private originals, replies, login, wishes and mailbox unchanged.
-- Retain trusted_processor_version and v2 proof checks. Use a reviewed forward
-- migration to resume public operations. Do not drop data or make Storage public.
