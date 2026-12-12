-- 028_quiz_question_image.sql
--
-- A quiz question can carry an optional image (diagram / photo) shown
-- with the question text while the student takes the quiz.
--
--   * quiz_questions.image_url — the public Storage URL of the image
--     (uploaded from the device into the 'cms-images' bucket), or NULL.
--   * get_quiz_questions() (student-safe, no correct_index) must return
--     image_url too, otherwise students would never see the image —
--     they never select from quiz_questions directly.
--   * get_quiz_questions_with_answers() (staff only) returns it as well.
--
-- CREATE OR REPLACE cannot change a function's return type, so both
-- functions are dropped and recreated with the new column.
-- ---------------------------------------------------------------------------

alter table public.quiz_questions
  add column if not exists image_url text;

drop function if exists public.get_quiz_questions(uuid);

create or replace function public.get_quiz_questions(p_quiz_id uuid)
returns table (
  question_id uuid,
  question_text text,
  options jsonb,
  marks int,
  order_no int,
  image_url text
)
language sql
stable
security definer
set search_path = public
as $$
  select qq.id, qq.question_text, qq.options, qq.marks, qq.order_no, qq.image_url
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
  'Student-safe quiz questions WITHOUT correct_index, WITH the optional '
  'question image. Students must use this function (and submit_quiz_attempt '
  'for scoring) and must NEVER select from public.quiz_questions directly '
  '— RLS now denies them.';

drop function if exists public.get_quiz_questions_with_answers(uuid);

create or replace function public.get_quiz_questions_with_answers(p_quiz_id uuid)
returns table (
  question_id uuid,
  question_text text,
  options jsonb,
  correct_index int,
  marks int,
  order_no int,
  image_url text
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
    select qq.id, qq.question_text, qq.options, qq.correct_index, qq.marks, qq.order_no, qq.image_url
    from public.quiz_questions qq
    where qq.quiz_id = p_quiz_id
    order by qq.order_no;
end
$$;

grant execute on function public.get_quiz_questions_with_answers(uuid) to authenticated;

comment on function public.get_quiz_questions_with_answers(uuid) is
  'Quiz questions WITH correct_index and the optional question image — '
  'staff and teachers only. Never call this from a student-facing flow.';
