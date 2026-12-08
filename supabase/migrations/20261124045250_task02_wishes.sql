-- Isolated project fpxihvyjajswouvztwwa only. Task02: no replies or photo tables.
begin;
create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 300 and text = btrim(text)),
  region_code text not null check (region_code in ('cn/shandong/qingdao/shinan','cn/shandong/qingdao/shibei','cn/shandong/qingdao/licang','cn/shandong/rizhao/donggang','cn/shandong/rizhao/lanshan','cn/shanghai/shanghai/pudong','cn/shanghai/shanghai/xuhui','cn/zhejiang/hangzhou/xihu','cn/zhejiang/hangzhou/shangcheng','jp/kyoto/kyoto/higashiyama','jp/kyoto/kyoto/sakyo','jp/kyoto/kyoto/nakagyo','jp/tokyo/tokyo/shibuya','jp/tokyo/tokyo/shinjuku','jp/tokyo/tokyo/taito','it/trentino/bolzano/old-town','it/trentino/bolzano/valley','it/lazio/rome/historic-centre','it/lazio/rome/tiber','fr/ile-de-france/paris/3','fr/ile-de-france/paris/5','fr/ile-de-france/paris/18','gb/england/london/westminster','gb/england/london/shoreditch','us/new-york/new-york/manhattan','us/new-york/new-york/brooklyn')),
  status text not null default 'published' check (status in ('draft','published','withdrawn')),
  reply_limit integer check (reply_limit is null or reply_limit in (5,20)),
  receive_days integer check (receive_days is null or receive_days in (30,90)),
  expires_at timestamptz,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,idempotency_key)
);
alter table public.wishes enable row level security;
alter table public.wishes force row level security;
-- New-table defaults must not silently grant wildcard writes or private columns.
revoke all on public.wishes from public,anon,authenticated;
grant usage on schema public to anon,authenticated;
grant select (id,text,region_code,status,reply_limit,receive_days,expires_at,created_at,updated_at) on public.wishes to anon;
grant select on public.wishes to authenticated;
grant insert (text,region_code,status,reply_limit,receive_days,idempotency_key) on public.wishes to authenticated;
grant update (text,region_code,status,reply_limit,receive_days) on public.wishes to authenticated;
grant delete on public.wishes to authenticated;
create policy wishes_visible on public.wishes for select to anon,authenticated
using (status='published' or owner_id=(select auth.uid()));
create policy wishes_insert_own on public.wishes for insert to authenticated
with check ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean,false));
create policy wishes_update_own on public.wishes for update to authenticated
using ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean,false))
with check ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean,false));
create policy wishes_delete_own on public.wishes for delete to authenticated
using ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean,false));
create index wishes_public_cursor_idx on public.wishes (created_at desc,id desc) where status='published';
create index wishes_region_cursor_idx on public.wishes (region_code,created_at desc,id desc) where status='published';
-- Owner index is supplied by the (owner_id,idempotency_key) unique constraint.
create function public.task02_wish_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    if auth.uid() is null or new.owner_id is distinct from auth.uid() then
      raise exception using errcode='42501',message='Authenticated owner required';
    end if;
    new.created_at:=now();
  else
    if new.owner_id is distinct from old.owner_id or new.id is distinct from old.id
       or new.idempotency_key is distinct from old.idempotency_key or new.created_at is distinct from old.created_at then
      raise exception using errcode='42501',message='Wish identity is immutable';
    end if;
  end if;
  new.updated_at:=now();
  new.expires_at:=case when new.receive_days is null then null else new.created_at + new.receive_days * interval '1 day' end;
  return new;
end;
$$;
revoke all on function public.task02_wish_guard() from public,anon,authenticated;
create trigger task02_wish_guard before insert or update on public.wishes
for each row execute function public.task02_wish_guard();

-- Caller privileges and RLS stay active. No service-role key or SECURITY DEFINER.
create function public.task02_publish_wish(
 p_text text,p_region_code text,p_request_id uuid,p_status text default 'published',
 p_reply_limit integer default null,p_receive_days integer default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing public.wishes; saved public.wishes;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception using errcode='42501',message='A real authenticated user is required';
  end if;
  if p_request_id is null then
    raise exception using errcode='22023',message='Idempotency key is required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || ':' || p_request_id::text,0));
  select * into existing from public.wishes where owner_id=auth.uid() and idempotency_key=p_request_id;
  if found then
    if existing.text is distinct from btrim(p_text) or existing.region_code is distinct from p_region_code
      or existing.status is distinct from p_status or existing.reply_limit is distinct from p_reply_limit
      or existing.receive_days is distinct from p_receive_days then
      raise exception using errcode='22023',message='Idempotency key already belongs to different content';
    end if;
    return to_jsonb(existing);
  end if;
  insert into public.wishes(text,region_code,idempotency_key,status,reply_limit,receive_days)
    values(btrim(p_text),p_region_code,p_request_id,p_status,p_reply_limit,p_receive_days)
    returning * into saved;
  return to_jsonb(saved);
end;
$$;
revoke all on function public.task02_publish_wish(text,text,uuid,text,integer,integer) from public,anon;
grant execute on function public.task02_publish_wish(text,text,uuid,text,integer,integer) to authenticated;
comment on table public.wishes is 'Task02 isolated wishes. District/broad-area codes only; no GPS. Reply settings stored, not enforced until reply development.';
notify pgrst,'reload schema';
commit;
