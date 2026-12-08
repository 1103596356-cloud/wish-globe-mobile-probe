-- R1 containment: NEVER remove source-state guard or mowink_wish_state_history_r1.
-- MANUAL emergency containment only; NOT executed during acceptance.
-- Keep data, irreversible delete/time guards, RLS and processor-v2 intact.
-- Pause new business writes while preparing a reviewed forward migration.
begin;
do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in('task02_publish_wish','mvp_manage_wish','mvp_delete_wish','task03_prepare_photo','task03_submit_reply','mvp_prepare_publication','mvp_confirm_publication','mvp_reply_visibility')
 loop execute format('revoke execute on function %s from public, anon, authenticated',f.signature);end loop;
end $$;
commit;
-- Do not DROP columns/tables, clear Storage, restore deleted rows or downgrade
-- trusted_processor_version. Restore each required RPC grant explicitly only
-- after forward repair + regression. Revocation/cleanup/read access stays open.
