-- 033_qa_fixes_dec12.sql — A–Z QA (2026-12-12) fixes that need the database.
--
-- (a) Quiz submission was broken for EVERY student since migration 024
--     (2026-12-10): both submit RPCs order questions by
--     "order_no asc, created_at asc", but quiz_questions never had a
--     created_at column, so every student attempt failed with
--     column "created_at" does not exist. One column fixes both RPCs.
alter table public.quiz_questions
  add column if not exists created_at timestamptz not null default now();

-- (b) The assignment form had no subject field; the table had no column.
alter table public.assignments
  add column if not exists subject text not null default '';

-- (c) The logged-out homepage could not show notices even though the
--     Settings toggle "হোমপেজে নোটিশ দেখান" was on: the notices RLS
--     policy allowed only authenticated users (anon already has the
--     table GRANT from migration 018, but no policy). Published,
--     in-date notices are now readable by anon — the same visibility
--     rule authenticated users already had.
drop policy if exists "public published read" on public.notices;
create policy "public published read" on public.notices for select to anon
  using (
    is_published
    and (publish_date is null or publish_date <= current_date)
    and (expiry_date is null or expiry_date >= current_date)
  );
