begin;
-- Lock registration throughout Storage INSERT to serialize cleanup/attachment.
create function task03_private.photo_upload_allowed(p_path text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.photos; u uuid:=task03_private.require_user();
begin
 select * into p from public.photos where object_path=p_path for share;
 return found and p.uploader_id=u and p.status='pending' and p.created_at>now()-interval '24 hours';
end $$;
revoke all on function task03_private.photo_upload_allowed(text) from public,anon,authenticated;
grant execute on function task03_private.photo_upload_allowed(text) to authenticated;
drop policy task03_photo_upload on storage.objects;
create policy task03_photo_upload on storage.objects for insert to authenticated with check(bucket_id='task03-reply-photos' and task03_private.photo_upload_allowed(name));
notify pgrst,'reload schema';
commit;
