-- 021_student_login.sql — student login with roll number + password.
--
-- Students do NOT get a Supabase Auth account: the app must never use a
-- service_role key, so it cannot create auth users. Instead a student logs
-- in with the registration/roll number they receive when their admission is
-- approved (students.registration_no, or the student_id as a fallback) plus
-- a password whose bcrypt hash lives on the students row.
--
-- SECURITY NOTES (read before changing anything here):
--   * password_hash is NEVER returned to the client. It is only read inside
--     these SECURITY DEFINER functions. The functions below are the ONLY
--     way to check or set a student password.
--   * The hash column itself cannot be hidden with a per-column RLS policy
--     in plain Postgres, and migration 018 grants authenticated users full
--     DML on all tables — so a staff member with direct database access
--     could technically SELECT password_hash. The app never selects it
--     (loadFromSupabase maps only the named columns it needs), and bcrypt
--     hashes are one-way. True per-student row isolation is a separate,
--     larger change (see the project report).
--   * student_login / student_change_password are callable by anon because
--     a student has no Supabase Auth session. The password itself (checked
--     inside the function with crypt()) is the only credential.
--   * set_student_password refuses every caller except staff (is_staff()).
--   * Requires migration 005 (registration_no column on students).
--   * submit_quiz_attempt_student mirrors the 010 server-side scoring RPC
--     for roll-number logins: the 010 RPC requires auth.uid(), which a
--     student session does not have, so without this the student's quiz
--     would have no server-side score at all.
-- Safe to re-run (CREATE OR REPLACE + IF NOT EXISTS).

create extension if not exists pgcrypto;

alter table public.students add column if not exists password_hash text;
comment on column public.students.password_hash is
  'bcrypt hash of the student roll-number login password. NEVER select this column from the app — only the SECURITY DEFINER functions in 021 read it. Set via set_student_password (staff) or student_change_password (student).';

-- Index for the roll-number lookup (case-insensitive match in the function).
create index if not exists idx_students_registration_no on public.students (registration_no);

-- ---------------------------------------------------------------------------
-- student_login(p_roll, p_password) -> jsonb
-- Finds the student by registration_no (or student_id), verifies the bcrypt
-- password, and returns only public identity fields — never the hash.
-- Errors: 'not_found' | 'no_password' | 'wrong_password' | 'inactive'.
-- ---------------------------------------------------------------------------
create or replace function public.student_login(p_roll text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_roll text := upper(trim(coalesce(p_roll, '')));
  s record;
  v_batch uuid;
begin
  if v_roll = '' or coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;

  select * into s from public.students
  where upper(trim(coalesce(registration_no, ''))) = v_roll
     or upper(trim(student_id)) = v_roll
  limit 1;

  if s is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if s.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'inactive');
  end if;
  if s.password_hash is null or s.password_hash = '' then
    return jsonb_build_object('ok', false, 'error', 'no_password');
  end if;
  if crypt(p_password, s.password_hash) <> s.password_hash then
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;

  -- Batch lives in student_enrollments (students has no batch_id column).
  select batch_id into v_batch from public.student_enrollments
  where student_id = s.id and status = 'active'
  order by enrolled_at desc nulls last, created_at desc nulls last
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'student_id', s.id,
    'student_code', s.student_id,
    'full_name', s.full_name,
    'registration_no', coalesce(s.registration_no, s.student_id),
    'batch_id', v_batch
  );
end;
$$;
grant execute on function public.student_login(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- student_change_password(p_student_id, p_old, p_new) -> jsonb
-- A logged-in student changes their own password. The old password is the
-- only authorisation (students have no auth session). New password >= 6 chars.
-- ---------------------------------------------------------------------------
create or replace function public.student_change_password(p_student_id uuid, p_old text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_student_id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if coalesce(p_new, '') = '' or length(p_new) < 6 then
    return jsonb_build_object('ok', false, 'error', 'too_short');
  end if;
  select password_hash into v_hash from public.students where id = p_student_id;
  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'no_password');
  end if;
  if crypt(p_old, v_hash) <> v_hash then
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;
  update public.students
  set password_hash = crypt(p_new, gen_salt('bf'))
  where id = p_student_id;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.student_change_password(uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- set_student_password(p_student_id, p_password) -> boolean
-- Staff only (super_admin / admin via is_staff()): set or reset a student's
-- login password — used when an admission is approved and when a student
-- forgets their password. Returns false when refused / too short.
-- ---------------------------------------------------------------------------
create or replace function public.set_student_password(p_student_id uuid, p_password text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_staff() then
    return false;
  end if;
  if p_student_id is null or coalesce(p_password, '') = '' or length(p_password) < 6 then
    return false;
  end if;
  update public.students
  set password_hash = crypt(p_password, gen_salt('bf'))
  where id = p_student_id;
  return found;
end;
$$;
revoke execute on function public.set_student_password(uuid, text) from public, anon;
grant execute on function public.set_student_password(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- submit_quiz_attempt_student(p_quiz_id, p_student_id, p_answers) -> jsonb
-- Server-side scoring for roll-number logins. Same rules as the 010
-- submit_quiz_attempt RPC (active quiz, time window, attempt limit, batch
-- enrolment, correct -> +marks, wrong -> -negative_mark, floored at 0),
-- except the student is identified by p_student_id instead of auth.uid().
-- Returns {score, total, correct, total_q, passed} — never the answer key.
-- ---------------------------------------------------------------------------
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
