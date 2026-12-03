begin;
create function public.mvp_own_publication(p_reply_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();p mvp_private.publications;
begin
 if not exists(select 1 from public.replies where id=p_reply_id and author_id=u and not legacy_test) then raise exception using errcode='42501',message='REPLY_NOT_OWN';end if;
 select * into p from mvp_private.publications where reply_id=p_reply_id and author_id=u order by created_at desc,id desc limit 1;return case when found then to_jsonb(p) else null end;
end $$;
create function public.mvp_region_page(p_parent text default null,p_level text default null,p_query text default '',p_after text default null,p_limit integer default 51,p_include_empty boolean default true) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 101 or p_include_empty is null then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 -- The fixed 26-leaf MVP catalog has fewer than 101 total hierarchy nodes.
 select coalesce(jsonb_agg(value order by value->>'region_code'),'[]'::jsonb) into a from(
 select value from jsonb_array_elements(public.mvp_regions(p_parent,p_level,p_query,null,101)) where (p_after is null or value->>'region_code'>p_after) and (p_include_empty or (value->>'wish_count')::bigint>0) order by value->>'region_code' limit p_limit)q;return a;
end $$;
revoke all on function public.mvp_own_publication(uuid) from public,anon;grant execute on function public.mvp_own_publication(uuid) to authenticated;
revoke all on function public.mvp_region_page(text,text,text,text,integer,boolean) from public;grant execute on function public.mvp_region_page(text,text,text,text,integer,boolean) to anon,authenticated;
notify pgrst,'reload schema';
commit;
