begin;
create function mvp_private.session_live() returns boolean language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();s uuid;
begin
 if u is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then return false;end if;
 begin s:=(auth.jwt()->>'session_id')::uuid;exception when invalid_text_representation then return false;end;
 return s is not null and exists(select 1 from auth.sessions where id=s and user_id=u and (not_after is null or not_after>statement_timestamp())) and exists(select 1 from auth.users where id=u and phone_confirmed_at is not null);
end $$;
create function public.mvp_session_check() returns jsonb language plpgsql stable security definer set search_path='' as $$begin if not mvp_private.session_live() then raise exception using errcode='42501',message='REAL_LOGIN_REQUIRED';end if;return jsonb_build_object('valid',true);end $$;
create or replace function mailbox_private.require_user() returns uuid language plpgsql security definer set search_path='' as $$begin if not mvp_private.session_live() then raise exception using errcode='42501',message='REAL_LOGIN_REQUIRED';end if;return auth.uid();end $$;
create or replace function task03_private.require_user() returns uuid language plpgsql security definer set search_path='' as $$begin return mailbox_private.require_user();end $$;
alter policy wishes_visible on public.wishes using((owner_id=(select auth.uid()) and mvp_private.session_live()) or mvp_private.discoverable(id));
alter policy replies_participants on public.replies using(mvp_private.session_live() and (author_id=(select auth.uid()) or exists(select 1 from public.wishes w where w.id=wish_id and w.owner_id=(select auth.uid()))));
create or replace function task03_private.photo_readable(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select mvp_private.session_live() and exists(select 1 from public.photos p where p.object_path=p_path and (p.uploader_id=auth.uid() or (p.status='attached' and exists(select 1 from public.replies r join public.wishes w on w.id=r.wish_id where r.photo_id=p.id and w.owner_id=auth.uid()))))
$$;
create or replace function mvp_private.publication_upload(p_path text) returns boolean language sql security definer set search_path='' as $$select mvp_private.session_live() and exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id where p.object_path=p_path and p.author_id=auth.uid() and p.state='pending' and p.created_at>clock_timestamp()-interval '24 hours' and r.photo_visibility='public_authorized' and not r.legacy_test)$$;
create or replace function mvp_private.publication_delete(p_path text) returns boolean language sql stable security definer set search_path='' as $$select mvp_private.session_live() and exists(select 1 from mvp_private.publications p where p.object_path=p_path and p.author_id=auth.uid() and p.state in('pending','revoked'))$$;
create or replace function mvp_private.publication_read(p_path text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from mvp_private.publications p join public.replies r on r.id=p.reply_id where p.object_path=p_path and ((p.author_id=auth.uid() and mvp_private.session_live()) or (p.state='published' and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id))))$$;
revoke all on function mvp_private.session_live() from public;grant execute on function mvp_private.session_live() to anon,authenticated;
revoke all on function public.mvp_session_check() from public,anon;grant execute on function public.mvp_session_check() to authenticated;
notify pgrst,'reload schema';
commit;
