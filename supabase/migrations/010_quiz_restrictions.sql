-- 010: Quiz restrictions + question bank + secure (server-side) scoring.
-- Run AFTER 001-009 in the Supabase SQL Editor. Idempotent: safe to re-run.
--
-- NOTE (answer hiding): correct answers are NEVER returned to the student
-- client before submission. Students submit only selected option indexes to
-- public.submit_quiz_attempt(); scoring happens inside that SECURITY DEFINER
-- function. The function returns only {score,total,correct,total_q,passed}.
-- LIMITATION (honest): RLS on public.quiz_questions still allows any
-- authenticated user to SELECT correct_index (policy from 002). Until a
-- future hardening step replaces that policy with a staff-only read plus a
-- student-facing view/function that omits correct_index, a determined
-- student could read the answer key directly from the table. The app itself
-- never displays it before submission, and the secure RPC is the scoring
-- path of record.

-- ---------------------------------------------------------------------------
-- 1. New restriction columns on quizzes
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='description') then
    alter table public.quizzes add column description text;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='category') then
    alter table public.quizzes add column category text not null default 'general';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='start_at') then
    alter table public.quizzes add column start_at timestamptz;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='end_at') then
    alter table public.quizzes add column end_at timestamptz;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='attempt_limit') then
    alter table public.quizzes add column attempt_limit int not null default 1 check (attempt_limit > 0);
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='negative_mark') then
    alter table public.quizzes add column negative_mark numeric(10,2) not null default 0 check (negative_mark >= 0);
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='pass_mark') then
    alter table public.quizzes add column pass_mark numeric(10,2) not null default 0 check (pass_mark >= 0);
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='quizzes' and column_name='is_active') then
    alter table public.quizzes add column is_active boolean not null default true;
  end if;
end $$;

-- The 002 unique (quiz_id, user_id) constraint forbids attempt_limit > 1.
-- Drop any unique constraint on (quiz_id, user_id); the RPC enforces the
-- per-quiz attempt limit instead.
do $$ declare c record; begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.quiz_attempts'::regclass and contype = 'u'
      and pg_get_constraintdef(oid) ilike '%quiz_id%user_id%'
  loop
    execute 'alter table public.quiz_attempts drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;

create index if not exists idx_quizzes_batch_date on public.quizzes (batch_id, quiz_date);
create index if not exists idx_quiz_attempts_quiz_user on public.quiz_attempts (quiz_id, user_id);

-- ---------------------------------------------------------------------------
-- 2. Question bank
-- ---------------------------------------------------------------------------
create table if not exists public.question_bank (
  id uuid primary key default gen_random_uuid(),
  subject text,
  category text,
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  correct_index int not null default 0,
  marks int not null default 1 check (marks > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_question_bank_subject on public.question_bank (subject);

alter table public.question_bank enable row level security;
-- Staff (super_admin/admin via is_staff(), plus teachers) manage the bank;
-- only staff can read it (students never need bank rows — they get quiz
-- questions only through a quiz, and answers only via the scoring RPC).
drop policy if exists "staff manage" on public.question_bank;
create policy "staff manage" on public.question_bank for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'teacher'));
drop policy if exists "staff read" on public.question_bank;
create policy "staff read" on public.question_bank for select to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'));

-- ---------------------------------------------------------------------------
-- 3. Secure server-side scoring
--    submit_quiz_attempt(p_quiz_id, p_answers jsonb) -> jsonb
--    p_answers: JSON array of selected option indexes, one per question in
--    order_no order (-1 / null = unanswered). Returns only the result.
-- ---------------------------------------------------------------------------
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
        select 1 from public.students
        where id = v_student_id and batch_id = v_quiz.batch_id and status = 'active'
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
