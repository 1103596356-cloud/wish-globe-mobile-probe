begin;
-- Keep privileged implementations in a non-exposed schema. Preserve every
-- public signature and its exact anon/authenticated ACL, with invoker wrappers.
do $migration$
declare f record;impl text;def text;signature text;calls text;args text;vol text;anon_ok boolean;auth_ok boolean;
begin
 for f in select p.*,pg_get_function_arguments(p.oid) arguments,pg_get_function_identity_arguments(p.oid) identity_args,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'mvp\_%' escape '\' and p.prosecdef loop
  if f.prorettype<>'jsonb'::regtype then raise exception 'Unexpected public MVP return type';end if;
  anon_ok:=has_function_privilege('anon',f.oid,'EXECUTE');auth_ok:=has_function_privilege('authenticated',f.oid,'EXECUTE');
  impl:='api_'||f.proname;signature:=format('mvp_private.%I(%s)',impl,f.identity_args);
  def:=replace(f.definition,'FUNCTION public.'||f.proname||'(','FUNCTION mvp_private.'||impl||'(');execute def;
  execute 'revoke all on function '||signature||' from public,anon,authenticated';
  if anon_ok then execute 'grant execute on function '||signature||' to anon';end if;
  if auth_ok then execute 'grant execute on function '||signature||' to authenticated';end if;
  select string_agg('$'||i::text,',' order by i) into calls from generate_series(1,f.pronargs)i;
  vol:=case f.provolatile when 's' then 'stable' when 'i' then 'immutable' else 'volatile' end;
  execute format('create or replace function public.%I(%s) returns jsonb language sql %s security invoker set search_path='''' as %L',f.proname,f.arguments,vol,format('select mvp_private.%I(%s)',impl,coalesce(calls,'')));
 end loop;
end $migration$;
create function mvp_private.pending_photos(p_limit integer,p_before timestamptz,p_before_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 51 or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(select id,status,processing_status,created_at from public.photos where uploader_id=u and (status in('pending','deleting') or wish_id is null) and (p_before is null or (created_at,id)<(p_before,p_before_id)) order by created_at desc,id desc limit p_limit)q;return a;
end $$;
create function public.mvp_pending_photos(p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select mvp_private.pending_photos(p_limit,p_before,p_before_id)$$;
revoke all on function mvp_private.pending_photos(integer,timestamptz,uuid),public.mvp_pending_photos(integer,timestamptz,uuid) from public,anon,authenticated;
grant execute on function mvp_private.pending_photos(integer,timestamptz,uuid),public.mvp_pending_photos(integer,timestamptz,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
