-- 025_production_fixes.sql
-- Production hardening (2026-12-10 SQA pass + live verification findings).
-- Run once in the Supabase SQL Editor. Idempotent: drop-if-exists /
-- create-or-replace throughout. No data is deleted or altered.
--
-- 1) Notices: roll-number students read Supabase as ANON (no auth
--    session). Migration 018 granted anon SELECT on notices, but the 015
--    RLS policy "published read" was `for select to authenticated` only,
--    so every anon notices read failed and the student notice board was
--    always empty (the app fell back to the empty demo list). The policy
--    below opens the SAME published / not-expired rule to anon.
--    is_staff() is anon-safe (auth.uid() is null -> false), the same
--    pattern the courses policy in 001 already uses for anon.
-- 2) validate_student_session(): lets the app revalidate a roll-number
--    student session on load (the session has no auth user, so the app
--    cannot read the students table itself). SECURITY DEFINER, returns
--    only "exists and active" — no personal data, no password check.

-- ---------------------------------------------------------------------------
-- 1) Notices: published + not-expired rows readable by anon as well.
-- ---------------------------------------------------------------------------
drop policy if exists "published read" on public.notices;
create policy "published read" on public.notices for select to anon, authenticated
  using (
    public.is_staff()
    or (
      is_published
      and (publish_date is null or publish_date <= current_date)
      and (expiry_date is null or expiry_date >= current_date)
    )
  );

-- ---------------------------------------------------------------------------
-- 2) Roll-session revalidation RPC.
-- ---------------------------------------------------------------------------
create or replace function public.validate_student_session(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students
    where id = p_student_id and status = 'active'
  );
$$;

grant execute on function public.validate_student_session(uuid) to anon, authenticated;
