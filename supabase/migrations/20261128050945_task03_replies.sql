begin;
create schema if not exists task03_private;
revoke all on schema task03_private from public,anon;
grant usage on schema task03_private to authenticated;
alter table public.wishes add column accepting_replies boolean not null default true;
create table public.photos (
 id uuid primary key default gen_random_uuid(),
 uploader_id uuid not null references auth.users(id),
 wish_id uuid references public.wishes(id) on delete set null,
 object_path text not null unique,
 mime_type text not null default 'image/jpeg' check(mime_type='image/jpeg'),
 byte_size integer check(byte_size between 1 and 614400),
 sha256 text check(sha256 ~ '^[0-9a-f]{64}$'),
 status text not null default 'pending' check(status in ('pending','attached','deleting')),
 processing_status text not null default 'awaiting_upload' check(processing_status in ('awaiting_upload','uploaded')),
 request_id uuid not null,
 created_at timestamptz not null default now(),
 unique(uploader_id,request_id)
);
create table public.replies (
 id uuid primary key default gen_random_uuid(),
 wish_id uuid not null references public.wishes(id) on delete cascade,
 author_id uuid not null references auth.users(id),
 text text not null check(char_length(text)<=1000 and text=btrim(text)),
 taken_on date not null check(taken_on between date '1900-01-01' and current_date),
 photo_id uuid not null unique references public.photos(id),
 photo_visibility text not null check(photo_visibility in ('private','public_authorized')),
 created_at timestamptz not null default now(),
 idempotency_key uuid not null,
 unique(author_id,idempotency_key)
);
create index replies_wish_idx on public.replies(wish_id,created_at,id);
create index replies_author_idx on public.replies(author_id);
create index photos_wish_idx on public.photos(wish_id);
alter table public.photos enable row level security;
alter table public.photos force row level security;
alter table public.replies enable row level security;
alter table public.replies force row level security;
revoke all on public.photos,public.replies from public,anon,authenticated;
grant select on public.photos,public.replies to authenticated;
-- No direct app DML. Narrow transaction functions are the only write path.
create function task03_private.require_user() returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception using errcode='42501',message='REAL_LOGIN_REQUIRED'; end if;
 return auth.uid();
