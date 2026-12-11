-- 027_public_stats_rpc.sql
-- Public homepage "এক নজরে" stats for logged-out visitors (migration 027).
--
-- ROOT CAUSE (live check 2026-12-11): the homepage stats in Home.tsx read
-- counts from the loaded DB (db.teachers.length, db.students.length,
-- db.batches.length, db.exams.length, published courses). A logged-out
-- visitor reads Supabase as ANON, and anon cannot read teachers / students /
-- exams (and the batches read returns no rows for anon either), so
-- loadFromSupabase leaves the built-in demo seed in place for those tables.
-- The public homepage therefore showed DEMO numbers — ০ শিক্ষক, ৫ শিক্ষার্থী,
-- ৩ ব্যাচ, ২ পরীক্ষা (demo seed: teachers [], 5 students s1-s5, 3 batches
-- SSC-26-A/HSC-26-A/MED-26-A, 2 exams e1-e2) — while the real live numbers
-- are ৬ শিক্ষক, ৯ শিক্ষার্থী, ৪ ব্যাচ, ৩ পরীক্ষা. Only the courses count (৪)
-- was live, because anon can read published courses. (An earlier check that
-- showed 6/9/4/3 on the homepage was reading the admin's cached rows from
-- the same browser — the cross-session leak class — not a true public view.)
--
-- This SECURITY DEFINER function returns COUNTS ONLY — no names, no personal
-- data, no row details — so the public page never needs anon SELECT on
-- teachers, students, exams, payments or any table holding personal data.
-- Count conventions match what the admin dashboard counts (db.*.length with
-- no status filter): all rows for teachers / students / batches / exams.
-- Courses count published courses only (is_published), matching the
-- homepage's own published-courses filter.
--
-- Idempotent: create-or-replace. No data is deleted or altered.
-- Run once in the Supabase SQL Editor.

create or replace function public.get_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', true,
    'teachers', (select count(*) from public.teachers),
    'students', (select count(*) from public.students),
    'batches', (select count(*) from public.batches),
    'exams', (select count(*) from public.exams),
    'courses', (select count(*) from public.courses where is_published)
  );
$$;

grant execute on function public.get_public_stats() to anon, authenticated;
