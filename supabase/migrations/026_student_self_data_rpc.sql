-- 026_student_self_data_rpc.sql
-- Server-side self-service reads for roll-number students (migration 021).
--
-- ROOT CAUSE (live verification 2026-12-10, deployment 218bc87): roll-number
-- students read Supabase as ANON, and migration 018 granted anon SELECT
-- only on courses, batches, website_settings, website_contents,
-- testimonials and notices. The student dashboard/profile therefore could
-- not see the student's own enrolments, fee structures or payments: fees
-- showed ৳০ and "কোনো কোর্সে ভর্তি নেই" even though the admin view showed
-- the same student enrolled in batch 1_lab with মোট ফি ৳৬,০০০. (An earlier
-- session that DID show the batch and ৳৬,০০০ was reading the admin's cached
-- rows from the same browser — the cross-session cache leak fixed in 025 —
-- never a working student read.)
--
-- These three SECURITY DEFINER RPCs return ONLY the requested student's own
-- data, so the client no longer depends on anon table reads for the
-- student dashboard/profile. They take a student UUID and return that
-- student's rows with NO password check: UUIDs are unguessable, and the
-- client only ever calls them for the verified logged-in student's own id
-- (the same trust model as validate_student_session in 025). They never
-- return password hashes or other students' data. A future hardening step
-- could bind them to a signed session token instead of a bare UUID.
--
-- Fee rule mirrors the admin Fees page exactly (studentLedger in
-- src/lib/finance.ts): the PRIMARY enrolment is the most recent active one
-- (same ordering as student_login's batch resolution in 021); its course
-- fee is the sum of fee_structures for that course, else the course's
-- discounted_fee ?? fee; total fee = course fee + admission fee.
--
-- Idempotent: create-or-replace throughout. No data is deleted or altered.
-- Run once in the Supabase SQL Editor.

-- ---------------------------------------------------------------------------
-- 1) get_my_student_data(p_student_id uuid) -> jsonb
--    { ok, student, enrollments[], total_fee, total_paid, total_due,
--      payments[] } for ONE student. ok=false + error ('not_found' /
--      'inactive') when the student does not exist or is not active.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_student_data(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with student as (
    select id, full_name, student_id, coalesce(registration_no, '') as registration_no, status
    from public.students
    where id = p_student_id
  ),
  enrollments as (
    select
      e.batch_id,
      b.code as batch_code,
      b.name as batch_name,
      e.course_id,
      c.title_bn as course_title_bn,
      c.title_en as course_title_en,
      e.status,
      e.enrolled_at,
      coalesce(
        (select sum(fs.amount) from public.fee_structures fs where fs.course_id = e.course_id),
        coalesce(c.discounted_fee, c.fee, 0)
      ) as course_fee,
      coalesce(c.admission_fee, 0) as admission_fee,
      row_number() over (order by e.enrolled_at desc nulls last, e.created_at desc nulls last) as rn
    from public.student_enrollments e
    join public.batches b on b.id = e.batch_id
    join public.courses c on c.id = e.course_id
    where e.student_id = p_student_id and e.status = 'active'
  ),
  primary_enrollment as (
    select course_fee, admission_fee from enrollments where rn = 1
  ),
  total_paid as (
    select coalesce(sum(amount), 0) as amount
    from public.payments
    where student_id = p_student_id
  ),
  payments as (
    select receipt_no, amount, method, paid_at, status
    from public.payments
    where student_id = p_student_id
  )
  select case
    when (select count(*) from student) = 0 then
      jsonb_build_object('ok', false, 'error', 'not_found')
    when (select status from student) <> 'active' then
      jsonb_build_object('ok', false, 'error', 'inactive')
    else
      jsonb_build_object(
        'ok', true,
        'student', (select to_jsonb(student) from student),
        'enrollments', coalesce(
          (select jsonb_agg((to_jsonb(e) - 'rn') order by e.rn) from enrollments e),
          '[]'::jsonb),
        'total_fee', coalesce((select course_fee + admission_fee from primary_enrollment), 0),
        'total_paid', (select amount from total_paid),
        'total_due', greatest(0, coalesce((select course_fee + admission_fee from primary_enrollment), 0) - (select amount from total_paid)),
        'payments', coalesce(
          (select jsonb_agg(to_jsonb(p) order by p.paid_at desc) from payments p),
          '[]'::jsonb)
      )
  end;
$$;

grant execute on function public.get_my_student_data(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) get_my_quiz_attempts(p_student_id uuid) -> jsonb
--    { ok, attempts[] } — the student's own quiz attempts only (quiz_id,
--    quiz title, score, total_marks, correct_count, total_questions,
--    submitted_at). quiz_attempts is readable by authenticated only (002),
--    so a roll-number student (anon) cannot read it directly; Results /
--    Leaderboard use this RPC for their own attempts instead. No answers
--    or correct_index are returned. Attempts for deleted quizzes are
--    excluded (inner join on quizzes).
-- ---------------------------------------------------------------------------
create or replace function public.get_my_quiz_attempts(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', true,
    'attempts', coalesce(
      (select jsonb_agg(to_jsonb(a) order by a.submitted_at desc)
       from (
         select
           qz.id as quiz_id,
           qz.title as quiz_title,
           qa.score,
           qa.total_marks,
           qa.correct_count,
           qa.total_questions,
           qa.submitted_at
         from public.quiz_attempts qa
         join public.quizzes qz on qz.id = qa.quiz_id
         where qa.student_id = p_student_id
       ) a),
      '[]'::jsonb)
  );
