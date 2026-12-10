-- 018_table_grants.sql — table-level privileges for the anon/authenticated roles.
--
-- ROOT CAUSE (found 2026-12-10): migrations 001-017 created tables and RLS
-- policies, but NEVER granted table privileges to anon/authenticated
-- (001 only granted USAGE on sequences + EXECUTE on functions). Postgres
-- checks the table privilege BEFORE RLS, so every direct table read/write
-- from the app failed with "permission denied for table courses" — even
-- for a logged-in super_admin — and the app silently fell back to demo
-- (localStorage) data everywhere: homepage never showed live courses,
-- course saves never reached Supabase, etc. RLS policies alone are not
-- enough; the GRANT is the gate, the policy is the filter.
--
-- This restores the standard Supabase setup the whole app was designed for:
--   anon          : SELECT only, and only on the tables the public site reads
--                   (RLS still limits courses to published rows, etc.)
--   authenticated : full DML on all tables (RLS policies govern row access:
--                   staff-only writes, own-rows-only reads, etc.)
-- Default privileges cover tables created by future migrations too.
-- Safe to re-run.

-- Public (anonymous) reads for the homepage / public pages.
grant select on public.courses to anon;
grant select on public.batches to anon;
grant select on public.website_settings to anon;
grant select on public.website_contents to anon;
grant select on public.testimonials to anon;
grant select on public.notices to anon;

-- Logged-in users: RLS policies decide what each role may actually do.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Future tables get the same grants automatically.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
