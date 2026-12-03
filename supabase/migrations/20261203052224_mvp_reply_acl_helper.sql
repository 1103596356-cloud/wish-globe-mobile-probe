begin;
create function mvp_private.reply_participant(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select mvp_private.session_live() and exists(select 1 from public.replies r join public.wishes w on w.id=r.wish_id where r.id=p_id and (r.author_id=auth.uid() or w.owner_id=auth.uid()))$$;
revoke all on function mvp_private.reply_participant(uuid) from public,anon;grant execute on function mvp_private.reply_participant(uuid) to authenticated;
alter policy replies_participants on public.replies using(mvp_private.reply_participant(id));
notify pgrst,'reload schema';
commit;
