-- 024_qa_fixes.sql — SQA fixes found by the 2026-12-10 QA pass.
-- Run AFTER 001-023. Idempotent: CREATE OR REPLACE + grants, safe to re-run.
-- No service_role key is used anywhere.
--
-- 1. BUG (010): public.submit_quiz_attempt() checked enrolment with a
--    second EXISTS on public.students.batch_id — a column that DOES NOT
--    EXIST (batch membership lives in student_enrollments / batch_students).
--    For a student NOT enrolled in the quiz batch, that subquery raised
--    "column batch_id does not exist" instead of the clean 'not_enrolled'
--    error, so an auth-session student taking a batch-restricted quiz got a
--    database error. Fixed: the fallback check now reads batch_students.
--    (Only the enrolment block changed; the rest of the function is the
--    exact 010 version.)
-- 2. GAP (021): public.submit_quiz_attempt_student() never checked
--    is_published, while the 010 RPC does. An unpublished quiz could be
--    submitted by a roll-number student who knew its id. Fixed: same
--    'quiz_not_published' check as 010. (Only that check was added.)
-- 3. GAP (016/roll-students): public.get_quiz_questions() was granted to
--    authenticated only, but roll-number students read Supabase as anon
--    (they have no auth session), so their quizzes loaded with ZERO
--    questions and QuizTake showed "এই কুইজে কোনো প্রশ্ন নেই।". Fixed:
--    grant execute to anon. This is safe: the function is SECURITY DEFINER
--    and only serves published + active quizzes, and it NEVER returns
--    correct_index. Time-window / enrolment / attempt-limit enforcement
--    stays in the submit RPCs (010/021).
--
create or replace function public.submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz record;
  v_student_id uuid;
  v_attempts int;
  v_total numeric(10,2) := 0;
  v_score numeric(10,2) := 0;
  v_correct int := 0;
  v_total_q int := 0;
  v_attempt_id uuid;
  v_q record;
  v_selected int;
  v_i int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if v_quiz is null then
    raise exception 'quiz_not_found';
  end if;
  if not coalesce(v_quiz.is_published, false) then
    raise exception 'quiz_not_published';
  end if;
  if not coalesce(v_quiz.is_active, true) then
    raise exception 'quiz_not_active';
  end if;
  -- Time window: explicit start/end win; otherwise the quiz_date governs
  -- (not before its date, and not after it when no window is set).
  if v_quiz.start_at is not null and now() < v_quiz.start_at then
    raise exception 'quiz_not_started';
  end if;
  if v_quiz.end_at is not null and now() > v_quiz.end_at then
    raise exception 'quiz_ended';
  end if;
  if v_quiz.start_at is null and v_quiz.end_at is null then
    if current_date < v_quiz.quiz_date then
      raise exception 'quiz_not_started';
    end if;
    if current_date > v_quiz.quiz_date then
      raise exception 'quiz_ended';
    end if;
  end if;

  -- Attempt limit (per quiz, per user).
  select count(*) into v_attempts
  from public.quiz_attempts
  where quiz_id = p_quiz_id and user_id = v_uid;
  if v_attempts >= coalesce(v_quiz.attempt_limit, 1) then
    raise exception 'attempt_limit_reached';
  end if;

  -- Enrollment: staff bypass; otherwise the caller must be an active
  -- student enrolled in the quiz batch (via student_enrollments, or via
  -- students.batch_id). A quiz with no batch allows any active student.
  if not (public.is_staff() or public.has_role(v_uid, 'teacher')) then
    select id into v_student_id
    from public.students
    where profile_id = v_uid and status = 'active'
    limit 1;
    if v_student_id is null then
      raise exception 'not_enrolled';
    end if;
    if v_quiz.batch_id is not null then
      if not exists (
        select 1 from public.student_enrollments
        where student_id = v_student_id and batch_id = v_quiz.batch_id and status = 'active'
      ) and not exists (
        select 1 from public.batch_students
        where student_id = v_student_id and batch_id = v_quiz.batch_id
      ) then
        raise exception 'not_enrolled';
      end if;
    end if;
  else
    select id into v_student_id
    from public.students
    where profile_id = v_uid
    limit 1;
  end if;

  -- Score server-side: correct -> +marks; wrong (answered, not correct) ->
  -- -negative_mark; unanswered -> 0. Total floored at 0.
  for v_q in
    select question_text, correct_index, marks
    from public.quiz_questions
    where quiz_id = p_quiz_id
    order by order_no asc, created_at asc
  loop
    v_total_q := v_total_q + 1;
    v_total := v_total + v_q.marks;
    v_selected := null;
    if p_answers is not null and jsonb_typeof(p_answers) = 'array' and v_i < jsonb_array_length(p_answers) then
      begin
        v_selected := (p_answers ->> v_i)::int;
      exception when others then
        v_selected := null;
      end;
    end if;
    if v_selected is not null and v_selected = v_q.correct_index then
      v_correct := v_correct + 1;
      v_score := v_score + v_q.marks;
    elsif v_selected is not null and v_selected >= 0 then
      v_score := v_score - coalesce(v_quiz.negative_mark, 0);
    end if;
    v_i := v_i + 1;
  end loop;
  if v_score < 0 then
    v_score := 0;
  end if;

  insert into public.quiz_attempts
    (quiz_id, student_id, user_id, score, total_marks, correct_count, total_questions, started_at, submitted_at)
  values
    (p_quiz_id, v_student_id, v_uid, v_score, v_total, v_correct, v_total_q, now(), now())
  returning id into v_attempt_id;

  -- Store the student's selections (indexes only — never the answer key).
  v_i := 0;
  if p_answers is not null and jsonb_typeof(p_answers) = 'array' then
    for v_i in 0 .. greatest(jsonb_array_length(p_answers) - 1, 0) loop
      begin
        insert into public.quiz_answers (attempt_id, question_index, selected_index)
        values (v_attempt_id, v_i, (p_answers ->> v_i)::int)
        on conflict (attempt_id, question_index) do nothing;
      exception when others then
        null;
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'score', v_score,
    'total', v_total,
    'correct', v_correct,
    'total_q', v_total_q,
    'passed', v_score >= coalesce(v_quiz.pass_mark, 0)
  );
