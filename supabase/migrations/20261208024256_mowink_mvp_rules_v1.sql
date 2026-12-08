-- 某刻 MOWINK Task04.6. Forward-only compatibility migration, isolated test project.
-- No historical users/replies/photos are deleted; published timestamps are not invented.
begin;
alter table public.wishes add column deleted_at timestamptz,add column first_published_at timestamptz,add column receive_started_at timestamptz,add column publication_time_basis text not null default 'unpublished';
alter table public.wishes drop constraint wishes_status_check;
alter table public.wishes add constraint wishes_status_check check(status in('draft','published','withdrawn','deleted'));
-- Preserve created/updated timestamps and the old finite-window schedule for historical
-- non-drafts. A currently unchanged draft with no publication/reply evidence has no timer;
-- its uncertain history is explicitly labelled rather than assigned a fake first publish.
alter table public.wishes disable trigger task02_wish_guard;
update public.wishes w set
 receive_started_at=case when w.status='draft' and w.created_at=w.updated_at and not exists(select 1 from public.replies r where r.wish_id=w.id) then null else w.created_at end,
 publication_time_basis=case when w.status='draft' and w.created_at=w.updated_at and not exists(select 1 from public.replies r where r.wish_id=w.id) then 'legacy_draft_unconfirmed' else 'legacy_created_at' end,
 expires_at=case when w.status='draft' and w.created_at=w.updated_at and not exists(select 1 from public.replies r where r.wish_id=w.id) then null else w.expires_at end;
alter table public.wishes enable trigger task02_wish_guard;
alter table public.wishes add constraint mowink_deleted_state_check check((status='deleted')=(deleted_at is not null));
alter table public.wishes add constraint mowink_publication_time_check check(publication_time_basis in('unpublished','legacy_draft_unconfirmed','legacy_created_at','verified') and (first_published_at is null or(publication_time_basis='verified' and receive_started_at=first_published_at)));
-- ECMAScript trim whitespace/line terminators, deliberately no NFC/grapheme normalisation.
create function mvp_private.trim_wish_text(p text) returns text language sql immutable security invoker set search_path='' as $$select btrim(p,E' \t\n\r\f'||U&'\000B\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')$$;
revoke all on function mvp_private.trim_wish_text(text) from public,anon,authenticated;
alter table public.wishes drop constraint mvp_wish_text_check;
alter table public.wishes add constraint mvp_wish_text_check check(text=mvp_private.trim_wish_text(text) and char_length(text)<=500 and(status in('draft','deleted') or char_length(text)>=1));
create or replace function public.task02_wish_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if auth.uid() is null or new.owner_id is distinct from auth.uid() then raise exception using errcode='42501',message='Authenticated owner required';end if;
  if new.status='deleted' or new.deleted_at is not null then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  new.created_at:=clock_timestamp();new.first_published_at:=null;new.receive_started_at:=null;new.publication_time_basis:='unpublished';
 else
  if new.owner_id is distinct from old.owner_id or new.id is distinct from old.id or new.idempotency_key is distinct from old.idempotency_key or new.created_at is distinct from old.created_at then raise exception using errcode='42501',message='Wish identity is immutable';end if;
  if old.deleted_at is not null then raise exception using errcode='22023',message='WISH_DELETED';end if;
  if new.first_published_at is distinct from old.first_published_at or new.receive_started_at is distinct from old.receive_started_at or new.publication_time_basis is distinct from old.publication_time_basis then raise exception using errcode='42501',message='Wish publication time is immutable';end if;
 end if;
 new.text:=mvp_private.trim_wish_text(new.text);
 if new.status='published' and new.receive_started_at is null then
  new.first_published_at:=clock_timestamp();new.receive_started_at:=new.first_published_at;new.publication_time_basis:='verified';
 end if;
 new.updated_at:=clock_timestamp();
 new.expires_at:=case when new.receive_days is null or new.receive_started_at is null then null else new.receive_started_at+new.receive_days*interval '1 day' end;
 if new.deleted_at is not null then new.status:='deleted';new.accepting_replies:=false;end if;
 return new;
