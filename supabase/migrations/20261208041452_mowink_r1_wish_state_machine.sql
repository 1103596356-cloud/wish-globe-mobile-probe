-- Task04.6-R1. Source-aware wish state machine; no user data updates.
-- Keep legacy publication anchors explicitly labelled; never fabricate history.
begin;
create or replace function public.task02_wish_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if auth.uid() is null or new.owner_id is distinct from auth.uid() then raise exception using errcode='42501',message='Authenticated owner required';end if;
  if new.status is null or new.status not in('draft','published') or new.deleted_at is not null then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  new.created_at:=clock_timestamp();new.first_published_at:=null;new.receive_started_at:=null;new.publication_time_basis:='unpublished';
 else
  if new.owner_id is distinct from old.owner_id or new.id is distinct from old.id or new.idempotency_key is distinct from old.idempotency_key or new.created_at is distinct from old.created_at then raise exception using errcode='42501',message='Wish identity is immutable';end if;
  if old.deleted_at is not null then raise exception using errcode='22023',message='WISH_DELETED';end if;
  -- Source, target and publication history are validated before any timestamp write.
  if new.status is null or new.status not in('draft','published','withdrawn','deleted') then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  if new.status='deleted' or new.deleted_at is not null then
   if new.status<>'deleted' or new.deleted_at is null or current_setting('mowink.controlled_delete',true) is distinct from old.id::text then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  elsif (old.status='draft' and new.status not in('draft','published'))
    or(old.status in('published','withdrawn') and new.status='draft')
    or(new.status='draft' and(old.first_published_at is not null or old.receive_started_at is not null))
    or(old.status='withdrawn' and old.receive_started_at is null) then
   raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';
  end if;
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

create or replace function mvp_private.publish_wish(p_text text,p_region_code text,p_request_id uuid,p_status text,p_reply_limit integer,p_receive_days integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;t text:=mvp_private.trim_wish_text(p_text);
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':'||p_request_id::text,0));
 select * into w from public.wishes where owner_id=u and idempotency_key=p_request_id for update;
 if found then
  if w.deleted_at is not null then raise exception using errcode='22023',message='WISH_DELETED';end if;
  if p_status is null or p_status not in('draft','published','withdrawn') then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  if w.text is distinct from t or w.region_code is distinct from p_region_code or w.status is distinct from p_status or w.reply_limit is distinct from p_reply_limit or w.receive_days is distinct from p_receive_days then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 else
  if p_status is null or p_status not in('draft','published') then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
  if t is null or char_length(t)>500 or(p_status='published' and char_length(t)=0) then raise exception using errcode='22023',message='INVALID_ARGUMENT';end if;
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
 if(w.status='draft' and n.status not in('draft','published'))or(w.status in('published','withdrawn') and n.status='draft')or(n.status='draft' and(w.first_published_at is not null or w.receive_started_at is not null))or(w.status='withdrawn' and w.receive_started_at is null) then raise exception using errcode='22023',message='INVALID_STATUS_TRANSITION';end if;
 n.text:=mvp_private.trim_wish_text(n.text);
 if to_jsonb(n)=to_jsonb(w) then return mvp_private.wish_json(w,true);end if;
 update public.wishes set text=mvp_private.trim_wish_text(n.text),region_code=n.region_code,status=n.status,reply_limit=n.reply_limit,receive_days=n.receive_days,accepting_replies=n.accepting_replies where id=w.id returning * into w;
 return mvp_private.wish_json(w,true);
end $$;

create or replace function mvp_private.delete_wish(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;previous_context text;
begin
 -- Same parent row is locked first by submission/publication confirmation.
 select * into w from public.wishes where id=p_id and owner_id=u for update;
 if not found then raise exception using errcode='42501',message='WISH_NOT_OWN';end if;
 if w.deleted_at is null then
  previous_context:=current_setting('mowink.controlled_delete',true);
  perform set_config('mowink.controlled_delete',w.id::text,true);
  update public.wishes set status='deleted',deleted_at=clock_timestamp(),accepting_replies=false where id=w.id returning * into w;
  perform set_config('mowink.controlled_delete',coalesce(previous_context,''),true);
  update mvp_private.publications p set state='revoked',revoked_at=coalesce(p.revoked_at,clock_timestamp()) from public.replies r where p.reply_id=r.id and r.wish_id=w.id and p.state<>'revoked';
 end if;
 return jsonb_build_object('id',w.id,'status','deleted','deleted_at',w.deleted_at,'public_derivative_cleanup_required',exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id join storage.objects o on o.bucket_id='task03-reply-photos' and o.name=p.object_path where r.wish_id=w.id and p.state='revoked' and p.object_path='public-derivatives/'||p.id::text||'.jpg'));
