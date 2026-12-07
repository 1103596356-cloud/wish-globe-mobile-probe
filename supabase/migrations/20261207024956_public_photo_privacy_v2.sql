begin;
alter table mvp_private.publications add column trusted_processor_version integer check(trusted_processor_version is null or trusted_processor_version=2);
comment on column mvp_private.publications.trusted_processor_version is 'Internal trusted HMAC processor attestation. NULL historical records are never publicly eligible; not a client-supplied flag.';
-- Fail closed before an old Render/Edge instance can publish or serve an old derivation.
update mvp_private.publications set state='revoked',revoked_at=coalesce(revoked_at,clock_timestamp()) where state in('pending','published') and trusted_processor_version is distinct from 2;
CREATE OR REPLACE FUNCTION mvp_private.api_mvp_confirm_publication(p_id uuid, p_sha256 text, p_bytes integer, p_proof text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=mailbox_private.require_user();p mvp_private.publications;k text;expected text;o storage.objects;
begin
 select * into p from mvp_private.publications where id=p_id and author_id=u for update;
 if not found or p.state='revoked' then raise exception using errcode='42501',message='PUBLICATION_NOT_OWN';end if;
 if not exists(select 1 from public.replies r where r.id=p.reply_id and r.photo_visibility='public_authorized' and not r.legacy_test) then raise exception using errcode='42501',message='PUBLIC_CONSENT_REQUIRED';end if;
 if p_sha256 is null or p_sha256!~'^[0-9a-f]{64}$' or p_bytes is null or p_bytes not between 1 and 614400 then raise exception using errcode='22023',message='INVALID_PROCESSING_RESULT';end if;
 select secret into k from task03_private.photo_processor_key where singleton;
 expected:=encode(extensions.hmac('public-reply-v2|2|'||u::text||'|'||p.reply_id::text||'|'||p.id::text||'|'||p_sha256||'|'||p_bytes::text||'|'||p.people_policy,k,'sha256'),'hex');
 if p_proof is distinct from expected then raise exception using errcode='42501',message='PUBLICATION_PROOF_INVALID';end if;
 select * into o from storage.objects where bucket_id='task03-reply-photos' and name=p.object_path;
 if not found or o.metadata->>'mimetype' is distinct from 'image/jpeg' or (o.metadata->>'size')::int is distinct from p_bytes then raise exception using errcode='22023',message='PUBLICATION_UPLOAD_REQUIRED';end if;
 if p.state='published' and (p.sha256<>p_sha256 or p.byte_size<>p_bytes or p.verified_object_id<>o.id) then raise exception using errcode='22023',message='REQUEST_CONFLICT';end if;
 update mvp_private.publications set state='published',trusted_processor_version=2,sha256=p_sha256,byte_size=p_bytes,verified_object_id=o.id,published_at=coalesce(published_at,clock_timestamp()) where id=p.id returning * into p;
 return jsonb_build_object('publication_id',p.id,'published_at',p.published_at,'state',p.state);
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.api_mvp_public_replies(p_region text DEFAULT 'global'::text, p_wish_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 21, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a jsonb;
begin
 if p_limit is null or p_limit not between 1 and 51 or not exists(select 1 from mvp_private.regions where code=p_region) or (p_before is null)<>(p_before_id is null) then raise exception using errcode='22023',message='INVALID_QUERY';end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into a from(
 select p.id,r.wish_id,r.text,r.taken_on,w.region_code,p.published_at created_at,'/api/v1/public-replies/'||p.id::text||'/photo' photo_url from mvp_private.publications p join public.replies r on r.id=p.reply_id join public.wishes w on w.id=r.wish_id
 where p.state='published' and p.trusted_processor_version=2 and not r.legacy_test and r.photo_visibility='public_authorized' and mvp_private.discoverable(w.id) and(p_region='global' or w.region_code=p_region or w.region_code like p_region||'/%') and(p_wish_id is null or w.id=p_wish_id) and(p_id is null or p.id=p_id) and(p_before is null or (p.published_at,p.id)<(p_before,p_before_id)) order by p.published_at desc,p.id desc limit p_limit)q;return a;
end $function$;

CREATE OR REPLACE FUNCTION mvp_private.api_mvp_publication_media(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 select jsonb_build_object('object_path',p.object_path,'sha256',p.sha256,'bytes',p.byte_size,'processor_version',p.trusted_processor_version) into result from mvp_private.publications p join public.replies r on r.id=p.reply_id
 where p.id=p_id and p.state='published' and p.trusted_processor_version=2 and r.photo_visibility='public_authorized' and not r.legacy_test and mvp_private.discoverable(r.wish_id);
 if result is null then raise exception using errcode='42501',message='PUBLICATION_NOT_PUBLIC';end if;return result;
end $function$;

notify pgrst,'reload schema';
commit;

