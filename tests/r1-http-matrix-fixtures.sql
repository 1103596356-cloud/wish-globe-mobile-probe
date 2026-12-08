begin;
-- Explicit R1 fixtures owned by real test A; not real-user content. C photos are
-- relational placeholders for full-state counting, NOT real uploaded files.
select set_config('request.jwt.claims',jsonb_build_object('sub','f87dbd60-0694-44d9-b6fb-e0ec79db575d','role','authenticated','session_id',(select id from auth.sessions where user_id='f87dbd60-0694-44d9-b6fb-e0ec79db575d'order by created_at desc limit 1),'is_anonymous',false)::text,true);
insert into public.wishes(id,owner_id,text,region_code,status,idempotency_key,reply_limit,receive_days)select('04718000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'f87dbd60-0694-44d9-b6fb-e0ec79db575d','TEST_ONLY R1 HTTP matrix '||i,'cn/shandong/qingdao/shinan',case when i in(1,8)then'draft'else'published'end,('04718100-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,5,30 from generate_series(1,8)i;
select public.mvp_manage_wish('04718000-0000-4000-8000-000000000003','{"accepting_replies":false}');
set local session_replication_role=replica;
update public.wishes set first_published_at=statement_timestamp()-interval'40days',receive_started_at=statement_timestamp()-interval'40days',expires_at=statement_timestamp()-interval'10days'where id='04718000-0000-4000-8000-000000000004';
set local session_replication_role=origin;
insert into public.photos(id,uploader_id,wish_id,object_path,request_id,status,processing_status,sha256,byte_size,processed_at)select('04718200-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'04712000-0000-4000-8000-000000000003','04718000-0000-4000-8000-000000000005','TEST_ONLY/R1/http-matrix-'||i||'.jpg',gen_random_uuid(),'attached','verified',repeat('a',64),100,clock_timestamp()from generate_series(1,5)i;
insert into public.replies(id,wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key)select('04718300-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'04718000-0000-4000-8000-000000000005','04712000-0000-4000-8000-000000000003','TEST_ONLY R1 HTTP full-state metadata',current_date,('04718200-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'private',gen_random_uuid()from generate_series(1,5)i;
select public.mvp_manage_wish('04718000-0000-4000-8000-000000000006','{"status":"withdrawn"}');select public.mvp_delete_wish('04718000-0000-4000-8000-000000000007');
commit;