end;
$$;

grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;

create or replace function public.submit_quiz_attempt_student(p_quiz_id uuid, p_student_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_quiz record;
  v_attempts int;
  v_total numeric(10,2) := 0;
  v_score numeric(10,2) := 0;
  v_correct int := 0;
  v_total_q int := 0;
  v_attempt_id uuid;
  v_q record;
  v_selected int;
  v_i int := 0;
begin
  if p_student_id is null then
    raise exception 'not_enrolled';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and status = 'active') then
    raise exception 'not_enrolled';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if v_quiz is null then
    raise exception 'quiz_not_found';
  end if;
  if not coalesce(v_quiz.is_published, false) then
    raise exception 'quiz_not_published';
  end if;
  if not coalesce(v_quiz.is_active, true) then
    raise exception 'quiz_not_active';
  end if;
  if v_quiz.start_at is not null and now() < v_quiz.start_at then
    raise exception 'quiz_not_started';
  end if;
  if v_quiz.end_at is not null and now() > v_quiz.end_at then
    raise exception 'quiz_ended';
  end if;
  if v_quiz.start_at is null and v_quiz.end_at is null then
    if current_date < v_quiz.quiz_date then
      raise exception 'quiz_not_started';
    end if;
    if current_date > v_quiz.quiz_date then
      raise exception 'quiz_ended';
    end if;
  end if;

  select count(*) into v_attempts
  from public.quiz_attempts
  where quiz_id = p_quiz_id and student_id = p_student_id;
  if v_attempts >= coalesce(v_quiz.attempt_limit, 1) then
    raise exception 'attempt_limit_reached';
  end if;

  if v_quiz.batch_id is not null then
    if not exists (
      select 1 from public.student_enrollments
      where student_id = p_student_id and batch_id = v_quiz.batch_id and status = 'active'
    ) then
      raise exception 'not_enrolled';
    end if;
  end if;

  for v_q in
    select question_text, correct_index, marks
    from public.quiz_questions
    where quiz_id = p_quiz_id
    order by order_no asc, created_at asc
  loop
    v_total_q := v_total_q + 1;
    v_total := v_total + v_q.marks;
    v_selected := null;
    if p_answers is not null and jsonb_typeof(p_answers) = 'array' and v_i < jsonb_array_length(p_answers) then
      begin
        v_selected := (p_answers ->> v_i)::int;
      exception when others then
        v_selected := null;
      end;
    end if;
    if v_selected is not null and v_selected = v_q.correct_index then
      v_correct := v_correct + 1;
      v_score := v_score + v_q.marks;
    elsif v_selected is not null and v_selected >= 0 then
      v_score := v_score - coalesce(v_quiz.negative_mark, 0);
    end if;
    v_i := v_i + 1;
  end loop;
  if v_score < 0 then
    v_score := 0;
  end if;

  insert into public.quiz_attempts
    (quiz_id, student_id, user_id, score, total_marks, correct_count, total_questions, started_at, submitted_at)
  values
    (p_quiz_id, p_student_id, null, v_score, v_total, v_correct, v_total_q, now(), now())
  returning id into v_attempt_id;

  v_i := 0;
  if p_answers is not null and jsonb_typeof(p_answers) = 'array' then
    for v_i in 0 .. greatest(jsonb_array_length(p_answers) - 1, 0) loop
      begin
        insert into public.quiz_answers (attempt_id, question_index, selected_index)
        values (v_attempt_id, v_i, (p_answers ->> v_i)::int)
        on conflict (attempt_id, question_index) do nothing;
      exception when others then
        null;
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'score', v_score,
    'total', v_total,
    'correct', v_correct,
    'total_q', v_total_q,
    'passed', v_score >= coalesce(v_quiz.pass_mark, 0)
  );
end;
$$;
grant execute on function public.submit_quiz_attempt_student(uuid, uuid, jsonb) to anon, authenticated;

-- 3. get_quiz_questions() for roll-number (anon) students -------------------
grant execute on function public.get_quiz_questions(uuid) to anon;
