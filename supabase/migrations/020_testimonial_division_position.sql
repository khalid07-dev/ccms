-- 020_testimonial_division_position.sql — Testimonials: division + merit position.
--
-- The admin testimonial form no longer uses the star rating. Instead each
-- successful student records their DIVISION (বিভাগ: মানবিক / বিজ্ঞান /
-- বাণিজ্য) and their MERIT POSITION in the admission exam (e.g. ১ম স্থান),
-- which the homepage "সফল যারা" cards show as a badge instead of stars.
--
-- Idempotent: adds the columns only if they do not exist yet. The old
-- `rating` column is NOT dropped — existing rows keep their rating value,
-- it is simply no longer shown or edited. `merit_position` is used instead
-- of `position` (a reserved word). Safe to re-run.

alter table public.testimonials
  add column if not exists division text;

alter table public.testimonials
  add column if not exists merit_position text;
