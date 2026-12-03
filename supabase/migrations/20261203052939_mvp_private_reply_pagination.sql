begin;
create function public.mvp_private_replies(p_wish_id uuid,p_limit integer default 21,p_before timestamptz default null,p_before_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=mailbox_private.require_user();a jsonb;
begin
 if p_wish_id is null or p_limit is null or p_limit not between 1 and 51 or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(
 select r.id,r.wish_id,r.text,r.taken_on,r.photo_id,r.photo_visibility,r.created_at,w.owner_id=u is_recipient
 from public.replies r join public.wishes w on w.id=r.wish_id where r.wish_id=p_wish_id and not r.legacy_test and(r.author_id=u or w.owner_id=u) and(p_before is null or(r.created_at,r.id)<(p_before,p_before_id)) order by r.created_at desc,r.id desc limit p_limit)q;return a;
end $$;
revoke all on function public.mvp_private_replies(uuid,integer,timestamptz,uuid) from public,anon;grant execute on function public.mvp_private_replies(uuid,integer,timestamptz,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