end $$;
create function task03_private.photo_readable(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and exists(
 select 1 from public.photos p where p.object_path=p_path and (p.uploader_id=auth.uid() or
 (p.status='attached' and exists(select 1 from public.replies r join public.wishes w on w.id=r.wish_id where r.photo_id=p.id and w.owner_id=auth.uid()))));
$$;
create policy photos_participants on public.photos for select to authenticated using(task03_private.photo_readable(object_path));
create policy replies_participants on public.replies for select to authenticated using(
 author_id=(select auth.uid()) or exists(select 1 from public.wishes w where w.id=wish_id and w.owner_id=(select auth.uid())));
create function task03_private.prepare_photo(p_wish_id uuid,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user(); p public.photos; w public.wishes; n uuid:=gen_random_uuid();
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 select * into p from public.photos where uploader_id=u and request_id=p_request_id;
 if found then
  if p.wish_id is distinct from p_wish_id or p.status='deleting' then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
  return to_jsonb(p);
 end if;
 select * into w from public.wishes where id=p_wish_id;
 if not found or w.status<>'published' or not w.accepting_replies or (w.expires_at is not null and w.expires_at<=now()) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if w.reply_limit is not null and (select count(*) from public.replies where wish_id=w.id)>=w.reply_limit then raise exception using errcode='22023',message='REPLY_LIMIT_REACHED';end if;
 if (select count(*) from public.photos where uploader_id=u and created_at>now()-interval '1 hour')>=20 then raise exception using errcode='54000',message='PHOTO_HOURLY_LIMIT';end if;
 insert into public.photos(id,uploader_id,wish_id,object_path,request_id) values(n,u,p_wish_id,u::text||'/'||n::text||'.jpg',p_request_id) returning * into p;
 return to_jsonb(p);
end $$;
create function task03_private.submit_reply(p_wish_id uuid,p_photo_id uuid,p_text text,p_taken_on date,p_visibility text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user(); p public.photos; w public.wishes; r public.replies; m jsonb;
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 select * into r from public.replies where author_id=u and idempotency_key=p_request_id;
 if found then
  if r.wish_id is distinct from p_wish_id or r.photo_id is distinct from p_photo_id or r.text is distinct from btrim(p_text) or r.taken_on is distinct from p_taken_on or r.photo_visibility is distinct from p_visibility then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
  return to_jsonb(r);
 end if;
 -- Serializes count checks with other submissions and owner pause/status updates.
 select * into w from public.wishes where id=p_wish_id for update;
 if not found or w.status<>'published' or not w.accepting_replies or (w.expires_at is not null and w.expires_at<=now()) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if w.reply_limit is not null and (select count(*) from public.replies where wish_id=w.id)>=w.reply_limit then raise exception using errcode='22023',message='REPLY_LIMIT_REACHED';end if;
 select * into p from public.photos where id=p_photo_id for update;
 if not found or p.uploader_id<>u or p.wish_id is distinct from w.id or p.status<>'pending' or p.created_at<now()-interval '24 hours' then raise exception using errcode='42501',message='PHOTO_NOT_OWN_PENDING';end if;
 select metadata into m from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or m->>'mimetype'<>'image/jpeg' or (m->>'size')::bigint not between 1 and 614400 then raise exception using errcode='22023',message='PHOTO_UPLOAD_REQUIRED';end if;
 insert into public.replies(wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key) values(w.id,u,btrim(p_text),p_taken_on,p.id,p_visibility,p_request_id) returning * into r;
 update public.photos set status='attached',processing_status='uploaded',byte_size=(m->>'size')::int where id=p.id;
 return to_jsonb(r);
end $$;
create function task03_private.cancel_photo(p_photo_id uuid,p_finish boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=task03_private.require_user(); p public.photos;
begin
 select * into p from public.photos where id=p_photo_id for update;
 if not found then return jsonb_build_object('removed',true);end if;
 if p.uploader_id<>u or exists(select 1 from public.replies where photo_id=p.id) then raise exception using errcode='42501',message='PHOTO_BOUND_OR_NOT_OWN';end if;
 if p_finish then
  if p.status<>'deleting' or exists(select 1 from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path) then raise exception using errcode='22023',message='STORAGE_DELETE_REQUIRED';end if;
  delete from public.photos where id=p.id; return jsonb_build_object('removed',true);
 end if;
 update public.photos set status='deleting' where id=p.id;
 return jsonb_build_object('object_path',p.object_path,'status','deleting');
end $$;
-- Public INVOKER wrappers. Private definer bodies are required for parent row locks,
-- global reply counts and Storage metadata checks; every entry checks caller identity.
create function public.task03_prepare_photo(p_wish_id uuid,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select task03_private.prepare_photo(p_wish_id,p_request_id) $$;
create function public.task03_submit_reply(p_wish_id uuid,p_photo_id uuid,p_text text,p_taken_on date,p_visibility text,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select task03_private.submit_reply(p_wish_id,p_photo_id,p_text,p_taken_on,p_visibility,p_request_id) $$;
create function public.task03_cancel_photo(p_photo_id uuid,p_finish boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select task03_private.cancel_photo(p_photo_id,p_finish) $$;
revoke all on all functions in schema task03_private from public,anon,authenticated;
grant execute on all functions in schema task03_private to authenticated;
revoke all on function public.task03_prepare_photo(uuid,uuid),public.task03_submit_reply(uuid,uuid,text,date,text,uuid),public.task03_cancel_photo(uuid,boolean) from public,anon,authenticated;
grant execute on function public.task03_prepare_photo(uuid,uuid),public.task03_submit_reply(uuid,uuid,text,date,text,uuid),public.task03_cancel_photo(uuid,boolean) to authenticated;
grant update(accepting_replies) on public.wishes to authenticated;
-- Bucket remains PRIVATE even when future-display consent is granted.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('task03-reply-photos','task03-reply-photos',false,614400,array['image/jpeg']);
create policy task03_photo_upload on storage.objects for insert to authenticated with check(bucket_id='task03-reply-photos' and exists(select 1 from public.photos p where p.object_path=name and p.uploader_id=(select auth.uid()) and p.status='pending' and p.created_at>now()-interval '24 hours'));
create policy task03_photo_read on storage.objects for select to authenticated using(bucket_id='task03-reply-photos' and task03_private.photo_readable(name));
create policy task03_photo_delete on storage.objects for delete to authenticated using(bucket_id='task03-reply-photos' and exists(select 1 from public.photos p where p.object_path=name and p.uploader_id=(select auth.uid()) and p.status='deleting'));
comment on table public.replies is 'Task03 isolated replies. public_authorized is future public-display CONSENT, not immediate public access. No mailbox/unread.';
notify pgrst,'reload schema';
commit;
