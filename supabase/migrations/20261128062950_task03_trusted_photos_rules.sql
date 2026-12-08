begin;
-- Server-generated attestation key. No literal secret in migrations or client assets.
create table task03_private.photo_processor_key (
 singleton boolean primary key default true check(singleton),
 secret text not null check(length(secret)=64)
);
alter table task03_private.photo_processor_key enable row level security;
alter table task03_private.photo_processor_key force row level security;
revoke all on task03_private.photo_processor_key from public,anon,authenticated;
insert into task03_private.photo_processor_key(singleton,secret) values(true,encode(extensions.gen_random_bytes(32),'hex'));

alter table public.photos drop constraint photos_processing_status_check;
alter table public.photos add constraint photos_processing_status_check check(processing_status in ('awaiting_upload','uploaded','verified'));
alter table public.photos add column processed_at timestamptz,add column verified_object_id uuid;
alter table public.replies add column legacy_test boolean not null default false;
-- Preserve the two existing self-reply records and all associated files.
update public.replies r set legacy_test=true from public.wishes w where w.id=r.wish_id and w.owner_id=r.author_id;
create index replies_frequency_idx on public.replies(author_id,wish_id,created_at desc) where not legacy_test;

create or replace function task03_private.photo_upload_allowed(p_path text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.photos;u uuid:=task03_private.require_user();
begin
 select * into p from public.photos where object_path=p_path for share;
 return found and p.uploader_id=u and p.status='pending' and p.processing_status='awaiting_upload' and p.created_at>clock_timestamp()-interval '24 hours';
end $$;

-- Proof is emitted only after the server decodes/re-encodes, uploads, then downloads
-- and compares the exact immutable object bytes. Neither proof nor key goes to JS.
create function task03_private.confirm_processed_photo(p_photo_id uuid,p_sha256 text,p_bytes integer,p_proof text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user();p public.photos; k text; expected text; o storage.objects;
begin
 select * into p from public.photos where id=p_photo_id for update;
 if not found or p.uploader_id<>u then raise exception using errcode='42501',message='PHOTO_NOT_OWN_PENDING';end if;
 if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_bytes is null or p_bytes not between 1 and 614400 then raise exception using errcode='22023',message='INVALID_PROCESSING_RESULT';end if;
 select secret into k from task03_private.photo_processor_key where singleton;
 expected:=encode(extensions.hmac('task03-photo-v1|'||u::text||'|'||p.id::text||'|'||p_sha256||'|'||p_bytes::text,k,'sha256'),'hex');
 if k is null or p_proof is distinct from expected then raise exception using errcode='42501',message='PHOTO_PROCESSING_PROOF_INVALID';end if;
 if p.status<>'pending' then raise exception using errcode='42501',message='PHOTO_NOT_OWN_PENDING';end if;
 select * into o from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or o.metadata->>'mimetype' is distinct from 'image/jpeg' or (o.metadata->>'size')::bigint is distinct from p_bytes::bigint then raise exception using errcode='22023',message='PHOTO_UPLOAD_REQUIRED';end if;
 if p.processing_status='verified' then
  if p.sha256 is distinct from p_sha256 or p.byte_size is distinct from p_bytes or p.verified_object_id is distinct from o.id then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 else
  update public.photos set processing_status='verified',sha256=p_sha256,byte_size=p_bytes,processed_at=clock_timestamp(),verified_object_id=o.id where id=p.id;
 end if;
 return jsonb_build_object('photo_id',p.id,'processed',true,'sha256',p_sha256,'bytes',p_bytes);
end $$;
create function public.task03_confirm_processed_photo(p_photo_id uuid,p_sha256 text,p_bytes integer,p_proof text) returns jsonb language sql security invoker set search_path='' as $$select task03_private.confirm_processed_photo(p_photo_id,p_sha256,p_bytes,p_proof)$$;
revoke all on function task03_private.confirm_processed_photo(uuid,text,integer,text), public.task03_confirm_processed_photo(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function task03_private.confirm_processed_photo(uuid,text,integer,text), public.task03_confirm_processed_photo(uuid,text,integer,text) to authenticated;

create or replace function task03_private.prepare_photo(p_wish_id uuid,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user();p public.photos;w public.wishes;n uuid:=gen_random_uuid();t timestamptz;
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 -- Also serializes the per-user hourly reservation cap across different keys.
 perform pg_advisory_xact_lock(hashtextextended(u::text,7));
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 select * into w from public.wishes where id=p_wish_id;
 if not found then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if w.owner_id=u then raise exception using errcode='42501',message='SELF_REPLY_FORBIDDEN';end if;
 select * into p from public.photos where uploader_id=u and request_id=p_request_id;
 if found then
  if p.wish_id is distinct from p_wish_id or p.status='deleting' then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
  return to_jsonb(p);
 end if;
 t:=clock_timestamp();
 if w.status<>'published' or not w.accepting_replies or (w.expires_at is not null and w.expires_at<=t) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if exists(select 1 from public.replies where author_id=u and wish_id=w.id and not legacy_test and created_at>t-interval '7 days') then raise exception using errcode='P0001',message='REPLY_TOO_FREQUENT';end if;
 if w.reply_limit is not null and (select count(*) from public.replies where wish_id=w.id and not legacy_test)>=w.reply_limit then raise exception using errcode='22023',message='REPLY_LIMIT_REACHED';end if;
 if (select count(*) from public.photos where uploader_id=u and created_at>t-interval '1 hour')>=20 then raise exception using errcode='54000',message='PHOTO_HOURLY_LIMIT';end if;
 insert into public.photos(id,uploader_id,wish_id,object_path,request_id) values(n,u,p_wish_id,u::text||'/'||n::text||'.jpg',p_request_id) returning * into p;
 return to_jsonb(p);
end $$;

create or replace function task03_private.submit_reply(p_wish_id uuid,p_photo_id uuid,p_text text,p_taken_on date,p_visibility text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user();p public.photos;w public.wishes;r public.replies;o storage.objects;t timestamptz;
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 -- Parent lock serializes ALL submissions, including different idempotency keys,
 -- with count checks and owner pause/status changes.
 select * into w from public.wishes where id=p_wish_id for update;
 if not found then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if w.owner_id=u then raise exception using errcode='42501',message='SELF_REPLY_FORBIDDEN';end if;
 select * into r from public.replies where author_id=u and idempotency_key=p_request_id;
 if found then
  if r.wish_id is distinct from p_wish_id or r.photo_id is distinct from p_photo_id or r.text is distinct from btrim(p_text) or r.taken_on is distinct from p_taken_on or r.photo_visibility is distinct from p_visibility or r.legacy_test then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
  return to_jsonb(r);
 end if;
 t:=clock_timestamp();
 if w.status<>'published' or not w.accepting_replies or (w.expires_at is not null and w.expires_at<=t) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if exists(select 1 from public.replies where author_id=u and wish_id=w.id and not legacy_test and created_at>t-interval '7 days') then raise exception using errcode='P0001',message='REPLY_TOO_FREQUENT';end if;
 if w.reply_limit is not null and (select count(*) from public.replies where wish_id=w.id and not legacy_test)>=w.reply_limit then raise exception using errcode='22023',message='REPLY_LIMIT_REACHED';end if;
 select * into p from public.photos where id=p_photo_id for update;
 if not found or p.uploader_id<>u or p.wish_id is distinct from w.id or p.status<>'pending' or p.created_at<t-interval '24 hours' then raise exception using errcode='42501',message='PHOTO_NOT_OWN_PENDING';end if;
 if p.processing_status<>'verified' or p.processed_at is null or p.sha256 is null or p.verified_object_id is null then raise exception using errcode='42501',message='PHOTO_PROCESSING_UNVERIFIED';end if;
 select * into o from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or o.id is distinct from p.verified_object_id or o.metadata->>'mimetype' is distinct from 'image/jpeg' or (o.metadata->>'size')::bigint is distinct from p.byte_size::bigint then raise exception using errcode='22023',message='PHOTO_UPLOAD_REQUIRED';end if;
 insert into public.replies(wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key,created_at) values(w.id,u,btrim(p_text),p_taken_on,p.id,p_visibility,p_request_id,t) returning * into r;
 update public.photos set status='attached' where id=p.id;
 return to_jsonb(r);
end $$;
comment on table public.replies is 'Task03: no self replies; rolling seven-day user/wish cap; legacy_test history excluded from live counts. Photos require trusted processing proof.';
notify pgrst,'reload schema';
commit;
