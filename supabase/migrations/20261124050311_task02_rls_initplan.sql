begin;
alter policy wishes_insert_own on public.wishes with check ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
alter policy wishes_update_own on public.wishes using ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false)) with check ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
alter policy wishes_delete_own on public.wishes using ((select auth.uid()) is not null and owner_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
notify pgrst,'reload schema';
commit;