end $$;
revoke all on function public.task02_wish_guard() from public,anon,authenticated;
create index mowink_wishes_owner_live_idx on public.wishes(owner_id,created_at desc,id desc) where deleted_at is null;
create index mowink_wishes_sent_sort_idx on public.wishes(owner_id,(coalesce(first_published_at,receive_started_at,created_at))desc,id desc) where deleted_at is null and status<>'draft';
create index mowink_reply_count_idx on public.replies(wish_id,author_id,created_at desc,id desc) where not legacy_test;
create index mowink_publication_eligible_idx on mvp_private.publications(reply_id,published_at desc,id desc) where state='published' and trusted_processor_version=2;

-- One authoritative server-time state. It returns no identity or private account field.
create function mvp_private.wish_state(p_id uuid) returns text language sql stable security definer set search_path='' as $$
 select case when w.deleted_at is not null then 'deleted' when w.status='draft' then 'draft' when w.status='withdrawn' then 'withdrawn' when not w.accepting_replies then 'paused' when w.expires_at is not null and w.expires_at<=statement_timestamp() then 'expired' when w.reply_limit is not null and(select count(*) from public.replies r where r.wish_id=w.id and not r.legacy_test)>=w.reply_limit then 'full' else 'open' end from public.wishes w where w.id=p_id
$$;
create or replace function mvp_private.discoverable(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select coalesce(mvp_private.wish_state(p_id)='open',false)$$;
create function mvp_private.public_reply_count(p_wish_id uuid) returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from mvp_private.publications p join public.replies r on r.id=p.reply_id where r.wish_id=p_wish_id and p.state='published' and p.trusted_processor_version=2 and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id)
$$;
create function mvp_private.wish_json(w public.wishes,p_own boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
 select (case when p_own then to_jsonb(w) else jsonb_build_object('id',w.id,'text',w.text,'region_code',w.region_code,'status',w.status,'reply_limit',w.reply_limit,'receive_days',w.receive_days,'expires_at',w.expires_at,'accepting_replies',w.accepting_replies,'created_at',w.created_at,'updated_at',w.updated_at) end)
 ||jsonb_build_object('deleted_at',w.deleted_at,'first_published_at',w.first_published_at,'receive_started_at',w.receive_started_at,'publication_time_basis',w.publication_time_basis,'public_reply_count',mvp_private.public_reply_count(w.id),'discovery_state',mvp_private.wish_state(w.id),'can_receive_replies',mvp_private.discoverable(w.id))
$$;
revoke all on function mvp_private.wish_state(uuid),mvp_private.public_reply_count(uuid),mvp_private.wish_json(public.wishes,boolean) from public,anon,authenticated;
-- Only new safe persisted columns are readable. Internal owner/request identity stays closed.
grant select(deleted_at,first_published_at,receive_started_at,publication_time_basis) on public.wishes to anon,authenticated;
alter policy wishes_visible on public.wishes using(deleted_at is null and((owner_id=(select auth.uid()) and mvp_private.session_live()) or mvp_private.discoverable(id)));

-- Next: controlled owner writes and safe reads.
create or replace function mvp_private.publish_wish(p_text text,p_region_code text,p_request_id uuid,p_status text,p_reply_limit integer,p_receive_days integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;t text:=mvp_private.trim_wish_text(p_text);
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 if p_status is null or p_status not in('draft','published','withdrawn') or t is null or char_length(t)>500 or(p_status<>'draft' and char_length(t)=0) then raise exception using errcode='22023',message='INVALID_ARGUMENT';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':'||p_request_id::text,0));
 select * into w from public.wishes where owner_id=u and idempotency_key=p_request_id for update;
 if found then
  if w.deleted_at is not null then raise exception using errcode='22023',message='WISH_DELETED';end if;
  if w.text is distinct from t or w.region_code is distinct from p_region_code or w.status is distinct from p_status or w.reply_limit is distinct from p_reply_limit or w.receive_days is distinct from p_receive_days then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 else
  insert into public.wishes(owner_id,text,region_code,idempotency_key,status,reply_limit,receive_days) values(u,t,p_region_code,p_request_id,p_status,p_reply_limit,p_receive_days) returning * into w;
 end if;
 return mvp_private.wish_json(w,true);
