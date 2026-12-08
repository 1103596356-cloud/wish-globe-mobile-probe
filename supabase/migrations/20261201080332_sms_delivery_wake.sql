begin;
create extension if not exists pg_net with schema extensions;
revoke all on schema net from public,anon,authenticated;
revoke all on all functions in schema net from public,anon,authenticated;
revoke all on all tables in schema net from public,anon,authenticated;
create function sms_private.dispatch(p_id uuid) returns bigint language plpgsql security definer set search_path='' as $$
declare h jsonb; token text; request_id bigint;
begin
 h:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;token:=h->>'authorization';
 if token is null or token not like 'Bearer %' then return null;end if;
 select net.http_post(url:='https://fpxihvyjajswouvztwwa.supabase.co/functions/v1/send-sms-cn/worker?forceFunctionRegion=ap-southeast-1',body:=jsonb_build_object('job_id',p_id),headers:=jsonb_build_object('Content-Type','application/json','Authorization',token),timeout_milliseconds:=25000) into request_id;
 return request_id;
end $$;
revoke all on function sms_private.dispatch(uuid) from public,anon,authenticated;
grant execute on function sms_private.dispatch(uuid) to service_role;
create or replace function public.mvp_sms_enqueue(p_id uuid,p_hook_id text,p_iv text,p_cipher text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j jsonb;
begin
 j:=sms_private.enqueue(p_id,p_hook_id,p_iv,p_cipher);
 if j->>'status'='queued' then perform sms_private.dispatch((j->>'id')::uuid);end if;
 return j;
end $$;
notify pgrst,'reload schema';
commit;
