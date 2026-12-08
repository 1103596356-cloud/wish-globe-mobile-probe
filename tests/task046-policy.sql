-- Task04.6 independent database assertions. Synthetic A/B/C Auth/session fixtures
-- and relational/Storage metadata only. This is NOT a signed-JWT/real SMS test.
-- Everything, including temporary Auth rows, is rolled back. No file upload.
begin;
set local statement_timeout='45s';
create temporary table checks(name text,passed boolean,detail text);grant all on checks to authenticated,anon;
create temporary table fixture(k text primary key,v jsonb);grant all on fixture to authenticated,anon;
create function pg_temp.ok(n text,b boolean,d text default '') returns void language sql as $$insert into checks values(n,coalesce(b,false),d)$$;
create function pg_temp.denied(n text,q text,expected text) returns void language plpgsql as $$declare matches boolean;begin begin execute q;perform pg_temp.ok(n,false,'unexpected success');exception when others then select bool_or(position(value in sqlerrm)>0) into matches from unnest(string_to_array(expected,'|'))value;perform pg_temp.ok(n,matches,sqlstate||':'||sqlerrm);end;end $$;
create function pg_temp.put(k text,v jsonb) returns void language sql as $$insert into fixture values(k,v) on conflict(k)do update set v=excluded.v$$;
create function pg_temp.id(k text) returns uuid language sql stable as $$select(v->>'id')::uuid from fixture where fixture.k=$1$$;
insert into auth.users(id,phone,phone_confirmed_at,role,aud,created_at,updated_at)values
 ('04660000-0000-4000-8000-0000000000a1','NOT_A_REAL_PHONE_046_A',now(),'authenticated','authenticated',now(),now()),
 ('04660000-0000-4000-8000-0000000000b1','NOT_A_REAL_PHONE_046_B',now(),'authenticated','authenticated',now(),now()),
 ('04660000-0000-4000-8000-0000000000c1','NOT_A_REAL_PHONE_046_C',now(),'authenticated','authenticated',now(),now());
insert into auth.sessions(id,user_id,created_at,updated_at)values
 ('04661000-0000-4000-8000-0000000000a1','04660000-0000-4000-8000-0000000000a1',now(),now()),
 ('04661000-0000-4000-8000-0000000000b1','04660000-0000-4000-8000-0000000000b1',now(),now()),
 ('04661000-0000-4000-8000-0000000000c1','04660000-0000-4000-8000-0000000000c1',now(),now());
create function pg_temp.claim(who text)returns void language plpgsql security definer as $$declare u uuid;s uuid;begin
 if who='anon' then perform set_config('request.jwt.claims','{"role":"anon"}',true);return;end if;
 u:=case who when 'B' then '04660000-0000-4000-8000-0000000000b1'::uuid when 'C' then '04660000-0000-4000-8000-0000000000c1'::uuid else '04660000-0000-4000-8000-0000000000a1'::uuid end;
 s:=case who when 'B' then '04661000-0000-4000-8000-0000000000b1'::uuid when 'C' then '04661000-0000-4000-8000-0000000000c1'::uuid when 'expired' then '00000000-0000-4000-8000-000000000000'::uuid else '04661000-0000-4000-8000-0000000000a1'::uuid end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated','session_id',s,'is_anonymous',false)::text,true);end $$;
select pg_temp.claim('A');set local role authenticated;
select pg_temp.ok('synthetic_A_session_valid',public.mvp_session_check()->>'valid'='true');
-- Independent text boundary oracle, not mirroring a production length helper.
do $$declare n integer;r jsonb;begin foreach n in array array[0,1,300,301,499,500,501]loop begin
 r:=public.task02_publish_wish(repeat('愿',n),'cn/shandong/qingdao/shinan',gen_random_uuid());
 perform pg_temp.ok('wish_length_'||n,n between 1 and 500 and char_length(r->>'text')=n);
 exception when others then perform pg_temp.ok('wish_length_'||n,n in(0,501) and sqlstate in('23514','22023'),sqlstate||':'||sqlerrm);end;end loop;end $$;
