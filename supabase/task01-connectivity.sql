-- Task 01 only. Run exclusively on fpxihvyjajswouvztwwa (wish-globe-mvp-test-01).
-- No wish/reply/profile business tables, no production API, no production data.
begin;
create function public.stage01_probe()
returns jsonb
language sql stable security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'stage', 'task-01',
    'database_time', now(),
    'user_id', auth.uid(),
    'database', current_database()
  );
$function$;
revoke all on function public.stage01_probe() from public, anon;
grant execute on function public.stage01_probe() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mvp-connectivity-test', 'mvp-connectivity-test', false, 102400, array['image/png','image/jpeg']);

create policy stage01_probe_insert on storage.objects for insert to authenticated
with check (bucket_id = 'mvp-connectivity-test' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy stage01_probe_select on storage.objects for select to authenticated
using (bucket_id = 'mvp-connectivity-test' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy stage01_probe_delete on storage.objects for delete to authenticated
using (bucket_id = 'mvp-connectivity-test' and (storage.foldername(name))[1] = (select auth.uid())::text);
notify pgrst, 'reload schema';
commit;

