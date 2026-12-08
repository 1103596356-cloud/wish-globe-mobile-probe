-- Run read-only with the connected Supabase MCP before/after each real-user run.
-- No account creation, claim substitution or business writes.
select jsonb_build_object(
 'captured_at',now(),
 'counts',jsonb_build_object(
  'users',(select count(*) from auth.users),
  'verified_users',(select count(*) from auth.users where phone_confirmed_at is not null),
  'wishes',(select count(*) from public.wishes),
  'replies',(select count(*) from public.replies),
  'photos',(select count(*) from public.photos),
  'storage_objects',(select count(*) from storage.objects where bucket_id='task03-reply-photos')),
 'wish',(select to_jsonb(w)-'idempotency_key' from public.wishes w where id='bbc8fc25-747b-4604-a77a-6ea1519519c1'),
 'reply',(select to_jsonb(r)-'idempotency_key' from public.replies r where id='f0979edf-9577-48fa-bdb2-067628462dde'),
 'photo',(select jsonb_build_object('id',id,'wish_id',wish_id,'status',status,'processing_status',processing_status,'sha256',sha256,'byte_size',byte_size) from public.photos where id='805408fe-9a3d-4277-b91e-70c003b2ee2d'),
 'bucket_private',(select not public from storage.buckets where id='task03-reply-photos')) as database_snapshot;