select pg_temp.ok('english_500_kept',public.task02_publish_wish(repeat('a',500),'cn/shandong/qingdao/shinan',gen_random_uuid())->>'text'=repeat('a',500));
select pg_temp.ok('emoji_500_codepoints_not_UTF16',public.task02_publish_wish(repeat('😀',500),'cn/shandong/qingdao/shinan',gen_random_uuid())->>'text'=repeat('😀',500));
select pg_temp.ok('combining_500_not_NFC',public.task02_publish_wish(repeat(U&'e\0301',250),'cn/shandong/qingdao/shinan',gen_random_uuid())->>'text'=repeat(U&'e\0301',250));
select pg_temp.ok('ZWJ_counts_each_codepoint',char_length(public.task02_publish_wish(repeat('👩‍💻',166)||'ab','cn/shandong/qingdao/shinan',gen_random_uuid())->>'text')=500);
select pg_temp.denied('combining_502_rejected',$q$select public.task02_publish_wish(repeat(U&'e\0301',251),'cn/shandong/qingdao/shinan',gen_random_uuid())$q$,'text|TEXT|INVALID');
select pg_temp.ok('unicode_trim_same_rule',public.task02_publish_wish(U&'\FEFF\00A0'||repeat('中',500)||U&'\3000','cn/shandong/qingdao/shinan',gen_random_uuid())->>'text'=repeat('中',500));
select pg_temp.denied('whitespace_only_published_rejected',$q$select public.task02_publish_wish(U&'\FEFF\00A0\3000','cn/shandong/qingdao/shinan',gen_random_uuid())$q$,'text|TEXT|INVALID');
select pg_temp.put('draft',public.task02_publish_wish('','cn/shandong/qingdao/shinan','04662000-0000-4000-8000-000000000001','draft',5,30));
select pg_temp.ok('new_draft_empty_no_clock',(select v->>'text'='' and v->>'first_published_at' is null and v->>'receive_started_at' is null and v->>'expires_at' is null and v->>'publication_time_basis'='unpublished' from fixture where k='draft'));
reset role;
-- Change only this isolated draft's creation clock, representing waiting one day.
set local session_replication_role=replica;
with t as materialized(select clock_timestamp()-interval'1 day' anchor)update public.wishes set created_at=t.anchor,updated_at=t.anchor from t where id=pg_temp.id('draft');
set local session_replication_role=origin;
select pg_temp.claim('A');set local role authenticated;
select pg_temp.put('first_publish',public.mvp_manage_wish(pg_temp.id('draft'),'{"text":"day-later draft","status":"published"}'));
select pg_temp.ok('draft_next_day_publishes_at_server_now',(select (v->>'first_published_at')::timestamptz>clock_timestamp()-interval'10 seconds' and (v->>'first_published_at')::timestamptz>(v->>'created_at')::timestamptz+interval'23 hours' and v->>'publication_time_basis'='verified' from fixture where k='first_publish'));
select pg_temp.ok('expiry_first_publish_plus_30',(select(v->>'expires_at')::timestamptz=(v->>'receive_started_at')::timestamptz+interval'30 days' and v->>'first_published_at'=v->>'receive_started_at' from fixture where k='first_publish'));
select public.mvp_manage_wish(pg_temp.id('draft'),'{"accepting_replies":false}');
select pg_temp.ok('pause_status_explicit',public.mvp_manage_wish(pg_temp.id('draft'))->>'discovery_state'='paused');
select public.mvp_manage_wish(pg_temp.id('draft'),'{"accepting_replies":true,"receive_days":90}');
select pg_temp.ok('extend_90_preserves_anchor',public.mvp_manage_wish(pg_temp.id('draft'))->>'first_published_at'=(select v->>'first_published_at' from fixture where k='first_publish'));
select pg_temp.ok('extend_90_uses_first_anchor',(public.mvp_manage_wish(pg_temp.id('draft'))->>'expires_at')::timestamptz=(select(v->>'first_published_at')::timestamptz+interval'90 days' from fixture where k='first_publish'));
select public.mvp_manage_wish(pg_temp.id('draft'),'{"receive_days":30}');
select pg_temp.ok('shorten_30_same_anchor',(public.mvp_manage_wish(pg_temp.id('draft'))->>'expires_at')::timestamptz=(select(v->>'first_published_at')::timestamptz+interval'30 days' from fixture where k='first_publish'));
select public.mvp_manage_wish(pg_temp.id('draft'),'{"receive_days":null}');
select pg_temp.ok('permanent_keeps_first_time',public.mvp_manage_wish(pg_temp.id('draft'))->>'expires_at' is null and public.mvp_manage_wish(pg_temp.id('draft'))->>'first_published_at'=(select v->>'first_published_at' from fixture where k='first_publish'));
select public.mvp_manage_wish(pg_temp.id('draft'),'{"receive_days":30}');
select pg_temp.denied('old_draft_create_replay_cannot_reset_clock',$q$select public.task02_publish_wish('','cn/shandong/qingdao/shinan','04662000-0000-4000-8000-000000000001','draft',5,30)$q$,'REQUEST_CONFLICT');
select pg_temp.ok('replay_did_not_reset_clock',public.mvp_manage_wish(pg_temp.id('draft'))->>'first_published_at'=(select v->>'first_published_at' from fixture where k='first_publish'));
reset role;
select pg_temp.ok('legacy_timestamp_not_fabricated',count(*)>0 and bool_and(first_published_at is null and receive_started_at=created_at)) from public.wishes where publication_time_basis='legacy_created_at';
select pg_temp.ok('legacy_draft_uncertainty_explicit',count(*)>0 and bool_and(first_published_at is null and receive_started_at is null and expires_at is null)) from public.wishes where publication_time_basis='legacy_draft_unconfirmed';
-- Expiry boundary is isolated fixture data; production cannot overwrite clocks.
set local session_replication_role=replica;
with t as materialized(select clock_timestamp()-interval'30 days 1 second' anchor)update public.wishes set first_published_at=t.anchor,receive_started_at=t.anchor,expires_at=t.anchor+interval'30 days' from t where id=pg_temp.id('draft');
set local session_replication_role=origin;
select pg_temp.claim('A');set local role authenticated;
select pg_temp.ok('expired_state_explicit',public.mvp_manage_wish(pg_temp.id('draft'))->>'discovery_state'='expired' and not(public.mvp_manage_wish(pg_temp.id('draft'))->>'can_receive_replies')::boolean);
select public.mvp_manage_wish(pg_temp.id('draft'),'{"accepting_replies":false}');select public.mvp_manage_wish(pg_temp.id('draft'),'{"accepting_replies":true}');
select pg_temp.ok('resume_cannot_bypass_expiry',public.mvp_manage_wish(pg_temp.id('draft'))->>'discovery_state'='expired');
select public.mvp_manage_wish(pg_temp.id('draft'),'{"receive_days":90}');
select pg_temp.ok('legitimate_extension_reopens',public.mvp_manage_wish(pg_temp.id('draft'))->>'discovery_state'='open');
select pg_temp.put('target',public.task02_publish_wish('046 target original private-related body','cn/shandong/qingdao/shibei','04662000-0000-4000-8000-000000000002','published',5,null));
select pg_temp.put('sent_expected',to_jsonb(jsonb_array_length(public.mvp_my_wishes(50))));
reset role;
-- The target was created more recently but sent earlier than the day-old draft.
-- Restore this synthetic fixture's original verified anchor after the preceding
-- expiry-boundary test; do not accidentally ask a 30-day-old send to sort newest.
-- Only this transaction's synthetic row changes; all changes roll back.
set local session_replication_role=replica;
update public.wishes set first_published_at=(select(v->>'first_published_at')::timestamptz from fixture where k='first_publish'),receive_started_at=(select(v->>'receive_started_at')::timestamptz from fixture where k='first_publish'),expires_at=(select(v->>'receive_started_at')::timestamptz+interval'30 days' from fixture where k='first_publish') where id=pg_temp.id('draft');
set local session_replication_role=origin;
-- This forces sent_at order to differ from creation order, without wall sleeps.
set local session_replication_role=replica;
with t as materialized(select clock_timestamp()-interval'1 hour' anchor)update public.wishes set created_at=t.anchor,updated_at=t.anchor,first_published_at=t.anchor,receive_started_at=t.anchor from t where id=pg_temp.id('target');
set local session_replication_role=origin;
select pg_temp.claim('A');set local role authenticated;
select pg_temp.put('sent_page',public.mvp_mailbox_list('sent',1));
select pg_temp.ok('sent_order_uses_first_send_not_draft_creation',(select ord from jsonb_array_elements(public.mvp_mailbox_list('sent',30)->'rows')with ordinality x(item,ord) where item->>'id'=pg_temp.id('draft')::text)<(select ord from jsonb_array_elements(public.mvp_mailbox_list('sent',30)->'rows')with ordinality x(item,ord) where item->>'id'=pg_temp.id('target')::text));
select pg_temp.ok('sent_sort_precondition_old_draft',(public.mvp_manage_wish(pg_temp.id('draft'))->>'created_at')::timestamptz<(public.mvp_manage_wish(pg_temp.id('target'))->>'created_at')::timestamptz);
select pg_temp.ok('sent_cursor_encodes_sent_at',(select(v->'next_cursor'->>'created_at')::timestamptz=(v->'rows'->0->>'sent_at')::timestamptz from fixture where k='sent_page'));
select pg_temp.ok('sent_cursor_next_page_no_repeat',(public.mvp_mailbox_list('sent',1,(select(v->'next_cursor'->>'created_at')::timestamptz from fixture where k='sent_page'),(select(v->'next_cursor'->>'id')::uuid from fixture where k='sent_page'))->'rows'->0->>'id')<>(select v->'rows'->0->>'id' from fixture where k='sent_page'));
reset role;
-- Metadata fixtures: two historical B replies, one C reply, one excluded legacy.
insert into public.photos(id,uploader_id,wish_id,object_path,request_id,status,processing_status,processed_at,sha256,byte_size)values
 ('04663000-0000-4000-8000-000000000001','04660000-0000-4000-8000-0000000000b1',pg_temp.id('target'),'TEST_ONLY/task046-b1.jpg',gen_random_uuid(),'attached','verified',now(),repeat('a',64),100),
 ('04663000-0000-4000-8000-000000000002','04660000-0000-4000-8000-0000000000b1',pg_temp.id('target'),'TEST_ONLY/task046-b2.jpg',gen_random_uuid(),'attached','verified',now(),repeat('b',64),100),
 ('04663000-0000-4000-8000-000000000003','04660000-0000-4000-8000-0000000000c1',pg_temp.id('target'),'TEST_ONLY/task046-c1.jpg',gen_random_uuid(),'attached','verified',now(),repeat('c',64),100),
 ('04663000-0000-4000-8000-000000000004','04660000-0000-4000-8000-0000000000a1',pg_temp.id('target'),'TEST_ONLY/task046-legacy.jpg',gen_random_uuid(),'attached','verified',now(),repeat('d',64),100);
