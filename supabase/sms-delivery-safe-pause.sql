-- NOT EXECUTED. Fail closed; keep all user/business data and encrypted delivery metadata.
-- Pauses NEW queue submissions and NEW worker claims. Already-started provider requests cannot be recalled.
begin;
revoke execute on function public.mvp_sms_enqueue(uuid,text,text,text),sms_private.enqueue(uuid,text,text,text),sms_private.dispatch(uuid),public.mvp_sms_claim(uuid,text),sms_private.claim(uuid,text) from service_role;
notify pgrst,'reload schema';
commit;
-- Keep finish enabled so already-started attempts may persist results and erase ciphertext.
-- Resume only after reviewing and restoring the exact grants in the three SMS migrations.
-- Do not drop Auth, wishes, replies, photos, or private Storage.
