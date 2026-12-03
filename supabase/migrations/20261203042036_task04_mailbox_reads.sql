begin;
-- One private receipt per reply; no changes to existing replies/photo write paths.
create schema mailbox_private;
revoke all on schema mailbox_private from public,anon,authenticated;
create table mailbox_private.reply_reads(
 reply_id uuid primary key references public.replies(id) on delete cascade,
 recipient_id uuid not null references auth.users(id),
 read_at timestamptz not null default clock_timestamp()
);
alter table mailbox_private.reply_reads enable row level security;
alter table mailbox_private.reply_reads force row level security;
revoke all on mailbox_private.reply_reads from public,anon,authenticated;
create index mailbox_reads_recipient_idx on mailbox_private.reply_reads(recipient_id,reply_id);
create index task04_wishes_owner_cursor_idx on public.wishes(owner_id,created_at desc,id desc);
create index task04_replies_wish_cursor_idx on public.replies(wish_id,created_at desc,id desc) where not legacy_test;
create index task04_replies_author_cursor_idx on public.replies(author_id,created_at desc,id desc) where not legacy_test;

create function mailbox_private.require_user() returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) or not exists(select 1 from auth.users where id=u and phone_confirmed_at is not null) then
  raise exception using errcode='42501',message='REAL_LOGIN_REQUIRED';
 end if;return u;
end $$;
create function mailbox_private.summary() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();n bigint;
begin
 select count(*) into n from public.replies r join public.wishes w on w.id=r.wish_id
 where w.owner_id=u and r.author_id<>u and not r.legacy_test and not exists(select 1 from mailbox_private.reply_reads x where x.reply_id=r.id and x.recipient_id=u);
 return jsonb_build_object('unread_count',n);