insert into public.replies(id,wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key,created_at,legacy_test)values
 ('04664000-0000-4000-8000-000000000001',pg_temp.id('target'),'04660000-0000-4000-8000-0000000000b1','B old one',current_date,'04663000-0000-4000-8000-000000000001','public_authorized',gen_random_uuid(),now()-interval'16 days',false),
 ('04664000-0000-4000-8000-000000000002',pg_temp.id('target'),'04660000-0000-4000-8000-0000000000b1','',current_date,'04663000-0000-4000-8000-000000000002','public_authorized',gen_random_uuid(),now()-interval'8 days',false),
 ('04664000-0000-4000-8000-000000000003',pg_temp.id('target'),'04660000-0000-4000-8000-0000000000c1','C newest',current_date,'04663000-0000-4000-8000-000000000003','public_authorized',gen_random_uuid(),now()-interval'1 minute',false),
 ('04664000-0000-4000-8000-000000000004',pg_temp.id('target'),'04660000-0000-4000-8000-0000000000a1','legacy self',current_date,'04663000-0000-4000-8000-000000000004','public_authorized',gen_random_uuid(),now(),true);
insert into storage.objects(id,bucket_id,name,metadata)values
 ('04665000-0000-4000-8000-000000000001','task03-reply-photos','TEST_ONLY/task046-b1.jpg','{"mimetype":"image/jpeg","size":100}'),
 ('04665000-0000-4000-8000-000000000002','task03-reply-photos','TEST_ONLY/task046-b2.jpg','{"mimetype":"image/jpeg","size":100}'),
 ('04665000-0000-4000-8000-000000000003','task03-reply-photos','TEST_ONLY/task046-c1.jpg','{"mimetype":"image/jpeg","size":100}');
