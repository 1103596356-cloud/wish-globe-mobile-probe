-- Manual emergency pause; never automatically executed. No data is deleted.
-- Preserves wishes column restrictions, RLS, session checks and private Storage.
begin;
do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where(n.nspname='public' and p.proname like 'mvp_%' and p.proname<>'mvp_session_check')or(n.nspname='mvp_private' and p.proname like 'api_mvp_%' and p.proname<>'api_mvp_session_check') loop execute format('revoke execute on function %s from public,anon,authenticated',f.signature);end loop;
end $$;
notify pgrst,'reload schema';
commit;
-- After pausing, public derivative URLs stop working. Original photos remain
-- private and existing Task03/04 routes/records/receipts remain intact.
-- Do not restore wishes SELECT(*) / owner_id grants, direct DML, or public bucket.
-- Resume with a reviewed forward ACL migration, not by dropping all schemas.