end $$;
create function mailbox_private.list_entries(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();items jsonb;more boolean;last_item jsonb;
begin
 if p_tab is null or p_tab not in ('sent','received','replied') or p_limit is null or p_limit<1 or p_limit>30 or (p_before is null)<>(p_before_id is null) or (p_tab<>'received' and p_wish_id is not null) then
  raise exception using errcode='22023',message='INVALID_MAILBOX_QUERY';end if;
 if p_tab='sent' then
  select coalesce(jsonb_agg(q.item order by q.created_at desc,q.id desc),'[]'::jsonb) into items from (
   select w.id,w.created_at,jsonb_build_object('id',w.id,'text',w.text,'region_code',w.region_code,'status',w.status,'created_at',w.created_at,
    'reply_count',(select count(*) from public.replies r where r.wish_id=w.id and not r.legacy_test and r.author_id<>u),
    'unread_count',(select count(*) from public.replies r where r.wish_id=w.id and not r.legacy_test and r.author_id<>u and not exists(select 1 from mailbox_private.reply_reads x where x.reply_id=r.id and x.recipient_id=u))) item
   from public.wishes w where w.owner_id=u and w.status<>'draft' and (p_before is null or (w.created_at,w.id)<(p_before,p_before_id)) order by w.created_at desc,w.id desc limit p_limit+1
  ) q;
 else
  select coalesce(jsonb_agg(q.item order by q.created_at desc,q.id desc),'[]'::jsonb) into items from (
   select r.id,r.created_at,jsonb_build_object('id',r.id,'wish_id',r.wish_id,'wish_text',w.text,'text',r.text,'taken_on',r.taken_on,'photo_id',r.photo_id,'region_code',w.region_code,'created_at',r.created_at)
    ||case when p_tab='received' then jsonb_build_object('read_at',(select x.read_at from mailbox_private.reply_reads x where x.reply_id=r.id and x.recipient_id=u)) else '{}'::jsonb end item
   from public.replies r join public.wishes w on w.id=r.wish_id where not r.legacy_test and r.author_id<>w.owner_id and
    ((p_tab='received' and w.owner_id=u and (p_wish_id is null or w.id=p_wish_id)) or (p_tab='replied' and r.author_id=u))
    and (p_before is null or (r.created_at,r.id)<(p_before,p_before_id)) order by r.created_at desc,r.id desc limit p_limit+1
  ) q;
 end if;
 more:=jsonb_array_length(items)>p_limit;
 if more then select jsonb_agg(value order by ord) into items from jsonb_array_elements(items) with ordinality as e(value,ord) where ord<=p_limit;end if;
 last_item:=items->(jsonb_array_length(items)-1);
 return jsonb_build_object('rows',items,'has_more',more,'next_cursor',case when more then jsonb_build_object('created_at',last_item->>'created_at','id',last_item->>'id') else null end,'unread_count',(mailbox_private.summary()->'unread_count'));
end $$;
create function mailbox_private.reply_detail(p_reply_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();result jsonb;
begin
 select jsonb_build_object('id',r.id,'wish_id',r.wish_id,'wish_text',w.text,'text',r.text,'taken_on',r.taken_on,'photo_id',r.photo_id,'region_code',w.region_code,'created_at',r.created_at,'is_recipient',w.owner_id=u)
 ||case when w.owner_id=u then jsonb_build_object('read_at',(select x.read_at from mailbox_private.reply_reads x where x.reply_id=r.id and x.recipient_id=u)) else '{}'::jsonb end
 into result from public.replies r join public.wishes w on w.id=r.wish_id where r.id=p_reply_id and not r.legacy_test and r.author_id<>w.owner_id and (w.owner_id=u or r.author_id=u);
 if result is null then raise exception using errcode='42501',message='MAILBOX_REPLY_NOT_FOUND';end if;
 return result;
end $$;
create function mailbox_private.mark_read(p_reply_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();stamp timestamptz;
begin
 -- Lock and recheck the recipient; concurrent opens retain the first server timestamp.
 perform r.id from public.replies r join public.wishes w on w.id=r.wish_id where r.id=p_reply_id and w.owner_id=u and r.author_id<>u and not r.legacy_test for key share of r,w;
 if not found then raise exception using errcode='42501',message='MAILBOX_READ_FORBIDDEN';end if;
 insert into mailbox_private.reply_reads(reply_id,recipient_id) values(p_reply_id,u) on conflict(reply_id) do nothing;
 select read_at into stamp from mailbox_private.reply_reads where reply_id=p_reply_id and recipient_id=u;
 return jsonb_build_object('reply_id',p_reply_id,'read_at',stamp,'unread_count',mailbox_private.summary()->'unread_count');
end $$;
-- Public API functions are invokers. Privileged bodies are private and authorize every call.
create function public.task04_mailbox_summary() returns jsonb language sql security invoker set search_path='' as $$select mailbox_private.summary()$$;
create function public.task04_mailbox_list(p_tab text,p_limit integer default 10,p_before timestamptz default null,p_before_id uuid default null,p_wish_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select mailbox_private.list_entries(p_tab,p_limit,p_before,p_before_id,p_wish_id)$$;
create function public.task04_mailbox_reply(p_reply_id uuid) returns jsonb language sql security invoker set search_path='' as $$select mailbox_private.reply_detail(p_reply_id)$$;
create function public.task04_mailbox_mark_read(p_reply_id uuid) returns jsonb language sql security invoker set search_path='' as $$select mailbox_private.mark_read(p_reply_id)$$;
revoke all on all functions in schema mailbox_private from public,anon,authenticated;
grant usage on schema mailbox_private to authenticated;
grant execute on function mailbox_private.summary(),mailbox_private.list_entries(text,integer,timestamptz,uuid,uuid),mailbox_private.reply_detail(uuid),mailbox_private.mark_read(uuid) to authenticated;
revoke all on function public.task04_mailbox_summary(),public.task04_mailbox_list(text,integer,timestamptz,uuid,uuid),public.task04_mailbox_reply(uuid),public.task04_mailbox_mark_read(uuid) from public,anon;
grant execute on function public.task04_mailbox_summary(),public.task04_mailbox_list(text,integer,timestamptz,uuid,uuid),public.task04_mailbox_reply(uuid),public.task04_mailbox_mark_read(uuid) to authenticated;
comment on table mailbox_private.reply_reads is 'Task04: recipient-only first-read timestamp; no sender receipts; no direct app grants.';
notify pgrst,'reload schema';
commit;