insert into mvp_private.publications(id,reply_id,author_id,request_id,object_path,people_policy,state,published_at,sha256,byte_size,trusted_processor_version)values
 ('04666000-0000-4000-8000-000000000001','04664000-0000-4000-8000-000000000001','04660000-0000-4000-8000-0000000000b1',gen_random_uuid(),'public-derivatives/04666000-0000-4000-8000-000000000001.jpg','no_people','published',now()-interval'3 minutes',repeat('a',64),100,2),
 ('04666000-0000-4000-8000-000000000002','04664000-0000-4000-8000-000000000002','04660000-0000-4000-8000-0000000000b1',gen_random_uuid(),'public-derivatives/04666000-0000-4000-8000-000000000002.jpg','no_people','published',now()-interval'2 minutes',repeat('b',64),100,null),
 ('04666000-0000-4000-8000-000000000003','04664000-0000-4000-8000-000000000003','04660000-0000-4000-8000-0000000000c1',gen_random_uuid(),'public-derivatives/04666000-0000-4000-8000-000000000003.jpg','no_people','published',now()-interval'1 minute',repeat('c',64),100,2),
 ('04666000-0000-4000-8000-000000000004','04664000-0000-4000-8000-000000000004','04660000-0000-4000-8000-0000000000a1',gen_random_uuid(),'public-derivatives/04666000-0000-4000-8000-000000000004.jpg','no_people','published',now(),repeat('d',64),100,2);
