begin;
create schema mvp_private;
revoke all on schema mvp_private from public,anon,authenticated;
create table mvp_private.regions(code text primary key,level text not null,parent_code text,name text not null);
alter table mvp_private.regions enable row level security;
alter table mvp_private.regions force row level security;
revoke all on mvp_private.regions from public,anon,authenticated;
insert into mvp_private.regions(code,level,parent_code,name) values
('global','global',null,'全球'),
('cn','country','global','中国'),
('fr','country','global','法国'),
('gb','country','global','英国'),
('it','country','global','意大利'),
('jp','country','global','日本'),
('us','country','global','美国'),
('cn/shandong','province','cn','山东省'),
('cn/shanghai','province','cn','上海市'),
('cn/zhejiang','province','cn','浙江省'),
('fr/ile-de-france','province','fr','法兰西岛大区'),
('gb/england','province','gb','英格兰'),
('it/lazio','province','it','拉齐奥大区'),
('it/trentino','province','it','特伦蒂诺-上阿迪杰大区'),
('jp/kyoto','province','jp','京都府'),
('jp/tokyo','province','jp','东京都'),
('us/new-york','province','us','纽约州'),
('cn/shandong/qingdao','city','cn/shandong','青岛市'),
('cn/shandong/rizhao','city','cn/shandong','日照市'),
('cn/shanghai/shanghai','city','cn/shanghai','上海市'),
('cn/zhejiang/hangzhou','city','cn/zhejiang','杭州市'),
('fr/ile-de-france/paris','city','fr/ile-de-france','巴黎市'),
('gb/england/london','city','gb/england','伦敦市区'),
('it/lazio/rome','city','it/lazio','罗马市'),
('it/trentino/bolzano','city','it/trentino','博尔扎诺市'),
('jp/kyoto/kyoto','city','jp/kyoto','京都市'),
('jp/tokyo/tokyo','city','jp/tokyo','东京区部'),
('us/new-york/new-york','city','us/new-york','纽约市'),
('cn/shandong/qingdao/licang','district','cn/shandong/qingdao','李沧区'),
('cn/shandong/qingdao/shibei','district','cn/shandong/qingdao','市北区'),
('cn/shandong/qingdao/shinan','district','cn/shandong/qingdao','市南区'),
('cn/shandong/rizhao/donggang','district','cn/shandong/rizhao','东港区'),
('cn/shandong/rizhao/lanshan','district','cn/shandong/rizhao','岚山区'),
('cn/shanghai/shanghai/pudong','district','cn/shanghai/shanghai','浦东新区'),
('cn/shanghai/shanghai/xuhui','district','cn/shanghai/shanghai','徐汇区'),
('cn/zhejiang/hangzhou/shangcheng','district','cn/zhejiang/hangzhou','上城区'),
('cn/zhejiang/hangzhou/xihu','district','cn/zhejiang/hangzhou','西湖区'),
('fr/ile-de-france/paris/18','district','fr/ile-de-france/paris','第十八区'),
('fr/ile-de-france/paris/3','district','fr/ile-de-france/paris','第三区'),
('fr/ile-de-france/paris/5','district','fr/ile-de-france/paris','第五区'),
('gb/england/london/shoreditch','district','gb/england/london','肖尔迪奇一带'),
('gb/england/london/westminster','district','gb/england/london','威斯敏斯特区'),
('it/lazio/rome/historic-centre','district','it/lazio/rome','历史中心一带'),
('it/lazio/rome/tiber','district','it/lazio/rome','台伯河一带'),
('it/trentino/bolzano/old-town','district','it/trentino/bolzano','老城区一带'),
('it/trentino/bolzano/valley','district','it/trentino/bolzano','山谷一带'),
('jp/kyoto/kyoto/higashiyama','district','jp/kyoto/kyoto','东山区'),
('jp/kyoto/kyoto/nakagyo','district','jp/kyoto/kyoto','中京区'),
('jp/kyoto/kyoto/sakyo','district','jp/kyoto/kyoto','左京区'),
('jp/tokyo/tokyo/shibuya','district','jp/tokyo/tokyo','涩谷区'),
('jp/tokyo/tokyo/shinjuku','district','jp/tokyo/tokyo','新宿区'),
('jp/tokyo/tokyo/taito','district','jp/tokyo/tokyo','台东区'),
('us/new-york/new-york/brooklyn','district','us/new-york/new-york','布鲁克林区'),
('us/new-york/new-york/manhattan','district','us/new-york/new-york','曼哈顿区');
create function mvp_private.discoverable(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.wishes w where w.id=p_id and w.status='published' and w.accepting_replies and (w.expires_at is null or w.expires_at>statement_timestamp()) and (w.reply_limit is null or (select count(*) from public.replies r where r.wish_id=w.id and not r.legacy_test)<w.reply_limit))
$$;
-- Prevent SELECT *, filters, sorting and GraphQL from exposing internal author/request IDs.
revoke select,insert,update,delete on public.wishes from authenticated;
grant select(id,text,region_code,status,reply_limit,receive_days,expires_at,created_at,updated_at,accepting_replies) on public.wishes to anon,authenticated;
drop policy wishes_visible on public.wishes;
create policy wishes_visible on public.wishes for select to anon,authenticated using(owner_id=(select auth.uid()) or mvp_private.discoverable(id));
-- Existing write paths remain RLS-protected; owner-only RPCs supply private-column operations.
alter table public.wishes drop constraint wishes_text_check;
alter table public.wishes add constraint mvp_wish_text_check check(text=btrim(text) and char_length(text)<=300 and (status='draft' or char_length(text)>=1));
create function mvp_private.publish_wish(p_text text,p_region_code text,p_request_id uuid,p_status text,p_reply_limit integer,p_receive_days integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;
begin
 if p_request_id is null then raise exception using errcode='22023',message='REQUEST_ID_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':'||p_request_id::text,0));
 select * into w from public.wishes where owner_id=u and idempotency_key=p_request_id;
 if found then
  if w.text is distinct from btrim(p_text) or w.region_code is distinct from p_region_code or w.status is distinct from p_status or w.reply_limit is distinct from p_reply_limit or w.receive_days is distinct from p_receive_days then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 else
  insert into public.wishes(owner_id,text,region_code,idempotency_key,status,reply_limit,receive_days) values(u,btrim(p_text),p_region_code,p_request_id,p_status,p_reply_limit,p_receive_days) returning * into w;
 end if;
 return to_jsonb(w);
end $$;
create or replace function public.task02_publish_wish(p_text text,p_region_code text,p_request_id uuid,p_status text default 'published',p_reply_limit integer default null,p_receive_days integer default null) returns jsonb language sql security invoker set search_path='' as $$select mvp_private.publish_wish(p_text,p_region_code,p_request_id,p_status,p_reply_limit,p_receive_days)$$;
create function public.mvp_my_wishes(p_limit integer default 20,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 51 or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(select * from public.wishes where owner_id=u and (p_before is null or (created_at,id)<(p_before,p_before_id)) order by created_at desc,id desc limit p_limit)q;return a;
end $$;
create function public.mvp_manage_wish(p_id uuid,p_patch jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();w public.wishes;n public.wishes;
begin
 select * into w from public.wishes where id=p_id and owner_id=u for update;
 if not found then raise exception using errcode='42501',message='WISH_NOT_OWN';end if;
 if p_patch is null then return to_jsonb(w);end if;
 if jsonb_typeof(p_patch)<>'object' or exists(select 1 from jsonb_object_keys(p_patch) k where k not in('text','region_code','status','reply_limit','receive_days','accepting_replies')) then raise exception using errcode='22023',message='INVALID_PATCH';end if;
 select * into n from jsonb_populate_record(w,p_patch);
 update public.wishes set text=btrim(n.text),region_code=n.region_code,status=n.status,reply_limit=n.reply_limit,receive_days=n.receive_days,accepting_replies=n.accepting_replies where id=w.id returning * into w;return to_jsonb(w);
end $$;
create function public.mvp_public_wishes(p_region text default 'global',p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null,p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 if not exists(select 1 from mvp_private.regions where code=p_region) or p_limit is null or p_limit not between 1 and 51 or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(
 select w.id,w.text,w.region_code,w.status,w.reply_limit,w.receive_days,w.expires_at,w.accepting_replies,w.created_at,w.updated_at from public.wishes w where mvp_private.discoverable(w.id) and (p_region='global' or w.region_code=p_region or w.region_code like p_region||'/%') and (p_id is null or w.id=p_id) and (p_before is null or (w.created_at,w.id)<(p_before,p_before_id)) order by w.created_at desc,w.id desc limit p_limit)q;return a;
end $$;
create function public.mvp_regions(p_parent text default null,p_level text default null,p_query text default '',p_after text default null,p_limit integer default 51) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 101 or length(coalesce(p_query,''))>80 or (p_parent is not null and not exists(select 1 from mvp_private.regions where code=p_parent)) or(p_level is not null and p_level not in('global','country','province','city','district')) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.region_code),'[]'::jsonb) into a from(
 select n.code region_code,'region:'||n.code stable_id,n.level,n.parent_code,n.name display_name,
 case when n.code='global' then array['global'] else array['global']||(select array_agg(array_to_string((string_to_array(n.code,'/'))[1:i],'/') order by i) from generate_series(1,array_length(string_to_array(n.code,'/'),1)) i) end path,
 (select count(*) from public.wishes w where mvp_private.discoverable(w.id) and (n.code='global' or w.region_code=n.code or w.region_code like n.code||'/%')) wish_count
 from mvp_private.regions n where (p_parent is null or n.parent_code=p_parent) and (p_level is null or n.level=p_level) and (p_after is null or n.code>p_after) and (p_query='' or n.name ilike '%'||replace(replace(p_query,'%','\%'),'_','\_')||'%' or n.code ilike '%'||replace(replace(p_query,'%','\%'),'_','\_')||'%') order by n.code limit p_limit)q;return a;
end $$;

-- Explicit new publication event; no backfill from old public_authorized flags.
create table mvp_private.publications(
 id uuid primary key default gen_random_uuid(),reply_id uuid not null references public.replies(id),author_id uuid not null references auth.users(id),request_id uuid not null,
 object_path text not null unique,people_policy text not null check(people_policy in('no_people','consented','blur_all')),state text not null default 'pending' check(state in('pending','published','revoked')),
 created_at timestamptz not null default clock_timestamp(),published_at timestamptz,revoked_at timestamptz,sha256 text,byte_size integer,verified_object_id uuid,
 unique(author_id,request_id));
create unique index mvp_one_active_publication on mvp_private.publications(reply_id) where state in('pending','published');
alter table mvp_private.publications enable row level security;alter table mvp_private.publications force row level security;
revoke all on mvp_private.publications from public,anon,authenticated;
create function public.mvp_reply_visibility(p_reply_id uuid,p_visibility text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();r public.replies;
begin
 if p_visibility is null or p_visibility not in('private','public_authorized') then raise exception using errcode='22023',message='INVALID_VISIBILITY';end if;
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test for update;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 if p_visibility='private' then update mvp_private.publications set state='revoked',revoked_at=clock_timestamp() where reply_id=r.id and state<>'revoked';end if;
 update public.replies set photo_visibility=p_visibility where id=r.id;return jsonb_build_object('reply_id',r.id,'visibility',p_visibility);
end $$;
create function public.mvp_prepare_publication(p_reply_id uuid,p_request_id uuid,p_people_policy text,p_rights_confirmed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();r public.replies;p mvp_private.publications;n uuid:=gen_random_uuid();
begin
 if p_request_id is null or p_rights_confirmed is distinct from true or p_people_policy is null or p_people_policy not in('no_people','consented','blur_all') then raise exception using errcode='22023',message='PUBLIC_CONSENT_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_reply_id::text,45));
 select * into r from public.replies where id=p_reply_id and author_id=u and not legacy_test for update;
 if not found then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 if r.photo_visibility<>'public_authorized' then raise exception using errcode='42501',message='PUBLIC_CONSENT_REQUIRED';end if;
 if not exists(select 1 from public.photos ph where ph.id=r.photo_id and ph.processing_status='verified' and ph.status='attached') then raise exception using errcode='42501',message='PHOTO_PROCESSING_UNVERIFIED';end if;
 select * into p from mvp_private.publications where author_id=u and request_id=p_request_id;
 if found then if p.reply_id<>r.id or p.people_policy<>p_people_policy or p.state='revoked' then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;return to_jsonb(p);end if;
 if exists(select 1 from mvp_private.publications where reply_id=r.id and state in('pending','published')) then raise exception using errcode='22023',message='PUBLICATION_ALREADY_EXISTS';end if;
 insert into mvp_private.publications(id,reply_id,author_id,request_id,object_path,people_policy) values(n,r.id,u,p_request_id,'public-derivatives/'||n::text||'.jpg',p_people_policy) returning * into p;return to_jsonb(p);
end $$;
create function mvp_private.publication_upload(p_path text) returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id where p.object_path=p_path and p.author_id=auth.uid() and p.state='pending' and p.created_at>clock_timestamp()-interval '24 hours' and r.photo_visibility='public_authorized' and not r.legacy_test)
$$;
create function mvp_private.publication_read(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id where p.object_path=p_path and ((p.author_id=auth.uid()) or (p.state='published' and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id))))
$$;
create policy mvp_derivative_insert on storage.objects for insert to authenticated with check(bucket_id='task03-reply-photos' and mvp_private.publication_upload(name));
create policy mvp_derivative_read on storage.objects for select to anon,authenticated using(bucket_id='task03-reply-photos' and mvp_private.publication_read(name));
create function mvp_private.publication_delete(p_path text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from mvp_private.publications p where p.object_path=p_path and p.author_id=auth.uid() and p.state in('pending','revoked'))$$;
create policy mvp_derivative_delete on storage.objects for delete to authenticated using(bucket_id='task03-reply-photos' and mvp_private.publication_delete(name));
create function public.mvp_confirm_publication(p_id uuid,p_sha256 text,p_bytes integer,p_proof text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();p mvp_private.publications;k text;expected text;o storage.objects;
begin
 select * into p from mvp_private.publications where id=p_id and author_id=u for update;
 if not found or p.state='revoked' then raise exception using errcode='42501',message='PUBLICATION_NOT_OWN';end if;
 if not exists(select 1 from public.replies r where r.id=p.reply_id and r.photo_visibility='public_authorized' and not r.legacy_test) then raise exception using errcode='42501',message='PUBLIC_CONSENT_REQUIRED';end if;
 if p_sha256 is null or p_sha256!~'^[0-9a-f]{64}$' or p_bytes is null or p_bytes not between 1 and 614400 then raise exception using errcode='22023',message='INVALID_PROCESSING_RESULT';end if;
 select secret into k from task03_private.photo_processor_key where singleton;
 expected:=encode(extensions.hmac('public-reply-v1|'||u::text||'|'||p.reply_id::text||'|'||p.id::text||'|'||p_sha256||'|'||p_bytes::text||'|'||p.people_policy,k,'sha256'),'hex');
 if p_proof is distinct from expected then raise exception using errcode='42501',message='PUBLICATION_PROOF_INVALID';end if;
 select * into o from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or o.metadata->>'mimetype' is distinct from 'image/jpeg' or (o.metadata->>'size')::int is distinct from p_bytes then raise exception using errcode='22023',message='PUBLICATION_UPLOAD_REQUIRED';end if;
 if p.state='published' and (p.sha256<>p_sha256 or p.byte_size<>p_bytes or p.verified_object_id<>o.id) then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 update mvp_private.publications set state='published',sha256=p_sha256,byte_size=p_bytes,verified_object_id=o.id,published_at=coalesce(published_at,clock_timestamp()) where id=p.id returning * into p;
 return jsonb_build_object('publication_id',p.id,'published_at',p.published_at,'state',p.state);
end $$;
create function public.mvp_revoke_publication(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();n integer;
begin
 update mvp_private.publications set state='revoked',revoked_at=coalesce(revoked_at,clock_timestamp()) where id=p_id and author_id=u;get diagnostics n=row_count;
 if n=0 then raise exception using errcode='42501',message='PUBLICATION_NOT_OWN';end if;return jsonb_build_object('publication_id',p_id,'state','revoked');
end $$;
create function public.mvp_public_replies(p_region text default 'global',p_wish_id uuid default null,p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null,p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 51 or not exists(select 1 from mvp_private.regions where code=p_region) or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(
 select p.id,r.wish_id,r.text,r.taken_on,w.region_code,p.published_at created_at,'/api/v1/public-replies/'||p.id::text||'/photo' photo_url from mvp_private.publications p join public.replies r on r.id=p.reply_id join public.wishes w on w.id=r.wish_id
 where p.state='published' and not r.legacy_test and r.photo_visibility='public_authorized' and mvp_private.discoverable(w.id) and(p_region='global' or w.region_code=p_region or w.region_code like p_region||'/%') and(p_wish_id is null or w.id=p_wish_id) and(p_id is null or p.id=p_id) and(p_before is null or (p.published_at,p.id)<(p_before,p_before_id)) order by p.published_at desc,p.id desc limit p_limit)q;return a;
end $$;
create function public.mvp_publication_media(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 select jsonb_build_object('object_path',p.object_path,'sha256',p.sha256,'bytes',p.byte_size) into result from mvp_private.publications p join public.replies r on r.id=p.reply_id
 where p.id=p_id and p.state='published' and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id);
 if result is null then raise exception using errcode='42501',message='PUBLICATION_NOT_PUBLIC';end if;return result;
end $$;
revoke all on all functions in schema mvp_private from public,anon,authenticated;
grant usage on schema mvp_private to anon,authenticated;
grant execute on function mvp_private.discoverable(uuid),mvp_private.publication_read(text) to anon,authenticated;
grant execute on function mvp_private.publish_wish(text,text,uuid,text,integer,integer),mvp_private.publication_upload(text),mvp_private.publication_delete(text) to authenticated;
revoke all on function public.mvp_my_wishes(integer,timestamptz,uuid),public.mvp_manage_wish(uuid,jsonb),public.mvp_reply_visibility(uuid,text),public.mvp_prepare_publication(uuid,uuid,text,boolean),public.mvp_confirm_publication(uuid,text,integer,text),public.mvp_revoke_publication(uuid) from public,anon;
grant execute on function public.mvp_my_wishes(integer,timestamptz,uuid),public.mvp_manage_wish(uuid,jsonb),public.mvp_reply_visibility(uuid,text),public.mvp_prepare_publication(uuid,uuid,text,boolean),public.mvp_confirm_publication(uuid,text,integer,text),public.mvp_revoke_publication(uuid) to authenticated;
revoke all on function public.mvp_public_wishes(text,integer,timestamptz,uuid,uuid),public.mvp_regions(text,text,text,text,integer),public.mvp_public_replies(text,uuid,integer,timestamptz,uuid,uuid),public.mvp_publication_media(uuid) from public;
grant execute on function public.mvp_public_wishes(text,integer,timestamptz,uuid,uuid),public.mvp_regions(text,text,text,text,integer),public.mvp_public_replies(text,uuid,integer,timestamptz,uuid,uuid),public.mvp_publication_media(uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
