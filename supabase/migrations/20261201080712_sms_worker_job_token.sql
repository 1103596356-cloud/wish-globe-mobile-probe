begin;
alter table sms_private.delivery_jobs add column wake_hash text;
create or replace function sms_private.dispatch(p_id uuid) returns bigint language plpgsql security definer set search_path='' as $$
declare token text; request_id bigint;
begin
 perform 1 from sms_private.delivery_jobs where id=p_id and status='queued' and expires_at>clock_timestamp() for update;
 if not found then return null;end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 update sms_private.delivery_jobs set wake_hash=encode(extensions.digest(token,'sha256'),'hex') where id=p_id;
 select net.http_post(url:='https://fpxihvyjajswouvztwwa.supabase.co/functions/v1/send-sms-cn/worker?forceFunctionRegion=ap-southeast-1',body:=jsonb_build_object('job_id',p_id),headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),timeout_milliseconds:=25000) into request_id;
 return request_id;
end $$;
drop function public.mvp_sms_claim(uuid);
drop function sms_private.claim(uuid);
create function sms_private.claim(p_id uuid,p_token text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j sms_private.delivery_jobs;
begin
 select * into j from sms_private.delivery_jobs where id=p_id for update skip locked;
 if not found or j.status<>'queued' then return null;end if;
 if p_token is not null and (j.wake_hash is null or encode(extensions.digest(p_token,'sha256'),'hex') is distinct from j.wake_hash) then return null;end if;
 if j.expires_at<=clock_timestamp() then
  update sms_private.delivery_jobs set status='expired',cipher=null,iv=null,wake_hash=null,finished_at=clock_timestamp() where id=j.id;return null;
 end if;
 update sms_private.delivery_jobs set status='processing',attempts=1,wake_hash=null,started_at=clock_timestamp() where id=j.id;
 return jsonb_build_object('id',j.id,'hook_id',j.hook_id,'iv',j.iv,'cipher',j.cipher);
end $$;
create function public.mvp_sms_claim(p_id uuid,p_token text default null) returns jsonb language sql security invoker set search_path='' as $$select sms_private.claim(p_id,p_token)$$;
revoke all on function public.mvp_sms_claim(uuid,text),sms_private.claim(uuid,text) from public,anon,authenticated;
grant execute on function public.mvp_sms_claim(uuid,text),sms_private.claim(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
