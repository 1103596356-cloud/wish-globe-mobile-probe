-- DESTRUCTIVE rollback, only for fpxihvyjajswouvztwwa after exporting task02 wishes.
-- First restore the previous test-site version; keep Auth, SMS and task01 Storage.
begin;
drop function if exists public.task02_publish_wish(text,text,uuid,text,integer,integer);
drop table if exists public.wishes;
drop function if exists public.task02_wish_guard();
notify pgrst, 'reload schema';
commit;