-- Complete trusted-object metadata pointers; no bytes/files are uploaded.
insert into storage.objects(id,bucket_id,name,metadata)values
 ('04667000-0000-4000-8000-000000000001','task03-reply-photos','public-derivatives/04666000-0000-4000-8000-000000000001.jpg','{"mimetype":"image/jpeg","size":100}'),
 ('04667000-0000-4000-8000-000000000002','task03-reply-photos','public-derivatives/04666000-0000-4000-8000-000000000002.jpg','{"mimetype":"image/jpeg","size":100}'),
 ('04667000-0000-4000-8000-000000000003','task03-reply-photos','public-derivatives/04666000-0000-4000-8000-000000000003.jpg','{"mimetype":"image/jpeg","size":100}'),
 ('04667000-0000-4000-8000-000000000004','task03-reply-photos','public-derivatives/04666000-0000-4000-8000-000000000004.jpg','{"mimetype":"image/jpeg","size":100}');
update public.photos set verified_object_id='04665000-0000-4000-8000-000000000001' where id='04663000-0000-4000-8000-000000000001';
update public.photos set verified_object_id='04665000-0000-4000-8000-000000000002' where id='04663000-0000-4000-8000-000000000002';
update public.photos set verified_object_id='04665000-0000-4000-8000-000000000003' where id='04663000-0000-4000-8000-000000000003';
update mvp_private.publications p set verified_object_id=o.id from storage.objects o where p.object_path=o.name and p.id in('04666000-0000-4000-8000-000000000001','04666000-0000-4000-8000-000000000002','04666000-0000-4000-8000-000000000003','04666000-0000-4000-8000-000000000004')and o.bucket_id='task03-reply-photos';
select pg_temp.claim('anon');set local role anon;
select pg_temp.ok('public_count_excludes_private_old_and_legacy',(public.mvp_public_wishes('global',1,null,null,pg_temp.id('target'))->0->>'public_reply_count')::int=2);
select pg_temp.put('public_page',public.mvp_public_reply_page('global',pg_temp.id('target'),1));
select pg_temp.ok('public_page_total_not_page_size',(select(v->>'total_count')::int=2 and jsonb_array_length(v->'rows')=1 from fixture where k='public_page'));
select pg_temp.ok('public_count_no_internal_identity',not (public.mvp_public_wishes('global',1,null,null,pg_temp.id('target'))->0 ?| array['owner_id','idempotency_key','reply_count']));
select pg_temp.ok('public_page_cursor_total_unchanged',(public.mvp_public_reply_page('global',pg_temp.id('target'),1,(select(v->'rows'->0->>'created_at')::timestamptz from fixture where k='public_page'),(select(v->'rows'->0->>'id')::uuid from fixture where k='public_page'))->>'total_count')::int=2);
select pg_temp.ok('empty_public_count_zero',(public.mvp_public_reply_page('global','04662000-0000-4000-8000-000000009999',1)->>'total_count')::int=0);
select pg_temp.denied('old_public_media_version_rejected',$q$select public.mvp_publication_media('04666000-0000-4000-8000-000000000002')$q$,'PUBLICATION_NOT_PUBLIC');
reset role;update mvp_private.publications set state='revoked' where id='04666000-0000-4000-8000-000000000001';
select pg_temp.claim('anon');set local role anon;
select pg_temp.ok('revoke_public_count_sync',(public.mvp_public_wishes('global',1,null,null,pg_temp.id('target'))->0->>'public_reply_count')::int=1 and (public.mvp_public_reply_page('global',pg_temp.id('target'))->>'total_count')::int=1);
reset role;update mvp_private.publications set state='published' where id='04666000-0000-4000-8000-000000000001';
select pg_temp.claim('A');set local role authenticated;
select pg_temp.ok('summary_unread_count_alias',(public.task04_mailbox_summary()->>'unread_reply_count')::int=3 and (public.task04_mailbox_summary()->>'unread_count')::int=3);
select pg_temp.ok('unread_senders_distinct_two',(public.task04_mailbox_summary()->>'unread_sender_count')::int=2);
select pg_temp.ok('summary_does_not_expose_sender_identity',not(public.task04_mailbox_summary() ?| array['author_id','owner_id','sender_ids','sender_id']));
select pg_temp.ok('received_does_not_expose_sender_identity',not(public.mvp_mailbox_list('received',1)->'rows'->0 ?| array['author_id','owner_id','recipient_id']));
select pg_temp.ok('latest_unread_deterministic',public.task04_mailbox_summary()->>'latest_unread_reply_id'='04664000-0000-4000-8000-000000000003');
select pg_temp.ok('summary_all_tab_counts',(public.task04_mailbox_summary()->>'received_count')::int=3 and (public.task04_mailbox_summary()->>'replied_count')::int=0 and(public.task04_mailbox_summary()->>'sent_count')::int=(select(v#>>'{}')::int from fixture where k='sent_expected'));
select pg_temp.put('received_page',public.mvp_mailbox_list('received',1,null,null,pg_temp.id('target'),true));
select pg_temp.ok('received_unread_total_untruncated',(select(v->>'total_count')::int=3 and jsonb_array_length(v->'rows')=1 from fixture where k='received_page'));
select pg_temp.ok('received_cursor_total_untruncated',(public.mvp_mailbox_list('received',1,(select(v->'rows'->0->>'created_at')::timestamptz from fixture where k='received_page'),(select(v->'rows'->0->>'id')::uuid from fixture where k='received_page'),pg_temp.id('target'),true)->>'total_count')::int=3);
select public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001');
select pg_temp.ok('preview_does_not_mark_read',(public.task04_mailbox_summary()->>'unread_reply_count')::int=3);
select pg_temp.ok('recipient_photo_visible_before_delete',count(*)=1)from public.photos where id='04663000-0000-4000-8000-000000000001';
select pg_temp.ok('recipient_Storage_visible_before_delete',count(*)=1)from storage.objects where name='TEST_ONLY/task046-b1.jpg';
reset role;select pg_temp.claim('B');set local role authenticated;
select public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001');
select pg_temp.denied('sender_cannot_mark_owner_read',$q$select public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000001')$q$,'MAILBOX_READ_FORBIDDEN');
reset role;select pg_temp.claim('C');set local role authenticated;
select pg_temp.ok('synthetic_C_session_valid',public.mvp_session_check()->>'valid'='true');
select pg_temp.denied('C_unrelated_to_B_reply_cannot_read',$q$select public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')$q$,'MAILBOX_REPLY_NOT_FOUND');
select pg_temp.ok('C_unrelated_photo_hidden',count(*)=0)from public.photos where id='04663000-0000-4000-8000-000000000001';
select pg_temp.ok('C_unrelated_Storage_hidden',count(*)=0)from storage.objects where name='TEST_ONLY/task046-b1.jpg';
reset role;select pg_temp.claim('A');set local role authenticated;
select pg_temp.ok('sender_preview_did_not_mark',(public.task04_mailbox_summary()->>'unread_reply_count')::int=3);
select pg_temp.put('read1',public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000001'));
select pg_temp.ok('read_one_still_two_senders',(public.task04_mailbox_summary()->>'unread_reply_count')::int=2 and (public.task04_mailbox_summary()->>'unread_sender_count')::int=2);
select pg_temp.ok('read_one_unread_filter_total_two',(public.mvp_mailbox_list('received',1,null,null,pg_temp.id('target'),true)->>'total_count')::int=2);
select pg_temp.ok('repeat_read_first_time_preserved',public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000001')->>'read_at'=(select v->>'read_at' from fixture where k='read1'));
select public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000002');
select pg_temp.ok('read_second_dedup_now_one_sender',(public.task04_mailbox_summary()->>'unread_reply_count')::int=1 and (public.task04_mailbox_summary()->>'unread_sender_count')::int=1);
select public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000003');
select pg_temp.ok('no_unread_zero_and_null',(public.task04_mailbox_summary()->>'unread_count')::int=0 and (public.task04_mailbox_summary()->>'unread_reply_count')::int=0 and (public.task04_mailbox_summary()->>'unread_sender_count')::int=0 and public.task04_mailbox_summary()->>'latest_unread_reply_id' is null);
select pg_temp.ok('empty_unread_page_real_zero',(public.mvp_mailbox_list('received',1,null,null,pg_temp.id('target'),true)->>'total_count')::int=0);
select pg_temp.put('delete_ack',public.mvp_delete_wish(pg_temp.id('target')));
select pg_temp.ok('delete_is_explicit_state',(select v->>'status'='deleted' and v->>'deleted_at' is not null and not(v ?| array['text','owner_id','idempotency_key']) and jsonb_typeof(v->'public_derivative_cleanup_required')='boolean' and(v->>'public_derivative_cleanup_required')::boolean from fixture where k='delete_ack'));
select pg_temp.ok('delete_idempotent_same_time',public.mvp_delete_wish(pg_temp.id('target'))->>'deleted_at'=(select v->>'deleted_at' from fixture where k='delete_ack'));
select pg_temp.denied('deleted_owner_manage_get_denied',$q$select public.mvp_manage_wish(pg_temp.id('target'))$q$,'WISH_DELETED');
select pg_temp.denied('deleted_patch_cannot_restore',$q$select public.mvp_manage_wish(pg_temp.id('target'),'{"status":"published","accepting_replies":true}')$q$,'WISH_DELETED');
select pg_temp.denied('legacy_publish_replay_cannot_restore',$q$select public.task02_publish_wish('046 target original private-related body','cn/shandong/qingdao/shibei','04662000-0000-4000-8000-000000000002','published',5,null)$q$,'WISH_DELETED');
select pg_temp.ok('deleted_not_in_owner_management',not(public.mvp_my_wishes(50) @> jsonb_build_array(jsonb_build_object('id',pg_temp.id('target')))));
select pg_temp.ok('deleted_not_in_owner_sent',not(public.mvp_mailbox_list('sent',30)->'rows' @> jsonb_build_array(jsonb_build_object('id',pg_temp.id('target')))));
select pg_temp.ok('deleted_received_empty_and_count_zero',(public.mvp_mailbox_list('received',30,null,null,pg_temp.id('target'),false)->>'total_count')::int=0 and public.mvp_mailbox_list('received',30,null,null,pg_temp.id('target'),false)->'rows'='[]'::jsonb);
select pg_temp.ok('deleted_not_in_normal_REST_wish',count(*)=0)from public.wishes where id=pg_temp.id('target');
select pg_temp.ok('deleted_not_in_normal_REST_replies',count(*)=0)from public.replies where wish_id=pg_temp.id('target') and author_id<>'04660000-0000-4000-8000-0000000000a1';
select pg_temp.ok('deleted_recipient_photo_hidden',count(*)=0)from public.photos where id='04663000-0000-4000-8000-000000000001';
select pg_temp.ok('deleted_recipient_Storage_hidden',count(*)=0)from storage.objects where name='TEST_ONLY/task046-b1.jpg';
select pg_temp.denied('deleted_recipient_detail_hidden',$q$select public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')$q$,'MAILBOX_REPLY_NOT_FOUND');
select pg_temp.denied('deleted_recipient_mark_denied',$q$select public.task04_mailbox_mark_read('04664000-0000-4000-8000-000000000001')$q$,'MAILBOX_READ_FORBIDDEN');
select pg_temp.ok('deleted_no_received_or_unread_summary',(public.task04_mailbox_summary()->>'received_count')::int=0 and(public.task04_mailbox_summary()->>'unread_reply_count')::int=0 and(public.task04_mailbox_summary()->>'unread_sender_count')::int=0);
reset role;select pg_temp.claim('B');set local role authenticated;
select pg_temp.ok('sender_retains_two_replies_total',(public.mvp_mailbox_list('replied',1)->>'total_count')::int=2);
select pg_temp.ok('sender_gets_deleted_parent_placeholder',public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')->>'wish_text' is null and public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')->>'wish_deleted'='true' and public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')->>'wish_status'='deleted');
select pg_temp.ok('sender_keeps_own_text_and_photo',public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')->>'text'='B old one' and public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')->>'photo_id'='04663000-0000-4000-8000-000000000001');
select pg_temp.ok('sender_not_shown_recipient_receipt',not(public.task04_mailbox_reply('04664000-0000-4000-8000-000000000001')?'read_at'));
select pg_temp.ok('sender_private_photo_retained',count(*)=1)from public.photos where id='04663000-0000-4000-8000-000000000001';
select pg_temp.ok('sender_Storage_retained',count(*)=1)from storage.objects where name='TEST_ONLY/task046-b1.jpg';
select pg_temp.denied('sender_cannot_change_deleted_parent',$q$select public.mvp_manage_wish(pg_temp.id('target'),'{"status":"published"}')$q$,'WISH_NOT_OWN');
select pg_temp.denied('sender_new_reply_to_deleted_denied',$q$select public.task03_submit_reply(pg_temp.id('target'),gen_random_uuid(),'new',current_date,'private',gen_random_uuid())$q$,'WISH_NOT_RECEIVING');
select pg_temp.denied('sender_photo_prepare_deleted_denied',$q$select public.task03_prepare_photo(pg_temp.id('target'),gen_random_uuid())$q$,'WISH_NOT_RECEIVING');
select pg_temp.denied('sender_cannot_republish_deleted_parent',$q$select public.mvp_prepare_publication('04664000-0000-4000-8000-000000000001',gen_random_uuid(),'no_people',true)$q$,'WISH_NOT_RECEIVING|PUBLICATION_NOT_PUBLIC');
select pg_temp.denied('confirm_cannot_resurrect_revoked_publication',$q$select public.mvp_confirm_publication('04666000-0000-4000-8000-000000000001',repeat('a',64),100,repeat('0',64))$q$,'PUBLICATION_NOT_OWN|WISH_NOT_RECEIVING|PUBLICATION_NOT_PUBLIC');
reset role;select pg_temp.claim('C');set local role authenticated;
select pg_temp.denied('C_cannot_delete_A_wish',$q$select public.mvp_delete_wish(pg_temp.id('target'))$q$,'WISH_NOT_OWN');
select pg_temp.ok('C_never_gets_B_photo_after_delete',count(*)=0)from public.photos where id='04663000-0000-4000-8000-000000000001';
reset role;select pg_temp.claim('anon');set local role anon;
select pg_temp.ok('deleted_not_in_public_detail',public.mvp_public_wishes('global',1,null,null,pg_temp.id('target'))='[]'::jsonb);
select pg_temp.ok('deleted_public_count_zero',(public.mvp_public_reply_page('global',pg_temp.id('target'),1)->>'total_count')::int=0);
select pg_temp.denied('deleted_public_image_denied',$q$select public.mvp_publication_media('04666000-0000-4000-8000-000000000001')$q$,'PUBLICATION_NOT_PUBLIC');
select pg_temp.denied('anon_mailbox_denied','select public.task04_mailbox_summary()','permission denied');
select pg_temp.denied('anon_delete_denied',$q$select public.mvp_delete_wish(pg_temp.id('target'))$q$,'permission denied');
reset role;
select pg_temp.ok('all_parent_publications_revoked',bool_and(state='revoked'))from mvp_private.publications where reply_id in(select id from public.replies where wish_id=pg_temp.id('target'));
select pg_temp.ok('original_reply_photo_rows_not_physically_deleted',(select count(*) from public.replies where wish_id=pg_temp.id('target'))=4 and(select count(*) from public.photos where wish_id=pg_temp.id('target'))=4);
-- Separate full/withdrawn fixture after mailbox/deletion assertions, so expected
-- unrelated counts remain explicit rather than relying on global test state.
select pg_temp.claim('B');set local role authenticated;
select pg_temp.put('full',public.task02_publish_wish('046 full state fixture','cn/shandong/qingdao/shibei',gen_random_uuid(),'published',5,null));
reset role;
do $$declare i integer;ph uuid;begin for i in 1..5 loop ph:=gen_random_uuid();insert into public.photos(id,uploader_id,wish_id,object_path,request_id,status,processing_status,processed_at,sha256,byte_size)values(ph,'04660000-0000-4000-8000-0000000000c1',pg_temp.id('full'),'TEST_ONLY/task046-full-'||ph::text,gen_random_uuid(),'attached','verified',now(),repeat('a',64),100);insert into public.replies(wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key,created_at)values(pg_temp.id('full'),'04660000-0000-4000-8000-0000000000c1','full fixture',current_date,ph,'private',gen_random_uuid(),now()-make_interval(days=>i*8));end loop;end $$;
select pg_temp.claim('B');set local role authenticated;
select pg_temp.ok('full_state_explicit',public.mvp_manage_wish(pg_temp.id('full'))->>'discovery_state'='full' and not(public.mvp_manage_wish(pg_temp.id('full'))->>'can_receive_replies')::boolean);
select public.mvp_manage_wish(pg_temp.id('full'),'{"accepting_replies":false}');select public.mvp_manage_wish(pg_temp.id('full'),'{"accepting_replies":true}');
select pg_temp.ok('resume_cannot_bypass_quantity',public.mvp_manage_wish(pg_temp.id('full'))->>'discovery_state'='full');
select public.mvp_manage_wish(pg_temp.id('full'),'{"status":"withdrawn"}');
select pg_temp.ok('withdrawal_is_not_deletion',public.mvp_manage_wish(pg_temp.id('full'))->>'discovery_state'='withdrawn' and public.mvp_manage_wish(pg_temp.id('full'))->>'deleted_at' is null and public.mvp_my_wishes(50) @> jsonb_build_array(jsonb_build_object('id',pg_temp.id('full'))));
reset role;select pg_temp.claim('anon');set local role anon;
select pg_temp.ok('full_or_withdrawn_not_public',public.mvp_public_wishes('global',1,null,null,pg_temp.id('full'))='[]'::jsonb);
reset role;select pg_temp.claim('C');set local role authenticated;
select pg_temp.denied('full_withdrawn_reception_rejected',$q$select public.task03_prepare_photo(pg_temp.id('full'),gen_random_uuid())$q$,'WISH_NOT_RECEIVING|REPLY_LIMIT_REACHED');
reset role;
select pg_temp.claim('expired');set local role authenticated;
select pg_temp.denied('expired_session_cannot_read_mailbox','select public.task04_mailbox_summary()','REAL_LOGIN_REQUIRED');
select pg_temp.denied('expired_session_cannot_delete',$q$select public.mvp_delete_wish(pg_temp.id('draft'))$q$,'REAL_LOGIN_REQUIRED');
reset role;
select jsonb_build_object('evidence_type','rolled_back_synthetic_A_B_C_database_roles_NOT_real_phone_sessions_or_Storage_upload','concurrency_test',false,'count',count(*),'all_passed',bool_and(passed),'checks',jsonb_agg(to_jsonb(c)))result from checks c;
rollback;