end $$;
create or replace function mvp_private.api_mvp_manage_wish(p_id uuid,p_patch jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;n public.wishes;
begin
 select * into w from public.wishes where id=p_id and owner_id=u for update;
 if not found then raise exception using errcode='42501',message='WISH_NOT_OWN';end if;
 if w.deleted_at is not null then raise exception using errcode='22023',message='WISH_DELETED';end if;
 if p_patch is null then return mvp_private.wish_json(w,true);end if;
 if jsonb_typeof(p_patch)<>'object' or exists(select 1 from jsonb_object_keys(p_patch)k where k not in('text','region_code','status','reply_limit','receive_days','accepting_replies')) then raise exception using errcode='22023',message='INVALID_PATCH';end if;
 select * into n from jsonb_populate_record(w,p_patch);
 if n.status is null or n.status not in('draft','published','withdrawn') then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
 update public.wishes set text=mvp_private.trim_wish_text(n.text),region_code=n.region_code,status=n.status,reply_limit=n.reply_limit,receive_days=n.receive_days,accepting_replies=n.accepting_replies where id=w.id returning * into w;
 return mvp_private.wish_json(w,true);
end $$;
create function mvp_private.delete_wish(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;
begin
 -- Same parent row is locked first by submission/publication confirmation.
 select * into w from public.wishes where id=p_id and owner_id=u for update;
 if not found then raise exception using errcode='42501',message='WISH_NOT_OWN';end if;
 if w.deleted_at is null then
  update public.wishes set status='deleted',deleted_at=clock_timestamp(),accepting_replies=false where id=w.id returning * into w;
  update mvp_private.publications p set state='revoked',revoked_at=coalesce(p.revoked_at,clock_timestamp()) from public.replies r where p.reply_id=r.id and r.wish_id=w.id and p.state<>'revoked';
 end if;
 return jsonb_build_object('id',w.id,'status','deleted','deleted_at',w.deleted_at,'public_derivative_cleanup_required',exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id join storage.objects o on o.bucket_id='task03-reply-photos' and o.name=p.object_path where r.wish_id=w.id and p.state='revoked' and p.object_path='public-derivatives/'||p.id::text||'.jpg'));
end $$;
create function public.mvp_delete_wish(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select mvp_private.delete_wish(p_id)$$;
revoke all on function mvp_private.delete_wish(uuid),public.mvp_delete_wish(uuid) from public,anon,authenticated;
grant execute on function mvp_private.delete_wish(uuid),public.mvp_delete_wish(uuid) to authenticated;
create function mvp_private.deleted_derivatives(p_wish_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;a jsonb;
begin
 select * into w from public.wishes where id=p_wish_id and owner_id=u;
 if not found then raise exception using errcode='42501',message='WISH_NOT_OWN';end if;
 if w.deleted_at is null then raise exception using errcode='22023',message='WISH_NOT_DELETED';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.publication_id),'[]'::jsonb) into a from(select p.id publication_id,p.object_path from mvp_private.publications p join public.replies r on r.id=p.reply_id join storage.objects o on o.bucket_id='task03-reply-photos' and o.name=p.object_path where r.wish_id=w.id and p.state='revoked' and p.object_path='public-derivatives/'||p.id::text||'.jpg' order by p.id limit 500)q;
 return a;
end $$;
create function public.mvp_deleted_derivatives(p_wish_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select mvp_private.deleted_derivatives(p_wish_id)$$;
revoke all on function mvp_private.deleted_derivatives(uuid),public.mvp_deleted_derivatives(uuid) from public,anon,authenticated;
grant execute on function mvp_private.deleted_derivatives(uuid),public.mvp_deleted_derivatives(uuid) to authenticated;
create or replace function mvp_private.api_mvp_my_wishes(p_limit integer default 20,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 51 or(p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(mvp_private.wish_json(q::public.wishes,true) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(select w.* from public.wishes w where w.owner_id=u and w.deleted_at is null and(p_before is null or(w.created_at,w.id)<(p_before,p_before_id))order by w.created_at desc,w.id desc limit p_limit)q;
 return a;
end $$;
create or replace function mvp_private.api_mvp_public_wishes(p_region text default 'global',p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null,p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 if not exists(select 1 from mvp_private.regions where code=p_region) or p_limit is null or p_limit not between 1 and 51 or(p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(mvp_private.wish_json(q::public.wishes,false) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(select w.* from public.wishes w where mvp_private.discoverable(w.id) and(p_region='global' or w.region_code=p_region or w.region_code like p_region||'/%')and(p_id is null or w.id=p_id)and(p_before is null or(w.created_at,w.id)<(p_before,p_before_id))order by w.created_at desc,w.id desc limit p_limit)q;
 return a;
end $$;
create function mvp_private.public_reply_page(p_region text default 'global',p_wish_id uuid default null,p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;n bigint;
begin
 -- The old array function validates all filters and cursor pairs for both calls.
 a:=mvp_private.api_mvp_public_replies(p_region,p_wish_id,p_limit,p_before,p_before_id,null);
 select count(*) into n from mvp_private.publications p join public.replies r on r.id=p.reply_id join public.wishes w on w.id=r.wish_id where p.state='published' and p.trusted_processor_version=2 and not r.legacy_test and r.photo_visibility='public_authorized' and mvp_private.discoverable(w.id) and(p_region='global' or w.region_code=p_region or w.region_code like p_region||'/%')and(p_wish_id is null or w.id=p_wish_id);
 return jsonb_build_object('rows',a,'total_count',n);
end $$;
create function public.mvp_public_reply_page(p_region text default 'global',p_wish_id uuid default null,p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select mvp_private.public_reply_page(p_region,p_wish_id,p_limit,p_before,p_before_id)$$;
revoke all on function mvp_private.public_reply_page(text,uuid,integer,timestamptz,uuid),public.mvp_public_reply_page(text,uuid,integer,timestamptz,uuid) from public,anon,authenticated;
grant execute on function mvp_private.public_reply_page(text,uuid,integer,timestamptz,uuid),public.mvp_public_reply_page(text,uuid,integer,timestamptz,uuid) to anon,authenticated;

-- Next: participant/privacy paths and mailbox exact counts.
create or replace function mvp_private.reply_participant(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select mvp_private.session_live() and exists(select 1 from public.replies r join public.wishes w on w.id=r.wish_id where r.id=p_id and(r.author_id=auth.uid() or(w.owner_id=auth.uid() and w.deleted_at is null)))$$;
create or replace function task03_private.photo_readable(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select mvp_private.session_live() and exists(select 1 from public.photos p where p.object_path=p_path and(p.uploader_id=auth.uid() or(p.status='attached' and exists(select 1 from public.replies r join public.wishes w on w.id=r.wish_id where r.photo_id=p.id and w.owner_id=auth.uid() and w.deleted_at is null))))
$$;
create or replace function task03_private.photo_upload_allowed(p_path text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.photos;u uuid:=task03_private.require_user();
begin
 select * into p from public.photos where object_path=p_path for share;
 return found and p.uploader_id=u and p.status='pending' and p.processing_status='awaiting_upload' and p.created_at>clock_timestamp()-interval '24 hours' and exists(select 1 from public.wishes w where w.id=p.wish_id and w.deleted_at is null);
end $$;
create or replace function mvp_private.api_mvp_private_replies(p_wish_id uuid,p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();a jsonb;
begin
 if p_wish_id is null or p_limit is null or p_limit not between 1 and 51 or(p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(
 select r.id,r.wish_id,r.text,r.taken_on,r.photo_id,r.photo_visibility,r.created_at,(w.owner_id=u and w.deleted_at is null) is_recipient,w.deleted_at is not null wish_deleted,w.status wish_status,case when w.deleted_at is null then w.text else null end wish_text
 from public.replies r join public.wishes w on w.id=r.wish_id where r.wish_id=p_wish_id and not r.legacy_test and(r.author_id=u or(w.owner_id=u and w.deleted_at is null)) and(p_before is null or(r.created_at,r.id)<(p_before,p_before_id))order by r.created_at desc,r.id desc limit p_limit)q;
 return a;
end $$;
create or replace function mailbox_private.summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();n bigint;senders bigint;latest uuid;s bigint;r bigint;b bigint;
begin
 select count(*),count(distinct x.author_id) into n,senders from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u);
 select x.id into latest from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u)order by x.created_at desc,x.id desc limit 1;
 select count(*) into s from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status<>'draft';
 select count(*) into r from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test;
 select count(*) into b from public.replies x join public.wishes w on w.id=x.wish_id where x.author_id=u and x.author_id<>w.owner_id and not x.legacy_test;
 return jsonb_build_object('unread_count',n,'unread_reply_count',n,'unread_sender_count',senders,'latest_unread_reply_id',latest,'sent_count',s,'received_count',r,'replied_count',b);
end $$;
create function mailbox_private.list_entries_046(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null,p_unread_only boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();items jsonb;more boolean;last_item jsonb;total bigint;
begin
 if p_tab is null or p_tab not in('sent','received','replied') or p_limit is null or p_limit not between 1 and 30 or(p_before is null)<>(p_before_id is null) or(p_tab<>'received' and(p_wish_id is not null or p_unread_only)) or p_unread_only is null then raise exception using errcode='22023',message='INVALID_MAILBOX_QUERY';end if;
 if p_tab='sent' then
  select count(*) into total from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status<>'draft';
  select coalesce(jsonb_agg(q.item order by q.sent_at desc,q.id desc),'[]'::jsonb) into items from(
   select w.id,w.created_at,coalesce(w.first_published_at,w.receive_started_at,w.created_at)sent_at,jsonb_build_object('id',w.id,'text',w.text,'region_code',w.region_code,'status',w.status,'created_at',w.created_at,'sent_at',coalesce(w.first_published_at,w.receive_started_at,w.created_at),'first_published_at',w.first_published_at,'receive_started_at',w.receive_started_at,'publication_time_basis',w.publication_time_basis,'expires_at',w.expires_at,'discovery_state',mvp_private.wish_state(w.id),'can_receive_replies',mvp_private.discoverable(w.id),'public_reply_count',mvp_private.public_reply_count(w.id),
   'reply_count',(select count(*) from public.replies x where x.wish_id=w.id and not x.legacy_test and x.author_id<>u),
   'unread_count',(select count(*) from public.replies x where x.wish_id=w.id and not x.legacy_test and x.author_id<>u and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u)))item
   from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status<>'draft' and(p_before is null or(coalesce(w.first_published_at,w.receive_started_at,w.created_at),w.id)<(p_before,p_before_id))order by coalesce(w.first_published_at,w.receive_started_at,w.created_at)desc,w.id desc limit p_limit+1)q;
 else
  select count(*) into total from public.replies x join public.wishes w on w.id=x.wish_id where not x.legacy_test and x.author_id<>w.owner_id and((p_tab='received' and w.owner_id=u and w.deleted_at is null and(p_wish_id is null or w.id=p_wish_id))or(p_tab='replied' and x.author_id=u))and(not p_unread_only or not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u));
  select coalesce(jsonb_agg(q.item order by q.created_at desc,q.id desc),'[]'::jsonb) into items from(
   select x.id,x.created_at,jsonb_build_object('id',x.id,'wish_id',x.wish_id,'wish_text',case when w.deleted_at is null then w.text else null end,'wish_deleted',w.deleted_at is not null,'wish_status',w.status,'text',x.text,'taken_on',x.taken_on,'photo_id',x.photo_id,'region_code',w.region_code,'created_at',x.created_at)
    ||case when p_tab='received' then jsonb_build_object('read_at',(select a.read_at from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u))else '{}'::jsonb end item
   from public.replies x join public.wishes w on w.id=x.wish_id where not x.legacy_test and x.author_id<>w.owner_id and((p_tab='received' and w.owner_id=u and w.deleted_at is null and(p_wish_id is null or w.id=p_wish_id))or(p_tab='replied' and x.author_id=u))and(not p_unread_only or not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u))and(p_before is null or(x.created_at,x.id)<(p_before,p_before_id))order by x.created_at desc,x.id desc limit p_limit+1)q;
 end if;
 more:=jsonb_array_length(items)>p_limit;
 if more then select jsonb_agg(value order by ord)into items from jsonb_array_elements(items)with ordinality e(value,ord)where ord<=p_limit;end if;
 last_item:=items->(jsonb_array_length(items)-1);
 return jsonb_build_object('rows',items,'has_more',more,'next_cursor',case when more then jsonb_build_object('created_at',case when p_tab='sent' then last_item->>'sent_at' else last_item->>'created_at' end,'id',last_item->>'id')else null end,'unread_count',mailbox_private.summary()->'unread_count','total_count',total);
end $$;
create or replace function mailbox_private.list_entries(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null) returns jsonb language sql stable security definer set search_path='' as $$select mailbox_private.list_entries_046(p_tab,p_limit,p_before,p_before_id,p_wish_id,false)$$;
create function public.mvp_mailbox_list(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null,p_unread_only boolean default false) returns jsonb language sql stable security invoker set search_path='' as $$select mailbox_private.list_entries_046(p_tab,p_limit,p_before,p_before_id,p_wish_id,p_unread_only)$$;
revoke all on function mailbox_private.list_entries_046(text,integer,timestamptz,uuid,uuid,boolean),public.mvp_mailbox_list(text,integer,timestamptz,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function mailbox_private.list_entries_046(text,integer,timestamptz,uuid,uuid,boolean),public.mvp_mailbox_list(text,integer,timestamptz,uuid,uuid,boolean) to authenticated;
create or replace function mailbox_private.reply_detail(p_reply_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();result jsonb;
begin
 select jsonb_build_object('id',x.id,'wish_id',x.wish_id,'wish_text',case when w.deleted_at is null then w.text else null end,'wish_deleted',w.deleted_at is not null,'wish_status',w.status,'text',x.text,'taken_on',x.taken_on,'photo_id',x.photo_id,'region_code',w.region_code,'created_at',x.created_at,'is_recipient',w.owner_id=u and w.deleted_at is null)
 ||case when w.owner_id=u and w.deleted_at is null then jsonb_build_object('read_at',(select a.read_at from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u))else '{}'::jsonb end into result
 from public.replies x join public.wishes w on w.id=x.wish_id where x.id=p_reply_id and not x.legacy_test and x.author_id<>w.owner_id and(x.author_id=u or(w.owner_id=u and w.deleted_at is null));
 if result is null then raise exception using errcode='42501',message='MAILBOX_REPLY_NOT_FOUND';end if;
 return result;
end $$;
create or replace function mailbox_private.mark_read(p_reply_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();stamp timestamptz;parent uuid;
begin
 select w.id into parent from public.wishes w join public.replies x on x.wish_id=w.id where x.id=p_reply_id and w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test for update of w;
 if not found then raise exception using errcode='42501',message='MAILBOX_READ_FORBIDDEN';end if;
 insert into mailbox_private.reply_reads(reply_id,recipient_id)values(p_reply_id,u)on conflict(reply_id)do nothing;
 select read_at into stamp from mailbox_private.reply_reads where reply_id=p_reply_id and recipient_id=u;
 return jsonb_build_object('reply_id',p_reply_id,'read_at',stamp,'unread_count',mailbox_private.summary()->'unread_count');
end $$;

-- Next: existing upload/submit/publication code, with deletion checked before replays.
CREATE OR REPLACE FUNCTION task03_private.submit_reply(p_wish_id uuid, p_photo_id uuid, p_text text, p_taken_on date, p_visibility text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=task03_private.require_user();p public.photos;w public.wishes;r public.replies;o storage.objects;t timestamptz;
begin
 if p_text is null or char_length(p_text)>1000 then raise exception using errcode='22023',message='INVALID_REPLY';end if;
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 -- Parent lock serializes ALL submissions, including different idempotency keys,
 -- with count checks and owner pause/status changes.
 select * into w from public.wishes where id=p_wish_id for update;
 if not found or w.deleted_at is not null then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 if w.owner_id=u then raise exception using errcode='42501',message='SELF_REPLY_FORBIDDEN';end if;
 select * into r from public.replies where author_id=u and idempotency_key=p_request_id;
 if found then
  if r.wish_id is distinct from p_wish_id or r.photo_id is distinct from p_photo_id or (r.text is distinct from p_text and r.text is distinct from btrim(p_text)) or r.taken_on is distinct from p_taken_on or r.photo_visibility is distinct from p_visibility or r.legacy_test then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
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
 insert into public.replies(wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key,created_at) values(w.id,u,p_text,p_taken_on,p.id,p_visibility,p_request_id,t) returning * into r;
 update public.photos set status='attached' where id=p.id;
 return to_jsonb(r);
end $function$;

CREATE OR REPLACE FUNCTION task03_private.prepare_photo(p_wish_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=task03_private.require_user();p public.photos;w public.wishes;n uuid:=gen_random_uuid();t timestamptz;
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 -- Also serializes the per-user hourly reservation cap across different keys.
 perform pg_advisory_xact_lock(hashtextextended(u::text,7));
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,3));
 select * into w from public.wishes where id=p_wish_id for share;
 if not found or w.deleted_at is not null then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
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
end $function$;

CREATE OR REPLACE FUNCTION task03_private.confirm_processed_photo(p_photo_id uuid, p_sha256 text, p_bytes integer, p_proof text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=task03_private.require_user();p public.photos; k text; expected text; o storage.objects;w public.wishes;
begin
 select * into p from public.photos where id=p_photo_id;
 if not found or p.uploader_id<>u then raise exception using errcode='42501',message='PHOTO_NOT_OWN_PENDING';end if;
 select * into w from public.wishes where id=p.wish_id for share;
 if not found or w.deleted_at is not null then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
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
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.api_mvp_prepare_publication(p_reply_id uuid, p_request_id uuid, p_people_policy text, p_rights_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=mailbox_private.require_user();r public.replies;p mvp_private.publications;n uuid:=gen_random_uuid();w public.wishes;
begin
 if p_request_id is null or p_rights_confirmed is distinct from true or p_people_policy is null or p_people_policy not in('no_people','consented','blur_all') then raise exception using errcode='22023',message='PUBLIC_CONSENT_REQUIRED';end if;
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 select * into w from public.wishes where id=r.wish_id for update;
 if not found or w.deleted_at is not null or not mvp_private.discoverable(w.id) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_reply_id::text,45));
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test for update;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 if r.photo_visibility<>'public_authorized' then raise exception using errcode='42501',message='PUBLIC_CONSENT_REQUIRED';end if;
 if not exists(select 1 from public.photos ph where ph.id=r.photo_id and ph.processing_status='verified' and ph.status='attached') then raise exception using errcode='42501',message='PHOTO_PROCESSING_UNVERIFIED';end if;
 select * into p from mvp_private.publications where author_id=u and request_id=p_request_id;
 if found then if p.reply_id<>r.id or p.people_policy<>p_people_policy or p.state='revoked' then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;return to_jsonb(p);end if;
 if exists(select 1 from mvp_private.publications where reply_id=r.id and state in('pending','published')) then raise exception using errcode='22023',message='PUBLICATION_ALREADY_EXISTS';end if;
 insert into mvp_private.publications(id,reply_id,author_id,request_id,object_path,people_policy) values(n,r.id,u,p_request_id,'public-derivatives/'||n::text||'.jpg',p_people_policy) returning * into p;return to_jsonb(p);
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.api_mvp_confirm_publication(p_id uuid, p_sha256 text, p_bytes integer, p_proof text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=mailbox_private.require_user();p mvp_private.publications;k text;expected text;o storage.objects;w public.wishes;
begin
 select * into p from mvp_private.publications where id=p_id and author_id=u;
 if not found or p.state='revoked' then raise exception using errcode='42501',message='PUBLICATION_NOT_OWN';end if;
 select w0.* into w from public.wishes w0 join public.replies r on r.wish_id=w0.id where r.id=p.reply_id for update of w0;
 if not found or w.deleted_at is not null or not mvp_private.discoverable(w.id) then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 select * into p from mvp_private.publications where id=p_id and author_id=u for update;
 if not found or p.state='revoked' then raise exception using errcode='42501',message='PUBLICATION_NOT_OWN';end if;
 if not exists(select 1 from public.replies r where r.id=p.reply_id and r.photo_visibility='public_authorized' and not r.legacy_test) then raise exception using errcode='42501',message='PUBLIC_CONSENT_REQUIRED';end if;
 if p_sha256 is null or p_sha256!~'^[0-9a-f]{64}$' or p_bytes is null or p_bytes not between 1 and 614400 then raise exception using errcode='22023',message='INVALID_PROCESSING_RESULT';end if;
 select secret into k from task03_private.photo_processor_key where singleton;
 expected:=encode(extensions.hmac('public-reply-v2|2|'||u::text||'|'||p.reply_id::text||'|'||p.id::text||'|'||p_sha256||'|'||p_bytes::text||'|'||p.people_policy,k,'sha256'),'hex');
 if p_proof is distinct from expected then raise exception using errcode='42501',message='PUBLICATION_PROOF_INVALID';end if;
 select * into o from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or o.metadata->>'mimetype' is distinct from 'image/jpeg' or (o.metadata->>'size')::int is distinct from p_bytes then raise exception using errcode='22023',message='PUBLICATION_UPLOAD_REQUIRED';end if;
 if p.state='published' and (p.sha256<>p_sha256 or p.byte_size<>p_bytes or p.verified_object_id<>o.id) then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 update mvp_private.publications set state='published',trusted_processor_version=2,sha256=p_sha256,byte_size=p_bytes,verified_object_id=o.id,published_at=coalesce(published_at,clock_timestamp()) where id=p.id returning * into p;
 return jsonb_build_object('publication_id',p.id,'published_at',p.published_at,'state',p.state);
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.api_mvp_reply_visibility(p_reply_id uuid, p_visibility text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=mailbox_private.require_user();r public.replies;w public.wishes;
begin
 if p_visibility is null or p_visibility not in('private','public_authorized') then raise exception using errcode='22023',message='INVALID_VISIBILITY';end if;
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 select * into w from public.wishes where id=r.wish_id for update;
 if p_visibility='public_authorized' and w.deleted_at is not null then raise exception using errcode='22023',message='WISH_NOT_RECEIVING';end if;
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test for update;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 if p_visibility='private' then update mvp_private.publications set state='revoked',revoked_at=clock_timestamp() where reply_id=r.id and state<>'revoked';end if;
 update public.replies set photo_visibility=p_visibility where id=r.id;return jsonb_build_object('reply_id',r.id,'visibility',p_visibility);
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.publication_upload(p_path text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$select mvp_private.session_live() and exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id where p.object_path=p_path and p.author_id=auth.uid() and p.state='pending' and p.created_at>clock_timestamp()-interval '24 hours' and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id))$function$;

-- Explicit fail-closed table writes; only narrowly authorized RPCs manage records.
revoke insert,update,delete,truncate,references,trigger on public.wishes from anon,authenticated;
revoke insert(text,region_code,status,reply_limit,receive_days,idempotency_key),update(text,region_code,status,reply_limit,receive_days) on public.wishes from anon,authenticated;
comment on column public.wishes.first_published_at is 'Trusted observed first publication for new rule records; NULL historical times are not fabricated.';
comment on column public.wishes.receive_started_at is 'Reception window anchor; legacy_created_at is a documented compatibility schedule, not evidence of actual first publication.';
comment on column public.wishes.deleted_at is 'Irreversible user-visible soft deletion. Original author content remains physically stored; ordinary users cannot restore the parent.';
comment on function public.mvp_delete_wish(uuid) is 'Owner-only idempotent soft delete; hides recipient history, preserves reply authors own text and original photos.';
notify pgrst,'reload schema';
commit;
