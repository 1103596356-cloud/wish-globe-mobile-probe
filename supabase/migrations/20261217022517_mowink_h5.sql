-- H5 is a separate contract. Keep existing v1 mailbox and photo access intact.
begin;
create schema mowink_h5;
revoke all on schema mowink_h5 from public, anon, authenticated;

create table mowink_h5.gratitude (
  reply_id uuid primary key references public.replies(id),
  sent_at timestamptz not null default now(),
  accepted_at timestamptz
);
create table mowink_h5.earth_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  visible boolean not null default false
);
alter table mowink_h5.gratitude enable row level security;
alter table mowink_h5.earth_settings enable row level security;

create function mowink_h5.reply_records(p_user uuid)
returns table(id uuid, wish_id uuid, wish_text text, wish_deleted boolean, wish_status text,
  text text, taken_on date, photo_id uuid, region_code text, created_at timestamptz,
  is_recipient boolean, read_at timestamptz, thanked_at timestamptz, accepted_at timestamptz)
language sql stable set search_path='' as $$
  select r.id,w.id,case when w.deleted_at is null then w.text end,
    w.deleted_at is not null,w.status::text,r.text,r.taken_on,
    case when r.author_id=p_user or w.deleted_at is null then r.photo_id end,
    w.region_code,r.created_at,w.owner_id=p_user,
    case when w.owner_id=p_user then reads.read_at end,g.sent_at,
    case when r.author_id=p_user then g.accepted_at end
  from public.replies r join public.wishes w on w.id=r.wish_id
  left join mailbox_private.reply_reads reads on reads.reply_id=r.id and reads.recipient_id=p_user
  left join mowink_h5.gratitude g on g.reply_id=r.id
  where p_user in (w.owner_id,r.author_id) and r.author_id<>w.owner_id and not r.legacy_test
$$;

create function mowink_h5.earth_counts(p_user uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('countries',count(distinct split_part(region_code,'/',1)),
    'cities',count(distinct split_part(region_code,'/',1)||'/'||split_part(region_code,'/',2)||'/'||split_part(region_code,'/',3)),
    'replies',count(*)) from mowink_h5.reply_records(p_user)
$$;

create function public.mowink_h5_portal(p_action text,p_id uuid default null,p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid;
  parent_id uuid;
  publication_author uuid;
  r record;
  stamp timestamptz;
  direction text;
  city text;
  before_time timestamptz;
  before_id uuid;
  max_rows integer;
begin
  if p_action='public_earth' then
    select p.author_id into publication_author
      from mvp_private.publications p join public.replies a on a.id=p.reply_id
      join mowink_h5.earth_settings s on s.user_id=p.author_id
      where p.id=p_id and s.visible and p.state='published'
        and p.trusted_processor_version=2 and a.photo_visibility='public_authorized'
        and not a.legacy_test and mvp_private.discoverable(a.wish_id);
    if not found then return null; end if;
    return jsonb_build_object('theme','origin','counts',mowink_h5.earth_counts(publication_author));
  end if;

  u:=mailbox_private.require_user();
  case p_action
    when 'summary' then
      return (select jsonb_build_object(
        'received_unread',(select count(*) from mowink_h5.reply_records(u) a where a.is_recipient and a.read_at is null),
        'thanks_unread',(select count(*) from mowink_h5.reply_records(u) a where not a.is_recipient and a.thanked_at is not null and a.accepted_at is null),
        'latest_received',(select a.id from mowink_h5.reply_records(u) a where a.is_recipient and a.read_at is null order by a.created_at desc,a.id desc limit 1),
        'latest_thanks',(select a.id from mowink_h5.reply_records(u) a where not a.is_recipient and a.thanked_at is not null and a.accepted_at is null order by a.thanked_at desc,a.id desc limit 1)));
    when 'replies' then
      direction:=coalesce(p_options->>'tab','received');
      max_rows:=coalesce((p_options->>'limit')::integer,20);
      before_time:=(p_options->>'before')::timestamptz;
      before_id:=(p_options->>'before_id')::uuid;
      city:=p_options->>'city';
      if direction not in ('received','replied','all') or max_rows not between 1 and 51 then
        raise exception using errcode='22023',message='INVALID_ARGUMENT';
      end if;
      return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]') from (
        select a.* from mowink_h5.reply_records(u) a
        where (direction='all' or a.is_recipient=(direction='received'))
          and (p_id is null or a.wish_id=p_id)
          and (city is null or a.region_code like city||'/%')
          and (before_time is null or (a.created_at,a.id)<(before_time,before_id))
        order by a.created_at desc,a.id desc limit max_rows
      ) q);
    when 'reply' then
      return (select to_jsonb(a) from mowink_h5.reply_records(u) a where a.id=p_id);
    when 'read_reply' then
      select w.id into parent_id from public.wishes w join public.replies a on a.wish_id=w.id
        where a.id=p_id and w.owner_id=u and a.author_id<>u and not a.legacy_test;
      if not found then raise insufficient_privilege; end if;
      insert into mailbox_private.reply_reads(reply_id,recipient_id) values(p_id,u) on conflict(reply_id) do nothing;
      select read_at into stamp from mailbox_private.reply_reads where reply_id=p_id and recipient_id=u;
      return jsonb_build_object('read_at',stamp);
    when 'thank','accept_thanks' then
      select a.* into r from mowink_h5.reply_records(u) a where a.id=p_id;
      if not found or r.is_recipient is distinct from (p_action='thank') then raise insufficient_privilege; end if;
      if p_action='thank' then
        insert into mowink_h5.gratitude(reply_id) values(p_id) on conflict(reply_id) do nothing;
      else
        update mowink_h5.gratitude set accepted_at=now() where reply_id=p_id and accepted_at is null;
      end if;
      return (select jsonb_build_object('sent_at',g.sent_at,'accepted_at',
        case when p_action='accept_thanks' then g.accepted_at end)
        from mowink_h5.gratitude g where g.reply_id=p_id);
    when 'earth' then
      return jsonb_build_object('theme','origin','counts',mowink_h5.earth_counts(u),
        'visible',coalesce((select s.visible from mowink_h5.earth_settings s where s.user_id=u),false),
        'cities',(select coalesce(jsonb_agg(to_jsonb(q) order by q.region_code),'[]') from (
          select split_part(a.region_code,'/',1)||'/'||split_part(a.region_code,'/',2)||'/'||split_part(a.region_code,'/',3) as region_code,
            count(*) as replies from mowink_h5.reply_records(u) a group by 1
        ) q));
    when 'save_earth' then
      if jsonb_typeof(p_options->'visible') is distinct from 'boolean' then
        raise exception using errcode='22023',message='INVALID_ARGUMENT';
      end if;
      insert into mowink_h5.earth_settings(user_id,visible) values(u,(p_options->>'visible')::boolean)
        on conflict(user_id) do update set visible=excluded.visible;
      return jsonb_build_object('visible',(p_options->>'visible')::boolean);
    else raise exception using errcode='22023',message='INVALID_ARGUMENT';
  end case;
end
$$;
revoke all on function public.mowink_h5_portal(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mowink_h5_portal(text,uuid,jsonb) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
