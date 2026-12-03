begin;
-- Public media is served by a guarded function, never direct anonymous Storage reads/info.
create or replace function mvp_private.publication_read(p_path text) returns boolean language sql stable security definer set search_path='' as $$select mvp_private.session_live() and exists(select 1 from mvp_private.publications p where p.object_path=p_path and p.author_id=auth.uid())$$;
notify pgrst,'reload schema';
commit;
