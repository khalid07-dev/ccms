-- 016: System settings table + quiz RLS hardening (answer hiding).
-- Run AFTER 001-015 in the Supabase SQL Editor. Idempotent: safe to re-run.
-- Requires 001 (has_role / is_staff helpers, set_updated_at trigger fn),
-- 002 (quizzes / quiz_questions) and 010 (is_active column on quizzes,
-- submit_quiz_attempt RPC).
--
-- PART A — system_settings: one row per settings key (identity, academic,
-- payment, grading, notifications, homepage), value is a jsonb object.
-- Only super_admin can write; admins may read (read-only); everyone else
-- gets no access. The app UI additionally gates the Settings page on the
-- can_settings admin permission (super_admin always passes).
--
-- PART B — quiz answer hiding. This CLOSES the honest limitation noted in
-- the 010 header comment: the 002 policy "signed-in read" let ANY
-- authenticated user SELECT correct_index from public.quiz_questions.
-- That policy is dropped here. After this migration:
--   * quiz_questions is readable only by staff (super_admin/admin) and
--     teachers — via the "staff read questions" policy (and the unchanged
--     "staff manage" policy, recreated identically below).
--   * Students NEVER read the quiz_questions table directly. They get
--     questions (without correct_index) only through the SECURITY DEFINER
--     function public.get_quiz_questions(p_quiz_id), which serves a quiz
--     only when it is published and active. Scoring stays server-side in
--     public.submit_quiz_attempt() (010) — the client never sees the key.
--   * Staff/teachers that need the answers (QuizCreate / QuestionBank /
--     result review) use public.get_quiz_questions_with_answers(), which
--     refuses non-staff callers.
-- NOTE: until this migration is run, the app falls back to the old embedded
-- quiz_questions select (see src/lib/store.ts), so quiz taking keeps working
-- on older databases — but correct_index stays exposed there until 016 runs.

-- ---------------------------------------------------------------------------
-- A. system_settings
-- ---------------------------------------------------------------------------
create table if not exists public.system_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.system_settings;
create trigger set_updated_at before update on public.system_settings
  for each row execute function public.set_updated_at();

alter table public.system_settings enable row level security;

drop policy if exists "super_admin manage settings" on public.system_settings;
create policy "super_admin manage settings" on public.system_settings
  for all to authenticated
  using (public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'super_admin'));

-- Admins (is_staff covers super_admin too) may read settings but never
-- write them: there is deliberately no insert/update/delete policy for a
-- plain admin, so system settings are read-only for them at the DB level.
drop policy if exists "admin read settings" on public.system_settings;
create policy "admin read settings" on public.system_settings
  for select to authenticated
  using (public.is_staff());

comment on table public.system_settings is
  'One row per settings key (identity, academic, payment, grading, '
  'notifications, homepage). Super_admin manages; admin reads only.';

-- ---------------------------------------------------------------------------
-- B. Quiz hardening — drop the over-broad student read first
-- ---------------------------------------------------------------------------
drop policy if exists "signed-in read" on public.quiz_questions;

drop policy if exists "staff read questions" on public.quiz_questions;
create policy "staff read questions" on public.quiz_questions
  for select to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'));

-- Unchanged from 002 (recreated identically so a re-run stays consistent):
-- only staff (super_admin/admin) can insert/update/delete questions.
drop policy if exists "staff manage" on public.quiz_questions;
create policy "staff manage" on public.quiz_questions
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- Student-facing question fetch: NO correct_index. Serves questions only
-- when the caller is staff/teacher, or when the quiz is published AND
-- active. The full enrolment / time-window / attempt-limit check stays in
-- submit_quiz_attempt (010) and in the app's quizEligibility().
create or replace function public.get_quiz_questions(p_quiz_id uuid)
returns table (
  question_id uuid,
  question_text text,
  options jsonb,
  marks int,
  order_no int
)
language sql
stable
security definer
set search_path = public
as $$
  select qq.id, qq.question_text, qq.options, qq.marks, qq.order_no
  from public.quiz_questions qq
  join public.quizzes qz on qz.id = qq.quiz_id
  where qq.quiz_id = p_quiz_id
    and (
      public.is_staff()
      or public.has_role(auth.uid(), 'teacher')
      or (coalesce(qz.is_published, false) and coalesce(qz.is_active, true))
    )
  order by qq.order_no
$$;

grant execute on function public.get_quiz_questions(uuid) to authenticated;

comment on function public.get_quiz_questions(uuid) is
  'Student-safe quiz questions WITHOUT correct_index. Students must use '
  'this function (and submit_quiz_attempt for scoring) and must NEVER '
  'select from public.quiz_questions directly — RLS now denies them.';

-- Staff/teacher-only fetch WITH the answer key (quiz authoring, question
-- bank, result review). Raises for anyone else.
create or replace function public.get_quiz_questions_with_answers(p_quiz_id uuid)
returns table (
  question_id uuid,
  question_text text,
  options jsonb,
  correct_index int,
  marks int,
  order_no int
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_staff() or public.has_role(auth.uid(), 'teacher')) then
    raise exception 'Only staff and teachers can read quiz answers.';
  end if;
  return query
    select qq.id, qq.question_text, qq.options, qq.correct_index, qq.marks, qq.order_no
    from public.quiz_questions qq
    where qq.quiz_id = p_quiz_id
    order by qq.order_no;
end
$$;

grant execute on function public.get_quiz_questions_with_answers(uuid) to authenticated;

comment on function public.get_quiz_questions_with_answers(uuid) is
  'Quiz questions WITH correct_index — staff and teachers only. Never call '
  'this from a student-facing flow.';
