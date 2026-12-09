-- 004: reliable role lookup. The app reads roles through this SECURITY DEFINER
-- function so a Row Level Security quirk on user_roles can never hide a
-- user's own roles (which made the dashboard show "No role yet" even though
-- the rows existed in the database).
create or replace function public.my_roles() returns setof public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.user_roles where user_id = auth.uid()
$$;
grant execute on function public.my_roles() to authenticated;
