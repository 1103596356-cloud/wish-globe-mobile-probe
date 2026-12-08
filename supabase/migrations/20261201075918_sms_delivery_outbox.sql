begin;
create schema if not exists sms_private;
revoke all on schema sms_private from public,anon,authenticated;
create table sms_private.delivery_jobs(
 id uuid primary key,
 hook_id text not null unique check(hook_id ~ '^[A-Za-z0-9_-]{1,200}$'),
 iv text,
 cipher text,
 status text not null default 'queued' check(status in ('queued','processing','provider_accepted','rejected','uncertain','expired','diagnostic_ok')),
 attempts integer not null default 0 check(attempts between 0 and 1),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '240 seconds',
 started_at timestamptz,
 finished_at timestamptz,
 provider_code text,
 provider_request_id text,
 error_kind text,
 elapsed_ms integer
);
alter table sms_private.delivery_jobs enable row level security;
alter table sms_private.delivery_jobs force row level security;
revoke all on sms_private.delivery_jobs from public,anon,authenticated,service_role;
create index sms_delivery_expiry_idx on sms_private.delivery_jobs(expires_at) where status in ('queued','processing');
create function sms_private.enqueue(p_id uuid,p_hook_id text,p_iv text,p_cipher text) returns jsonb language plpgsql security definer set search_path='' as $$
declare j sms_private.delivery_jobs;
begin
 if p_id is null or p_hook_id is null or p_hook_id !~ '^[A-Za-z0-9_-]{1,200}$' or p_iv is null or p_iv !~ '^[A-Za-z0-9+/]{16}$' or p_cipher is null or length(p_cipher) not between 32 and 4096 or p_cipher !~ '^[A-Za-z0-9+/=]+$' then raise exception 'INVALID_ENCRYPTED_SMS_JOB';end if;
 perform pg_advisory_xact_lock(hashtextextended('sms-outbox-cap',0));
 update sms_private.delivery_jobs set status='expired',cipher=null,iv=null,finished_at=clock_timestamp() where status in ('queued','processing') and expires_at<=clock_timestamp();
 select * into j from sms_private.delivery_jobs where hook_id=p_hook_id;
 if found then return jsonb_build_object('id',j.id,'status',j.status);end if;
 if (select count(*) from sms_private.delivery_jobs where created_at>clock_timestamp()-interval '1 hour')>=30 then raise exception 'SMS_QUEUE_HOURLY_LIMIT';end if;
 insert into sms_private.delivery_jobs(id,hook_id,iv,cipher) values(p_id,p_hook_id,p_iv,p_cipher) returning * into j;
 return jsonb_build_object('id',j.id,'status',j.status);
end $$;
create function sms_private.claim(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j sms_private.delivery_jobs;
begin
 select * into j from sms_private.delivery_jobs where id=p_id for update skip locked;
 if not found or j.status<>'queued' then return null;end if;
 if j.expires_at<=clock_timestamp() then
  update sms_private.delivery_jobs set status='expired',cipher=null,iv=null,finished_at=clock_timestamp() where id=j.id;return null;
 end if;
 update sms_private.delivery_jobs set status='processing',attempts=1,started_at=clock_timestamp() where id=j.id;
 return jsonb_build_object('id',j.id,'hook_id',j.hook_id,'iv',j.iv,'cipher',j.cipher);
end $$;
create function sms_private.finish(p_id uuid,p_outcome text,p_code text,p_request_id text,p_error_kind text,p_elapsed_ms integer) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_outcome not in ('provider_accepted','rejected','uncertain','diagnostic_ok') or length(coalesce(p_code,''))>80 or coalesce(p_code,'') !~ '^[A-Za-z0-9_.-]*$' or (p_request_id is not null and p_request_id !~ '^[A-Za-z0-9-]{1,100}$') or coalesce(p_error_kind,'') not in ('','TimeoutError','AbortError','TypeError','ProviderResponseFormatError','OperationError','OtherError') or p_elapsed_ms is null or p_elapsed_ms not between 0 and 120000 then raise exception 'INVALID_SMS_OUTCOME';end if;
 update sms_private.delivery_jobs set status=p_outcome,provider_code=p_code,provider_request_id=p_request_id,error_kind=p_error_kind,elapsed_ms=p_elapsed_ms,finished_at=clock_timestamp(),cipher=null,iv=null where id=p_id and status='processing';
 return found;
end $$;
create function public.mvp_sms_enqueue(p_id uuid,p_hook_id text,p_iv text,p_cipher text) returns jsonb language sql security invoker set search_path='' as $$select sms_private.enqueue(p_id,p_hook_id,p_iv,p_cipher)$$;
create function public.mvp_sms_claim(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select sms_private.claim(p_id)$$;
create function public.mvp_sms_finish(p_id uuid,p_outcome text,p_code text,p_request_id text,p_error_kind text,p_elapsed_ms integer) returns boolean language sql security invoker set search_path='' as $$select sms_private.finish(p_id,p_outcome,p_code,p_request_id,p_error_kind,p_elapsed_ms)$$;
revoke all on all functions in schema sms_private from public,anon,authenticated;
grant usage on schema sms_private to service_role;
grant execute on all functions in schema sms_private to service_role;
revoke all on function public.mvp_sms_enqueue(uuid,text,text,text),public.mvp_sms_claim(uuid),public.mvp_sms_finish(uuid,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.mvp_sms_enqueue(uuid,text,text,text),public.mvp_sms_claim(uuid),public.mvp_sms_finish(uuid,text,text,text,text,integer) to service_role;
comment on table sms_private.delivery_jobs is 'Auth transport only. AES-GCM encrypted phone/OTP. No client grants. One claim/attempt, no automatic resend; provider_accepted does not mean handset delivery. Cipher cleared on finish or next enqueue after expiry.';
notify pgrst,'reload schema';
commit;
