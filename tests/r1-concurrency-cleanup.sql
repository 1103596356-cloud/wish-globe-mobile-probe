begin;
select set_config('request.jwt.claims',jsonb_build_object('sub','e40975cd-c2cc-4a21-8c39-6768638291a0','role','authenticated','session_id',(select id from auth.sessions where user_id='e40975cd-c2cc-4a21-8c39-6768638291a0'order by created_at desc limit 1),'is_anonymous',false)::text,true);
select public.mvp_delete_wish(id)from public.wishes where id::text like'04713000-%' and owner_id='e40975cd-c2cc-4a21-8c39-6768638291a0';
update public.replies set legacy_test=true where id in('80fdc6ee-4640-4024-96ca-e64e8c6ceac4','5b17d22f-576d-4c55-b10f-cb7681697a44')and text='TEST_ONLY R1 generated image reply'and author_id='f87dbd60-0694-44d9-b6fb-e0ec79db575d';
delete from public.replies where author_id='04712000-0000-4000-8000-000000000003';
delete from public.photos where uploader_id='04712000-0000-4000-8000-000000000003';
-- This exact object is synthetic metadata inserted by r1-concurrency-fixtures.sql.
-- No Storage upload ever existed for this path; never use this for real files.
set local storage.allow_delete_query='true';
delete from storage.objects where id='04716000-0000-4000-8000-000000000005' and name='TEST_ONLY/R1/competitor-c.jpg';
set local storage.allow_delete_query='false';
delete from auth.sessions where user_id='04712000-0000-4000-8000-000000000003';
delete from auth.users where id='04712000-0000-4000-8000-000000000003'and phone='TEST_ONLY_R1_CONCURRENCY_C_NOT_A_PHONE';
select jsonb_build_object('users',(select count(*)from auth.users),'wishes',(select count(*)from public.wishes),'replies',(select count(*)from public.replies),'photos',(select count(*)from public.photos),'active_publications',(select count(*)from mvp_private.publications where state='published'),'derivative_objects',(select count(*)from storage.objects where bucket_id='task03-reply-photos'and name like'public-derivatives/%'),'remaining_C_rows',(select count(*)from auth.users where id='04712000-0000-4000-8000-000000000003'),'R1_pending',(select count(*)from public.photos where wish_id::text like'04713000-%'and status='pending')) cleanup;
commit;

