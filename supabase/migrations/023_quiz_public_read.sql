-- 023_quiz_public_read.sql
-- Public homepage ("পরবর্তী কন্টেস্ট কুইজ" section) is viewed while logged out,
-- so the anon role must be able to read PUBLISHED quizzes. Migration 018 only
-- granted anon SELECT on courses/batches/website_settings/website_contents/
-- testimonials/notices, and the quizzes RLS policy was authenticated-only, so
-- the homepage quiz query failed and always showed "কোনো আসন্ন কন্টেস্ট কুইজ নেই".
-- This grants anon SELECT on quizzes + a policy for published quizzes only.
-- quiz_questions stay hidden from anon (no grant/policy change there).

grant select on public.quizzes to anon;

drop policy if exists "public read published quizzes" on public.quizzes;
create policy "public read published quizzes" on public.quizzes
  for select to anon using (is_published = true);