end $$;

create or replace function mailbox_private.summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();n bigint;senders bigint;latest uuid;s bigint;r bigint;b bigint;
begin
 select count(*),count(distinct x.author_id) into n,senders from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u);
 select x.id into latest from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u)order by x.created_at desc,x.id desc limit 1;
 select count(*) into s from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status in('published','withdrawn') and w.receive_started_at is not null;
 select count(*) into r from public.replies x join public.wishes w on w.id=x.wish_id where w.owner_id=u and w.deleted_at is null and x.author_id<>u and not x.legacy_test;
 select count(*) into b from public.replies x join public.wishes w on w.id=x.wish_id where x.author_id=u and x.author_id<>w.owner_id and not x.legacy_test;
 return jsonb_build_object('unread_count',n,'unread_reply_count',n,'unread_sender_count',senders,'latest_unread_reply_id',latest,'sent_count',s,'received_count',r,'replied_count',b);
end $$;

create or replace function mailbox_private.list_entries_046(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null,p_unread_only boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();items jsonb;more boolean;last_item jsonb;total bigint;
begin
 if p_tab is null or p_tab not in('sent','received','replied') or p_limit is null or p_limit not between 1 and 30 or(p_before is null)<>(p_before_id is null) or(p_tab<>'received' and(p_wish_id is not null or p_unread_only)) or p_unread_only is null then raise exception using errcode='22023',message='INVALID_MAILBOX_QUERY';end if;
 if p_tab='sent' then
  select count(*) into total from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status in('published','withdrawn') and w.receive_started_at is not null;
  select coalesce(jsonb_agg(q.item order by q.sent_at desc,q.id desc),'[]'::jsonb) into items from(
   select w.id,w.created_at,coalesce(w.first_published_at,w.receive_started_at,w.created_at)sent_at,jsonb_build_object('id',w.id,'text',w.text,'region_code',w.region_code,'status',w.status,'created_at',w.created_at,'sent_at',coalesce(w.first_published_at,w.receive_started_at,w.created_at),'first_published_at',w.first_published_at,'receive_started_at',w.receive_started_at,'publication_time_basis',w.publication_time_basis,'expires_at',w.expires_at,'discovery_state',mvp_private.wish_state(w.id),'can_receive_replies',mvp_private.discoverable(w.id),'public_reply_count',mvp_private.public_reply_count(w.id),
   'reply_count',(select count(*) from public.replies x where x.wish_id=w.id and not x.legacy_test and x.author_id<>u),
   'unread_count',(select count(*) from public.replies x where x.wish_id=w.id and not x.legacy_test and x.author_id<>u and not exists(select 1 from mailbox_private.reply_reads a where a.reply_id=x.id and a.recipient_id=u)))item
   from public.wishes w where w.owner_id=u and w.deleted_at is null and w.status in('published','withdrawn') and w.receive_started_at is not null and(p_before is null or(coalesce(w.first_published_at,w.receive_started_at,w.created_at),w.id)<(p_before,p_before_id))order by coalesce(w.first_published_at,w.receive_started_at,w.created_at)desc,w.id desc limit p_limit+1)q;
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
-- Defensive persistent-history constraint. Existing baseline rows were inspected.
alter table public.wishes add constraint mowink_wish_state_history_r1 check(
 (status<>'draft' or(first_published_at is null and receive_started_at is null))
 and(status not in('published','withdrawn') or receive_started_at is not null)) not valid;
alter table public.wishes validate constraint mowink_wish_state_history_r1;
-- No permissions, RLS, Storage or processor-v2 gates are relaxed.
commit;
