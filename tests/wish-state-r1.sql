-- R1 real database logic; ALL Auth/session/Storage objects below are synthetic
-- metadata in one rolled-back transaction. No SMS, signed JWT or real photo upload.
begin;
set local statement_timeout='60s';
create temp table r1_checks(name text,passed boolean,detail jsonb);
create temp table r1_matrix(source text,target text,expected text,actual text,before_state jsonb,after_state jsonb,passed boolean);
create function pg_temp.uid(who text)returns uuid language sql immutable as $$select('04672000-0000-4000-8000-'||lpad((case who when'A'then 1 when'B'then 2 else 3 end)::text,12,'0'))::uuid$$;
create function pg_temp.claim(who text)returns void language sql as $$select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.uid(who),'role','authenticated','is_anonymous',false,'session_id',('04672100-0000-4000-8000-'||lpad((case who when'A'then 1 when'B'then 2 else 3 end)::text,12,'0'))::uuid)::text,true)::text is not null$$;
insert into auth.users(id,phone,phone_confirmed_at,role,aud,created_at,updated_at)select pg_temp.uid(x),'TEST_ONLY_R1_'||x,now(),'authenticated','authenticated',now(),now()from unnest(array['A','B','C'])x;
insert into auth.sessions(id,user_id,created_at,updated_at)select('04672100-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,('04672000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,now(),now()from generate_series(1,3)i;
create function pg_temp.ok(n text,b boolean,d jsonb default '{}'::jsonb)returns void language sql as $$insert into r1_checks values(n,coalesce(b,false),d)$$;
create function pg_temp.add_reply(w uuid)returns uuid language plpgsql as $$declare p uuid:=gen_random_uuid();r uuid:=gen_random_uuid();begin
 insert into public.photos(id,uploader_id,wish_id,object_path,request_id,status,processing_status,sha256,byte_size,processed_at)values(p,pg_temp.uid('B'),w,'TEST_ONLY/R1/'||p||'.jpg',gen_random_uuid(),'attached','verified',repeat('a',64),100,clock_timestamp());
 insert into public.replies(id,wish_id,author_id,text,taken_on,photo_id,photo_visibility,idempotency_key)values(r,w,pg_temp.uid('B'),'TEST_ONLY R1 relational fixture',current_date,p,'public_authorized',gen_random_uuid());return r;end $$;
create function pg_temp.make_case(source text)returns uuid language plpgsql as $$declare w uuid;r uuid;pub uuid:=gen_random_uuid();i int;begin
 perform pg_temp.claim('A');w:=(public.task02_publish_wish('TEST_ONLY R1 state='||source,'cn/shandong/qingdao/shinan',gen_random_uuid(),case when source='draft'then'draft'else'published'end,5,30)->>'id')::uuid;
 if source<>'draft' then
  for i in 1..(case when source='full'then 5 else 4 end)loop r:=pg_temp.add_reply(w);end loop;
  insert into mvp_private.publications(id,reply_id,author_id,request_id,object_path,people_policy,state,sha256,byte_size,trusted_processor_version,published_at)values(pub,r,pg_temp.uid('B'),gen_random_uuid(),'public-derivatives/'||pub||'.jpg','no_people','published',repeat('a',64),100,2,clock_timestamp());
 end if;
 if source='paused'then perform public.mvp_manage_wish(w,'{"accepting_replies":false}');end if;
 if source='withdrawn' then perform public.mvp_manage_wish(w,'{"status":"withdrawn"}');end if;
 if source='expired'then execute 'set local session_replication_role=replica';update public.wishes set first_published_at=statement_timestamp()-interval'40 days',receive_started_at=statement_timestamp()-interval'40 days',expires_at=statement_timestamp()-interval'10 days'where id=w;execute 'set local session_replication_role=origin';end if;
 if source='deleted'then perform public.mvp_delete_wish(w);end if;return w;
end $$;
create function pg_temp.region_count(s jsonb,c text)returns integer language sql immutable as $$select(value->>'wish_count')::int from jsonb_array_elements(s->'districts')where value->>'region_code'=c$$;
create function pg_temp.snap(w uuid)returns jsonb language plpgsql as $$declare a jsonb;b jsonb;c jsonb;row public.wishes;pub uuid;media boolean:=false;own boolean;sender boolean;other boolean;prior text:=current_setting('request.jwt.claims',true);begin
 select * into row from public.wishes where id=w;select p.id into pub from mvp_private.publications p join public.replies r on r.id=p.reply_id where r.wish_id=w limit 1;
 if pub is not null then begin perform public.mvp_publication_media(pub);media:=true;exception when others then media:=false;end;end if;
 perform pg_temp.claim('A');select task03_private.photo_readable(p.object_path)into own from public.photos p where wish_id=w limit 1;
 a:=jsonb_build_object('my_manage_contains',exists(select 1 from jsonb_array_elements(public.mvp_my_wishes(51))v where v->>'id'=w::text),'sent_total_count',public.mvp_mailbox_list('sent',1)->'total_count','sent_contains',exists(select 1 from jsonb_array_elements(public.mvp_mailbox_list('sent',30,coalesce(row.first_published_at,row.receive_started_at,row.created_at)+interval'1 microsecond','ffffffff-ffff-4fff-8fff-ffffffffffff')->'rows')v where v->>'id'=w::text),'received_total_count',public.mvp_mailbox_list('received',1,null,null,w)->'total_count','summary',public.task04_mailbox_summary());
 perform pg_temp.claim('B');select task03_private.photo_readable(p.object_path)into sender from public.photos p where wish_id=w limit 1;b:=jsonb_build_object('total_count',public.mvp_mailbox_list('replied',1)->'total_count','target_count',(select count(*) from public.replies where wish_id=w and author_id=pg_temp.uid('B')));
 perform pg_temp.claim('C');select task03_private.photo_readable(p.object_path)into other from public.photos p where wish_id=w limit 1;c:=public.task04_mailbox_summary();perform set_config('request.jwt.claims',prior,true);
 return jsonb_build_object('persistent',to_jsonb(row),'discovery_state',mvp_private.wish_state(w),'can_receive_replies',mvp_private.discoverable(w),'public_wishes',public.mvp_public_wishes('global',51,null,null,w),'global_aggregate',public.mvp_regions(null,'global'),'districts',public.mvp_regions('cn/shandong/qingdao','district'),'public_reply_count',mvp_private.public_reply_count(w),'public_replies',public.mvp_public_reply_page('global',w),'media_eligible',media,'owner',a,'sender',b,'unrelated_summary',c,'photo_rights',jsonb_build_object('owner',coalesce(own,false),'sender',coalesce(sender,false),'unrelated',coalesce(other,false)), 'related_row_hash',md5((select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]')::text from public.replies r where wish_id=w)||(select coalesce(jsonb_agg(to_jsonb(p)order by p.id),'[]')::text from public.photos p where wish_id=w)));
end $$;
-- Every persistent source is covered, including all four variants of published.
do $$declare source text;target text;w uuid;before jsonb;after jsonb;actual text;expected text;allowed boolean;collected jsonb;begin
 foreach source in array array['draft','open','paused','expired','full','withdrawn','deleted']loop
  foreach target in array array['draft','published','withdrawn','deleted','open','paused','expired','full']loop
   begin
   delete from r1_checks;
   w:=pg_temp.make_case(source);before:=pg_temp.snap(w);
   allowed:=target='deleted'or(target='draft'and source='draft')or(target='published'and source<>'deleted')or(target='withdrawn'and source in('open','paused','expired','full','withdrawn'));
   expected:=case when allowed then'OK'when source='deleted'then'WISH_DELETED'else'INVALID_STATUS_TRANSITION'end;actual:='OK';
   begin if target='deleted'then perform public.mvp_delete_wish(w);else perform public.mvp_manage_wish(w,jsonb_build_object('status',target));end if;exception when others then actual:=sqlerrm;end;
   after:=pg_temp.snap(w);
   perform pg_temp.ok(source||'->'||target,actual=expected and(case when not allowed then before=after else true end));
   if allowed then
    perform pg_temp.ok(source||'->'||target||':persistent',after#>>'{persistent,status}'=target);
    perform pg_temp.ok(source||'->'||target||':derived',after->>'discovery_state'=case target when'deleted'then'deleted'when'draft'then'draft'when'withdrawn'then'withdrawn'else case when source in('draft','withdrawn')then'open'else source end end);
    perform pg_temp.ok(source||'->'||target||':clock',case when source='draft'and target='published'then after#>>'{persistent,first_published_at}'is not null else after#>'{persistent,first_published_at}'=before#>'{persistent,first_published_at}'and after#>'{persistent,receive_started_at}'=before#>'{persistent,receive_started_at}'and after#>'{persistent,expires_at}'=before#>'{persistent,expires_at}'end);
    perform pg_temp.ok(source||'->'||target||':visibility',jsonb_array_length(after->'public_wishes')=case when after->>'discovery_state'='open'then 1 else 0 end and(after->>'public_reply_count')::int=case when after->>'discovery_state'='open'and source<>'draft'then 1 else 0 end);
    perform pg_temp.ok(source||'->'||target||':media',after->>'media_eligible'=case when after->>'discovery_state'='open'and source<>'draft'then'true'else'false'end);
    perform pg_temp.ok(source||'->'||target||':private_photos',after#>>'{photo_rights,unrelated}'='false'and(case when source='draft'then true else after#>>'{photo_rights,sender}'='true'and after#>>'{photo_rights,owner}'=case when target='deleted'then'false'else'true'end end));
   end if;
   select jsonb_agg(to_jsonb(t)) into collected from r1_checks t;
   raise exception using errcode='P9001',message='ROLLBACK_ISOLATED_MATRIX_CASE';
   exception when sqlstate 'P9001' then null;end;
   insert into r1_matrix values(source,target,expected,actual,before,after,actual=expected and(case when not allowed then before=after else true end));
   insert into r1_checks select * from jsonb_to_recordset(collected)as x(name text,passed boolean,detail jsonb);
  end loop;
 end loop;
end $$;
-- Direct POST/RPC creation: never-sent withdrawn must not be created.
do $$declare target text;w jsonb;msg text;before int;begin
 foreach target in array array['draft','published','withdrawn','deleted','open','paused','expired','full']loop
  perform pg_temp.claim('A');select count(*)into before from public.wishes;
  msg:='OK';begin w:=public.task02_publish_wish('TEST_ONLY new state','cn/shandong/qingdao/shinan',gen_random_uuid(),target);exception when others then msg:=sqlerrm;end;
  perform pg_temp.ok('CREATE_'||target,msg=case when target in('draft','published')then'OK'else'INVALID_STATUS_TRANSITION'end and(select count(*) from public.wishes)=before+case when target in('draft','published')then 1 else 0 end);
 end loop;
end $$;
-- Compound boundaries use a single fixture, preserve the original published clock.
do $$declare w uuid;first_time timestamptz;old jsonb;d jsonb;pub uuid;msg text;req uuid;begin
 w:=pg_temp.make_case('open');perform pg_temp.claim('A');select first_published_at,idempotency_key into first_time,req from public.wishes where id=w;
 perform pg_temp.ok('compound_01_4_of_5',mvp_private.wish_state(w)='open');perform pg_temp.add_reply(w);
 perform pg_temp.ok('compound_01_5_of_5',mvp_private.wish_state(w)='full');perform public.mvp_manage_wish(w,'{"reply_limit":20}');perform pg_temp.ok('compound_02_raise_limit',mvp_private.wish_state(w)='open');
 perform public.mvp_manage_wish(w,'{"reply_limit":5,"accepting_replies":false}');perform pg_temp.ok('compound_03_full_and_paused',mvp_private.wish_state(w)='paused');
 perform public.mvp_manage_wish(w,'{"accepting_replies":true}');perform pg_temp.ok('compound_04_resume_still_full',mvp_private.wish_state(w)='full');
 execute 'set local session_replication_role=replica';update public.wishes set first_published_at=statement_timestamp()-interval'80 days',receive_started_at=statement_timestamp()-interval'80 days',expires_at=statement_timestamp()-interval'50 days'where id=w;execute 'set local session_replication_role=origin';
 perform pg_temp.ok('compound_05_expired_and_full',mvp_private.wish_state(w)='expired');perform public.mvp_manage_wish(w,'{"accepting_replies":false}');perform pg_temp.ok('compound_06_expired_and_paused',mvp_private.wish_state(w)='paused');
 perform public.mvp_manage_wish(w,'{"accepting_replies":true,"receive_days":90}');perform pg_temp.ok('compound_07_extend_still_full',mvp_private.wish_state(w)='full');perform public.mvp_manage_wish(w,'{"reply_limit":20}');perform pg_temp.ok('compound_08_extend_and_raise_open',mvp_private.wish_state(w)='open');
 perform public.mvp_manage_wish(w,'{"receive_days":null}');perform public.mvp_manage_wish(w,'{"receive_days":30}');perform pg_temp.ok('compound_09_permanent_to_30_already_expired',mvp_private.wish_state(w)='expired');
 execute 'set local session_replication_role=replica';update public.wishes set expires_at=statement_timestamp()where id=w;execute 'set local session_replication_role=origin';perform pg_temp.ok('compound_10_expiry_equal_server_now',mvp_private.wish_state(w)='expired');
 perform public.mvp_manage_wish(w,'{"receive_days":90}');select p.id into pub from mvp_private.publications p join public.replies r on r.id=p.reply_id where r.wish_id=w limit 1;perform pg_temp.claim('B');perform public.mvp_revoke_publication(pub);perform pg_temp.claim('A');perform public.mvp_manage_wish(w,'{"accepting_replies":false}');perform public.mvp_manage_wish(w,'{"accepting_replies":true}');perform pg_temp.ok('compound_11_revoked_never_revives',mvp_private.wish_state(w)='open'and mvp_private.public_reply_count(w)=0);
 old:=pg_temp.snap(w);msg:='OK';begin perform public.mvp_manage_wish(w,'{"text":""}');exception when others then msg:=sqlerrm;end;perform pg_temp.ok('compound_14_published_blank_rejected',msg<>'OK'and old=pg_temp.snap(w));
 old:=pg_temp.snap(w);perform public.mvp_manage_wish(w,'{"text":"TEST_ONLY changed target text","region_code":"cn/shandong/qingdao/shibei"}');d:=pg_temp.snap(w);perform pg_temp.ok('compound_15_existing_replies_keep_identity_and_photos',old->'related_row_hash'=d->'related_row_hash'and old->'photo_rights'=d->'photo_rights'and d#>>'{persistent,region_code}'='cn/shandong/qingdao/shibei');
 perform pg_temp.ok('compound_15_old_region_decrements',pg_temp.region_count(d,'cn/shandong/qingdao/shinan')=pg_temp.region_count(old,'cn/shandong/qingdao/shinan')-1,jsonb_build_object('before',old->'districts','after',d->'districts'));
 perform pg_temp.ok('compound_15_new_region_increments',pg_temp.region_count(d,'cn/shandong/qingdao/shibei')=pg_temp.region_count(old,'cn/shandong/qingdao/shibei')+1);
 perform pg_temp.ok('compound_15_global_total_unchanged',old->'global_aggregate'=d->'global_aggregate');
 perform pg_temp.ok('compound_15_public_wish_uses_current_text',d#>>'{public_wishes,0,text}'='TEST_ONLY changed target text');
 perform pg_temp.claim('B');perform pg_temp.ok('compound_15_sender_uses_current_region_and_text',(select public.task04_mailbox_reply(id)->>'region_code'='cn/shandong/qingdao/shibei'and public.task04_mailbox_reply(id)->>'wish_text'='TEST_ONLY changed target text'from public.replies where wish_id=w limit 1));perform pg_temp.claim('A');
 perform public.mvp_delete_wish(w);old:=pg_temp.snap(w);foreach msg in array array['draft','published','withdrawn','deleted','open','paused','expired','full']loop begin perform public.mvp_manage_wish(w,jsonb_build_object('status',msg));perform pg_temp.ok('compound_12_delete_patch_'||msg,false);exception when others then perform pg_temp.ok('compound_12_delete_patch_'||msg,sqlerrm='WISH_DELETED'and old=pg_temp.snap(w));end;end loop;
 begin perform public.task02_publish_wish('TEST_ONLY','cn/shandong/qingdao/shinan',req);perform pg_temp.ok('compound_13_deleted_old_post',false);exception when others then perform pg_temp.ok('compound_13_deleted_old_post',sqlerrm='WISH_DELETED'and old=pg_temp.snap(w));end;
end $$;
-- Trigger is a second independent guard, even for an authorized SQL writer.
do $$declare w uuid;old jsonb;msg text;begin
 w:=pg_temp.make_case('draft');old:=pg_temp.snap(w);begin update public.wishes set status='withdrawn'where id=w;perform pg_temp.ok('trigger_draft_to_withdrawn',false);exception when others then perform pg_temp.ok('trigger_draft_to_withdrawn',sqlerrm='INVALID_STATUS_TRANSITION'and old=pg_temp.snap(w));end;
 begin update public.wishes set status='deleted',deleted_at=clock_timestamp()where id=w;perform pg_temp.ok('trigger_delete_requires_controlled_interface',false);exception when others then perform pg_temp.ok('trigger_delete_requires_controlled_interface',sqlerrm='INVALID_STATUS_TRANSITION'and old=pg_temp.snap(w));end;
 w:=pg_temp.make_case('open');old:=pg_temp.snap(w);begin update public.wishes set status='draft',text=''where id=w;perform pg_temp.ok('trigger_published_to_draft',false);exception when others then perform pg_temp.ok('trigger_published_to_draft',sqlerrm='INVALID_STATUS_TRANSITION'and old=pg_temp.snap(w));end;
end $$;
select jsonb_build_object('scope','real cloud SQL, rolled-back synthetic Auth/session and Storage metadata; NOT signed JWT/real files','assertions',(select count(*)from r1_checks),'all_passed',(select bool_and(passed)from r1_checks),'checks',(select jsonb_agg(to_jsonb(t))from r1_checks t),'matrix',(select jsonb_agg(to_jsonb(t))from r1_matrix t)) result;
rollback;