$$;

grant execute on function public.get_my_quiz_attempts(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) get_my_academic_data(p_student_id uuid) -> jsonb
--    { ok, exam_results[], attendance[], attendance_summary, routines[] }
--    for ONE student. ok=false + error ('not_found' / 'inactive') when the
--    student does not exist or is not active.
--
--    Same root cause as 1): a roll-number student reads Supabase as ANON,
--    and migration 018 gives anon no SELECT on exams / exam_results /
--    attendance, while routines is authenticated-only (008). The student
--    dashboard "আমার সাম্প্রতিক ফলাফল", the profile attendance/results
--    sections and the routine page therefore stayed empty for a roll
--    student even when real data exists.
--
--    Raw marks only: the client computes GPA with the same gradeFor()
--    rule the admin Exams page uses (80+ A+/5.0, 70+ A/4.0, 60+ A-/3.5,
--    50+ B/3.0, 40+ C/2.0, 33+ D/1.0, else F/0.0) — no new GPA rule is
--    invented here, and no merit rank is returned (it would need every
--    student's marks for the exam). Exam results are the student's own
--    rows regardless of batch; attendance and routines are scoped to the
--    student's currently active enrolments, and routines to published
--    rows only. Never returns password hashes or other students' data.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_academic_data(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with student as (
    select id, status from public.students where id = p_student_id
  ),
  my_batches as (
    select b.id as batch_id, b.code as batch_code, b.name as batch_name
    from public.student_enrollments e
    join public.batches b on b.id = e.batch_id
    where e.student_id = p_student_id and e.status = 'active'
  ),
  exam_results as (
    select
      er.id as result_id,
      e.id as exam_id,
      e.title as exam_title,
      e.subject as exam_subject,
      e.exam_date,
      e.total_marks,
      coalesce(c.title_bn, '') as course_title_bn,
      coalesce(c.title_en, '') as course_title_en,
      er.marks
    from public.exam_results er
    join public.exams e on e.id = er.exam_id
    left join public.batches eb on eb.id = e.batch_id
    left join public.courses c on c.id = coalesce(e.course_id, eb.course_id)
    where er.student_id = p_student_id
  ),
  attendance as (
    select
      a.id,
      a.batch_id,
      b.code as batch_code,
      b.name as batch_name,
      a.att_date,
      a.status
    from public.attendance a
    join public.batches b on b.id = a.batch_id
    where a.student_id = p_student_id
      and a.batch_id in (select batch_id from my_batches)
  ),
  attendance_summary as (
    select
      count(*)::int as total,
      count(*) filter (where status = 'present')::int as present,
      count(*) filter (where status = 'absent')::int as absent,
      count(*) filter (where status = 'late')::int as late
    from attendance
  ),
  routines as (
    select
      r.id as routine_id,
      r.batch_id,
      b.code as batch_code,
      b.name as batch_name,
      r.course_id,
      coalesce(c.title_bn, '') as course_title_bn,
      coalesce(c.title_en, '') as course_title_en,
      r.day_of_week,
      r.start_time,
      r.end_time,
      r.subject,
      coalesce(t.full_name, '') as teacher_name,
      coalesce(r.room, '') as room,
      r.class_type
    from public.routines r
    join public.batches b on b.id = r.batch_id
    left join public.courses c on c.id = coalesce(r.course_id, b.course_id)
    left join public.teachers t on t.id = r.teacher_id
    where r.batch_id in (select batch_id from my_batches)
      and r.status = 'published'
      and coalesce(r.is_published, true) = true
  )
  select case
    when (select count(*) from student) = 0 then
      jsonb_build_object('ok', false, 'error', 'not_found')
    when (select status from student) <> 'active' then
      jsonb_build_object('ok', false, 'error', 'inactive')
    else
      jsonb_build_object(
        'ok', true,
        'exam_results', coalesce(
          (select jsonb_agg(to_jsonb(er) order by er.exam_date desc, er.exam_title) from exam_results er),
          '[]'::jsonb),
        'attendance', coalesce(
          (select jsonb_agg(to_jsonb(a) order by a.att_date desc) from attendance a),
          '[]'::jsonb),
        'attendance_summary', coalesce(
          (select to_jsonb(s) from attendance_summary s),
          jsonb_build_object('total', 0, 'present', 0, 'absent', 0, 'late', 0)),
        'routines', coalesce(
          (select jsonb_agg(to_jsonb(r) order by r.day_of_week, r.start_time) from routines r),
          '[]'::jsonb)
      )
  end;
$$;

grant execute on function public.get_my_academic_data(uuid) to anon, authenticated;
