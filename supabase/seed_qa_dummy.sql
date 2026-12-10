-- ============================================================================
-- seed_qa_dummy.sql — QA DUMMY DATA for Contest Coaching CCMS
-- ----------------------------------------------------------------------------
-- Purpose: populate EVERY sector of the system with clearly-marked dummy
-- data so the whole site can be tested end-to-end (students, teachers,
-- salary, batches, enrollments, routine, attendance, exams, fees, notices,
-- quizzes, results, leaderboard, finance).
--
-- SAFETY:
--   * Idempotent: every insert is guarded (ON CONFLICT DO NOTHING or
--     WHERE NOT EXISTS on a natural key), so running this file twice never
--     creates duplicates.
--   * NEVER touches real data: no UPDATE/DELETE on existing rows, no new
--     courses (the 4 existing courses are reused), no CMS rows, no
--     testimonials, no materials, no activity_logs.
--   * NO passwords: dummy students have NO password_hash, so they cannot
--     log in with roll-number login until staff sets one (Students page
--     -> "পাসওয়ার্ড সেট / রিসেট করুন"). No plaintext password is in
--     this file.
--   * All dummy rows are marked "(ডামি)" in a visible text field and use
--     registration numbers REG-2026-101..108, receipt numbers RCP-QA-* /
--     TPAY-QA-* and the example.com email domain, so they are easy to find
--     and delete later:
--       DELETE FROM public.quiz_answers WHERE attempt_id IN
--         (SELECT id FROM public.quiz_attempts WHERE student_id IN
--          (SELECT id FROM public.students WHERE registration_no LIKE 'REG-2026-1%'));
--       DELETE FROM public.quiz_attempts WHERE student_id IN
--         (SELECT id FROM public.students WHERE registration_no LIKE 'REG-2026-1%');
--       DELETE FROM public.exam_results WHERE student_id IN
--         (SELECT id FROM public.students WHERE registration_no LIKE 'REG-2026-1%');
--       DELETE FROM public.payments WHERE receipt_no LIKE 'RCP-QA-%';
--       DELETE FROM public.attendance WHERE batch_id IN
--         (SELECT id FROM public.batches WHERE code IN ('SSC-26-B','HSC-26-B'));
--       DELETE FROM public.student_enrollments WHERE student_id IN
--         (SELECT id FROM public.students WHERE registration_no LIKE 'REG-2026-1%');
--       DELETE FROM public.batch_students WHERE student_id IN
--         (SELECT id FROM public.students WHERE registration_no LIKE 'REG-2026-1%');
--       DELETE FROM public.routines WHERE batch_id IN
--         (SELECT id FROM public.batches WHERE code IN ('SSC-26-B','HSC-26-B'));
--       DELETE FROM public.teacher_class_records WHERE teacher_id IN
--         (SELECT id FROM public.teachers WHERE email LIKE '%@example.com');
--       DELETE FROM public.teacher_payments WHERE receipt_no LIKE 'TPAY-QA-%';
--       DELETE FROM public.exams WHERE title LIKE '%(ডামি)%';
--       DELETE FROM public.notices WHERE title LIKE '%(ডামি)%';
--       DELETE FROM public.expenses WHERE title LIKE '%(ডামি)%';
--       DELETE FROM public.quiz_questions WHERE quiz_id IN
--         (SELECT id FROM public.quizzes WHERE title LIKE '%(ডামি)%');
--       DELETE FROM public.quizzes WHERE title LIKE '%(ডামি)%';
--       DELETE FROM public.batches WHERE code IN ('SSC-26-B','HSC-26-B');
--       DELETE FROM public.teachers WHERE email LIKE '%@example.com';
--       DELETE FROM public.students WHERE registration_no LIKE 'REG-2026-1%';
--   * Run AFTER migrations 001-023. Requires: courses ssc-science /
--     hsc-science / medical-admission (seed.sql), academic year '2026'
--     (005), and the sample quiz 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১'
--     (created 2026-12-10). If a lookup finds nothing (e.g. no medical
--     batch exists yet), that section inserts nothing instead of failing.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TEACHERS (5 dummy teachers, example.com emails = natural key)
-- ----------------------------------------------------------------------------
insert into public.teachers (full_name, subject, bio, phone, email, address, qualification, specialization, joining_date, employment_status, assigned_course_ids, assigned_batch_ids)
select 'মো. রহিম উদ্দিন', 'পদার্থবিজ্ঞান', 'ডামি শিক্ষক — QA টেস্টের জন্য।', '01720101111', 'rahim.uddin@example.com', 'রাজশাহী (ডামি)', 'এমএসসি, পদার্থবিজ্ঞান, রাজশাহী বিশ্ববিদ্যালয়', 'পদার্থবিজ্ঞান', '2026-01-05', 'active',
  array[(select id from public.courses where slug = 'ssc-science'), (select id from public.courses where slug = 'hsc-science')],
  array[]::uuid[]
where not exists (select 1 from public.teachers where email = 'rahim.uddin@example.com');

insert into public.teachers (full_name, subject, bio, phone, email, address, qualification, specialization, joining_date, employment_status, assigned_course_ids, assigned_batch_ids)
select 'শারমিন সুলতানা', 'রসায়ন', 'ডামি শিক্ষক — QA টেস্টের জন্য।', '01720202222', 'sharmin.sultana@example.com', 'রাজশাহী (ডামি)', 'এমএসসি, রসায়ন, রাজশাহী বিশ্ববিদ্যালয়', 'রসায়ন', '2026-01-05', 'active',
  array[(select id from public.courses where slug = 'ssc-science'), (select id from public.courses where slug = 'hsc-science')],
  array[]::uuid[]
where not exists (select 1 from public.teachers where email = 'sharmin.sultana@example.com');

insert into public.teachers (full_name, subject, bio, phone, email, address, qualification, specialization, joining_date, employment_status, assigned_course_ids, assigned_batch_ids)
select 'মো. কামরুল হাসান', 'গণিত', 'ডামি শিক্ষক — QA টেস্টের জন্য।', '01720303333', 'kamrul.hasan@example.com', 'রাজশাহী (ডামি)', 'এমএসসি, গণিত, রাজশাহী বিশ্ববিদ্যালয়', 'গণিত', '2026-01-05', 'active',
  array[(select id from public.courses where slug = 'ssc-science'), (select id from public.courses where slug = 'hsc-science')],
  array[]::uuid[]
where not exists (select 1 from public.teachers where email = 'kamrul.hasan@example.com');

insert into public.teachers (full_name, subject, bio, phone, email, address, qualification, specialization, joining_date, employment_status, assigned_course_ids, assigned_batch_ids)
select 'ফাতেমা বেগম', 'জীববিজ্ঞান', 'ডামি শিক্ষক — QA টেস্টের জন্য।', '01720404444', 'fatema.begum@example.com', 'রাজশাহী (ডামি)', 'এমএসসি, প্রাণিবিদ্যা, রাজশাহী বিশ্ববিদ্যালয়', 'জীববিজ্ঞান', '2026-01-05', 'active',
  array[(select id from public.courses where slug = 'medical-admission')],
  array[]::uuid[]
where not exists (select 1 from public.teachers where email = 'fatema.begum@example.com');

insert into public.teachers (full_name, subject, bio, phone, email, address, qualification, specialization, joining_date, employment_status, assigned_course_ids, assigned_batch_ids)
select 'মো. আব্দুল্লাহ আল মামুন', 'ইংরেজি', 'ডামি শিক্ষক — QA টেস্টের জন্য।', '01720505555', 'mamun@example.com', 'রাজশাহী (ডামি)', 'এমএ, ইংরেজি, রাজশাহী বিশ্ববিদ্যালয়', 'ইংরেজি', '2026-01-05', 'active',
  array[(select id from public.courses where slug = 'hsc-science')],
  array[]::uuid[]
where not exists (select 1 from public.teachers where email = 'mamun@example.com');

-- ----------------------------------------------------------------------------
-- 2. STUDENTS (8 dummy students, REG-2026-101..108 — NO password_hash)
-- ----------------------------------------------------------------------------
insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00101', 'রাকিব হোসেন (ডামি)', 'মো. আব্দুল হক', 'আমিনা খাতুন', '01710101101', 'rakib.qa@example.com', 'male', 'বিনোদপুর উচ্চ বিদ্যালয়', 'SSC', 'Science', 'বিনোদপুর, রাজশাহী', 'active', 2026, 'REG-2026-101', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00101' or registration_no = 'REG-2026-101');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00102', 'সুমাইয়া আক্তার (ডামি)', 'মো. জামাল উদ্দিন', 'নাসরিন আক্তার', '01710202202', 'sumaiya.qa@example.com', 'female', 'বিনোদপুর উচ্চ বিদ্যালয়', 'SSC', 'Science', 'বিনোদপুর, রাজশাহী', 'active', 2026, 'REG-2026-102', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00102' or registration_no = 'REG-2026-102');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00103', 'তানভীর আহমেদ (ডামি)', 'মো. সেলিম রেজা', 'রোকেয়া বেগম', '01710303303', 'tanvir.qa@example.com', 'male', 'বিনোদপুর উচ্চ বিদ্যালয়', 'SSC', 'Science', 'বিনোদপুর, রাজশাহী', 'active', 2026, 'REG-2026-103', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00103' or registration_no = 'REG-2026-103');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00104', 'মেহজাবিন চৌধুরী (ডামি)', 'মো. আনোয়ার হোসেন', 'সালমা খাতুন', '01710404404', 'mehjabin.qa@example.com', 'female', 'রাজশাহী কলেজ', 'HSC', 'Science', 'সাহেব বাজার, রাজশাহী', 'active', 2026, 'REG-2026-104', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00104' or registration_no = 'REG-2026-104');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00105', 'আরিফুল ইসলাম (ডামি)', 'মো. বাবুল মিয়া', 'জাহানারা বেগম', '01710505505', 'ariful.qa@example.com', 'male', 'রাজশাহী কলেজ', 'HSC', 'Science', 'সাহেব বাজার, রাজশাহী', 'active', 2026, 'REG-2026-105', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00105' or registration_no = 'REG-2026-105');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00106', 'ফারহানা ইয়াসমিন (ডামি)', 'মো. রফিকুল ইসলাম', 'মরিয়ম বেগম', '01710606606', 'farhana.qa@example.com', 'female', 'রাজশাহী কলেজ', 'HSC', 'Science', 'সাহেব বাজার, রাজশাহী', 'active', 2026, 'REG-2026-106', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00106' or registration_no = 'REG-2026-106');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00107', 'সাকিব আল হাসান (ডামি)', 'মো. হাবিবুর রহমান', 'শিরিন আক্তার', '01710707707', 'sakib.qa@example.com', 'male', 'রাজশাহী কলেজ', 'Admission', 'Medical', 'বিনোদপুর, রাজশাহী', 'active', 2026, 'REG-2026-107', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00107' or registration_no = 'REG-2026-107');

insert into public.students (student_id, full_name, father_name, mother_name, mobile, email, gender, institution, class_level, group_name, address, status, admission_year, registration_no, academic_year_id)
select 'STU-2026-00108', 'তাসনিম রহমান (ডামি)', 'মো. নাজমুল হক', 'ফেরদৌসি বেগম', '01710808808', 'tasnim.qa@example.com', 'female', 'রাজশাহী কলেজ', 'Admission', 'Medical', 'বিনোদপুর, রাজশাহী', 'active', 2026, 'REG-2026-108', (select id from public.academic_years where name = '2026' limit 1)
where not exists (select 1 from public.students where student_id = 'STU-2026-00108' or registration_no = 'REG-2026-108');

-- ----------------------------------------------------------------------------
-- 3. BATCHES (2 new dummy batches under the existing SSC/HSC courses.
--    Live already has 1 batch per course; these codes are new.)
-- ----------------------------------------------------------------------------
insert into public.batches (course_id, code, name, teacher_id, start_date, end_date, capacity, status)
select (select id from public.courses where slug = 'ssc-science'), 'SSC-26-B', 'এসএসসি ব্যাচ বি (ডামি)',
  (select id from public.teachers where email = 'rahim.uddin@example.com'), '2026-12-01', '2027-06-30', 40, 'running'
where (select id from public.courses where slug = 'ssc-science') is not null
on conflict (code) do nothing;

insert into public.batches (course_id, code, name, teacher_id, start_date, end_date, capacity, status)
select (select id from public.courses where slug = 'hsc-science'), 'HSC-26-B', 'এইচএসসি ব্যাচ বি (ডামি)',
  (select id from public.teachers where email = 'kamrul.hasan@example.com'), '2026-12-01', '2027-06-30', 40, 'running'
where (select id from public.courses where slug = 'hsc-science') is not null
on conflict (code) do nothing;
insert into public.batches (course_id, code, name, teacher_id, start_date, end_date, capacity, status)
select (select id from public.courses where slug = 'medical-admission'), 'MED-26-B', 'মেডিকেল ব্যাচ বি (ডামি)',
  (select id from public.teachers where email = 'fatema.begum@example.com'), '2026-12-01', '2027-06-30', 40, 'running'
where (select id from public.courses where slug = 'medical-admission') is not null
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- 4. ENROLLMENTS (student_enrollments + batch_students)
--    101-103 -> SSC-26-B, 104-106 -> HSC-26-B, 107-108 -> first Medical batch
-- ----------------------------------------------------------------------------
insert into public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
select s.id, b.id, b.course_id, (select id from public.academic_years where name = '2026' limit 1), '2026-12-01', 'active'
from public.students s
join public.batches b on b.code = (
  case when s.registration_no in ('REG-2026-101','REG-2026-102','REG-2026-103') then 'SSC-26-B'
       when s.registration_no in ('REG-2026-104','REG-2026-105','REG-2026-106') then 'HSC-26-B' end)
where s.registration_no in ('REG-2026-101','REG-2026-102','REG-2026-103','REG-2026-104','REG-2026-105','REG-2026-106')
  and not exists (select 1 from public.student_enrollments e where e.student_id = s.id and e.batch_id = b.id and e.academic_year_id = (select id from public.academic_years where name = '2026' limit 1));

insert into public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
select s.id, b.id, b.course_id, (select id from public.academic_years where name = '2026' limit 1), '2026-12-01', 'active'
from public.students s
join lateral (select id, course_id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) b on true
where s.registration_no in ('REG-2026-107','REG-2026-108')
  and not exists (select 1 from public.student_enrollments e where e.student_id = s.id and e.batch_id = b.id and e.academic_year_id = (select id from public.academic_years where name = '2026' limit 1));

insert into public.batch_students (batch_id, student_id)
select b.id, s.id
from public.students s
join public.batches b on b.code = (
  case when s.registration_no in ('REG-2026-101','REG-2026-102','REG-2026-103') then 'SSC-26-B'
       when s.registration_no in ('REG-2026-104','REG-2026-105','REG-2026-106') then 'HSC-26-B' end)
where s.registration_no in ('REG-2026-101','REG-2026-102','REG-2026-103','REG-2026-104','REG-2026-105','REG-2026-106')
on conflict (batch_id, student_id) do nothing;

insert into public.batch_students (batch_id, student_id)
select b.id, s.id
from public.students s
join lateral (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) b on true
where s.registration_no in ('REG-2026-107','REG-2026-108')
on conflict (batch_id, student_id) do nothing;

-- ----------------------------------------------------------------------------
-- 5. TEACHER CLASS RECORDS (amount = duration_min/60 * rate_per_class)
--    রহিম: 3 x 60min @800 = 2400 | শারমিন: 3 x 60min @800 = 2400
--    কামরুল: 3 x 90min @1000 = 4500 | ফাতেমা: 2 x 60min @800 = 1600
--    মামুন: 2 x 60min @700 = 1400
-- ----------------------------------------------------------------------------
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'rahim.uddin@example.com'),
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'পদার্থবিজ্ঞান', '2026-12-06', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'rahim.uddin@example.com') and r.class_date = '2026-12-06' and r.subject = 'পদার্থবিজ্ঞান');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'rahim.uddin@example.com'),
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'পদার্থবিজ্ঞান', '2026-12-08', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'rahim.uddin@example.com') and r.class_date = '2026-12-08' and r.subject = 'পদার্থবিজ্ঞান');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'rahim.uddin@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'পদার্থবিজ্ঞান', '2026-12-09', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'rahim.uddin@example.com') and r.class_date = '2026-12-09' and r.subject = 'পদার্থবিজ্ঞান');

insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'sharmin.sultana@example.com'),
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'রসায়ন', '2026-12-06', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'sharmin.sultana@example.com') and r.class_date = '2026-12-06' and r.subject = 'রসায়ন');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'sharmin.sultana@example.com'),
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'রসায়ন', '2026-12-08', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'sharmin.sultana@example.com') and r.class_date = '2026-12-08' and r.subject = 'রসায়ন');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'sharmin.sultana@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'রসায়ন', '2026-12-09', 60, 800, 800, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'sharmin.sultana@example.com') and r.class_date = '2026-12-09' and r.subject = 'রসায়ন');

insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'kamrul.hasan@example.com'),
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'গণিত', '2026-12-07', 90, 1000, 1500, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'kamrul.hasan@example.com') and r.class_date = '2026-12-07' and r.subject = 'গণিত');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'kamrul.hasan@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'গণিত', '2026-12-08', 90, 1000, 1500, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'kamrul.hasan@example.com') and r.class_date = '2026-12-08' and r.subject = 'গণিত');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'kamrul.hasan@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'গণিত', '2026-12-10', 90, 1000, 1500, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'kamrul.hasan@example.com') and r.class_date = '2026-12-10' and r.subject = 'গণিত');

insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'fatema.begum@example.com'),
  (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1),
  (select id from public.courses where slug = 'medical-admission'),
  'জীববিজ্ঞান', '2026-12-07', 60, 800, 800, 'ডামি ক্লাস'
where (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) is not null
  and not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'fatema.begum@example.com') and r.class_date = '2026-12-07' and r.subject = 'জীববিজ্ঞান');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'fatema.begum@example.com'),
  (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1),
  (select id from public.courses where slug = 'medical-admission'),
  'জীববিজ্ঞান', '2026-12-09', 60, 800, 800, 'ডামি ক্লাস'
where (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) is not null
  and not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'fatema.begum@example.com') and r.class_date = '2026-12-09' and r.subject = 'জীববিজ্ঞান');

insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'mamun@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'ইংরেজি', '2026-12-08', 60, 700, 700, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'mamun@example.com') and r.class_date = '2026-12-08' and r.subject = 'ইংরেজি');
insert into public.teacher_class_records (teacher_id, batch_id, course_id, subject, class_date, duration_min, rate_per_class, amount, note)
select (select id from public.teachers where email = 'mamun@example.com'),
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'ইংরেজি', '2026-12-10', 60, 700, 700, 'ডামি ক্লাস'
where not exists (select 1 from public.teacher_class_records r where r.teacher_id = (select id from public.teachers where email = 'mamun@example.com') and r.class_date = '2026-12-10' and r.subject = 'ইংরেজি');

-- ----------------------------------------------------------------------------
-- 6. TEACHER PAYMENTS (salary test: রহিম fully paid 2400/2400,
--    শারমিন partial 1500/2400, কামরুল unpaid 0/4500,
--    ফাতেমা fully paid 1600/1600, মামুন partial 700/1400)
-- ----------------------------------------------------------------------------
insert into public.teacher_payments (teacher_id, amount, paid_at, method, note, receipt_no)
select (select id from public.teachers where email = 'rahim.uddin@example.com'), 1200, '2026-12-05', 'bank', 'ডামি বেতন — ১ম কিস্তি', 'TPAY-QA-001'
where not exists (select 1 from public.teacher_payments where receipt_no = 'TPAY-QA-001');
insert into public.teacher_payments (teacher_id, amount, paid_at, method, note, receipt_no)
select (select id from public.teachers where email = 'rahim.uddin@example.com'), 1200, '2026-12-09', 'bank', 'ডামি বেতন — ২য় কিস্তি', 'TPAY-QA-002'
where not exists (select 1 from public.teacher_payments where receipt_no = 'TPAY-QA-002');
insert into public.teacher_payments (teacher_id, amount, paid_at, method, note, receipt_no)
select (select id from public.teachers where email = 'sharmin.sultana@example.com'), 1500, '2026-12-06', 'bKash', 'ডামি বেতন — আংশিক', 'TPAY-QA-003'
where not exists (select 1 from public.teacher_payments where receipt_no = 'TPAY-QA-003');
insert into public.teacher_payments (teacher_id, amount, paid_at, method, note, receipt_no)
select (select id from public.teachers where email = 'fatema.begum@example.com'), 1600, '2026-12-08', 'cash', 'ডামি বেতন — সম্পূর্ণ', 'TPAY-QA-004'
where not exists (select 1 from public.teacher_payments where receipt_no = 'TPAY-QA-004');
insert into public.teacher_payments (teacher_id, amount, paid_at, method, note, receipt_no)
select (select id from public.teachers where email = 'mamun@example.com'), 700, '2026-12-09', 'Nagad', 'ডামি বেতন — আংশিক', 'TPAY-QA-005'
where not exists (select 1 from public.teacher_payments where receipt_no = 'TPAY-QA-005');

-- ----------------------------------------------------------------------------
-- 7. ROUTINES (Sat-Thu, no teacher/room conflicts — check Routine page)
-- ----------------------------------------------------------------------------
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'Saturday', '09:00', '10:00', 'পদার্থবিজ্ঞান', (select id from public.teachers where email = 'rahim.uddin@example.com'), 'Room 101', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'SSC-26-B') and r.day_of_week = 'Saturday' and r.start_time = '09:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'Sunday', '09:00', '10:00', 'রসায়ন', (select id from public.teachers where email = 'sharmin.sultana@example.com'), 'Room 101', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'SSC-26-B') and r.day_of_week = 'Sunday' and r.start_time = '09:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'Tuesday', '10:00', '11:00', 'গণিত', (select id from public.teachers where email = 'kamrul.hasan@example.com'), 'Room 102', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'SSC-26-B') and r.day_of_week = 'Tuesday' and r.start_time = '10:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  'Thursday', '09:00', '10:00', 'জীববিজ্ঞান', (select id from public.teachers where email = 'fatema.begum@example.com'), 'Room 101', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'SSC-26-B') and r.day_of_week = 'Thursday' and r.start_time = '09:00');

insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'Saturday', '11:00', '12:00', 'গণিত', (select id from public.teachers where email = 'kamrul.hasan@example.com'), 'Room 102', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'HSC-26-B') and r.day_of_week = 'Saturday' and r.start_time = '11:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'Sunday', '11:00', '12:00', 'পদার্থবিজ্ঞান', (select id from public.teachers where email = 'rahim.uddin@example.com'), 'Room 101', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'HSC-26-B') and r.day_of_week = 'Sunday' and r.start_time = '11:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'Monday', '09:00', '10:00', 'রসায়ন', (select id from public.teachers where email = 'sharmin.sultana@example.com'), 'Room 102', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'HSC-26-B') and r.day_of_week = 'Monday' and r.start_time = '09:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  'Wednesday', '10:00', '11:00', 'ইংরেজি', (select id from public.teachers where email = 'mamun@example.com'), 'Room 101', 'offline', 'published', true
where not exists (select 1 from public.routines r where r.batch_id = (select id from public.batches where code = 'HSC-26-B') and r.day_of_week = 'Wednesday' and r.start_time = '10:00');

insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select b.id, (select id from public.courses where slug = 'medical-admission'),
  'Saturday', '14:00', '15:00', 'জীববিজ্ঞান', (select id from public.teachers where email = 'fatema.begum@example.com'), 'Room 103', 'offline', 'published', true
from (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) b
where not exists (select 1 from public.routines r where r.batch_id = b.id and r.day_of_week = 'Saturday' and r.start_time = '14:00');
insert into public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status, is_published)
select b.id, (select id from public.courses where slug = 'medical-admission'),
  'Monday', '14:00', '15:00', 'রসায়ন', (select id from public.teachers where email = 'sharmin.sultana@example.com'), 'Room 103', 'offline', 'published', true
from (select id from public.batches where course_id = (select id from public.courses where slug = 'medical-admission') order by created_at limit 1) b
where not exists (select 1 from public.routines r where r.batch_id = b.id and r.day_of_week = 'Monday' and r.start_time = '14:00');

-- ----------------------------------------------------------------------------
-- 8. ATTENDANCE (SSC-26-B, 2026-12-08..10, present/absent/late mix)
-- ----------------------------------------------------------------------------
insert into public.attendance (batch_id, student_id, att_date, status)
select (select id from public.batches where code = 'SSC-26-B'), s.id, d.dt::date, d.st
from public.students s
join (values
  ('REG-2026-101', '2026-12-08', 'present'), ('REG-2026-101', '2026-12-09', 'present'), ('REG-2026-101', '2026-12-10', 'late'),
  ('REG-2026-102', '2026-12-08', 'present'), ('REG-2026-102', '2026-12-09', 'absent'), ('REG-2026-102', '2026-12-10', 'present'),
  ('REG-2026-103', '2026-12-08', 'late'),    ('REG-2026-103', '2026-12-09', 'present'), ('REG-2026-103', '2026-12-10', 'present')
) as d(reg, dt, st) on d.reg = s.registration_no
on conflict (batch_id, student_id, att_date) do nothing;

-- ----------------------------------------------------------------------------
-- 9. EXAMS (offline, under courses) + EXAM RESULTS (GPA / merit test data)
-- ----------------------------------------------------------------------------
insert into public.exams (title, subject, batch_id, course_id, exam_date, total_marks, mode)
select 'সাপ্তাহিক পরীক্ষা — গণিত (ডামি)', 'গণিত',
  (select id from public.batches where code = 'SSC-26-B'), (select id from public.courses where slug = 'ssc-science'),
  '2026-12-07', 50, 'offline'
where not exists (select 1 from public.exams e where e.title = 'সাপ্তাহিক পরীক্ষা — গণিত (ডামি)' and e.batch_id = (select id from public.batches where code = 'SSC-26-B'));

insert into public.exams (title, subject, batch_id, course_id, exam_date, total_marks, mode)
select 'মাসিক পরীক্ষা — পদার্থবিজ্ঞান (ডামি)', 'পদার্থবিজ্ঞান',
  (select id from public.batches where code = 'HSC-26-B'), (select id from public.courses where slug = 'hsc-science'),
  '2026-12-06', 100, 'offline'
where not exists (select 1 from public.exams e where e.title = 'মাসিক পরীক্ষা — পদার্থবিজ্ঞান (ডামি)' and e.batch_id = (select id from public.batches where code = 'HSC-26-B'));

insert into public.exam_results (exam_id, student_id, marks)
select (select id from public.exams where title = 'সাপ্তাহিক পরীক্ষা — গণিত (ডামি)' limit 1), s.id, v.marks
from public.students s
join (values ('REG-2026-101', 44), ('REG-2026-102', 38), ('REG-2026-103', 47)) v(reg, marks) on v.reg = s.registration_no
on conflict (exam_id, student_id) do nothing;

insert into public.exam_results (exam_id, student_id, marks)
select (select id from public.exams where title = 'মাসিক পরীক্ষা — পদার্থবিজ্ঞান (ডামি)' limit 1), s.id, v.marks
from public.students s
join (values ('REG-2026-104', 82), ('REG-2026-105', 76), ('REG-2026-106', 91)) v(reg, marks) on v.reg = s.registration_no
on conflict (exam_id, student_id) do nothing;

-- ----------------------------------------------------------------------------
-- 10. FEE STRUCTURES (only মানবিক is missing one — 003 seeded the rest)
-- ----------------------------------------------------------------------------
insert into public.fee_structures (course_id, label, amount)
select c.id, 'ফুল কোর্স ফি', coalesce(c.discounted_fee, c.fee)
from public.courses c
where c.title_bn like 'মানবিক%'
  and not exists (select 1 from public.fee_structures f where f.course_id = c.id and f.label = 'ফুল কোর্স ফি');

-- ----------------------------------------------------------------------------
-- 11. PAYMENTS (paid / partial / unpaid mix; s101 uses a 2-part installment)
--     s101 full 6000 (3000+3000, txn QA-TRX-101) | s102 partial 3000/6000
--     s103 unpaid (no row) | s104 full 9000 | s105 partial 4500/9000
--     s107 full 7500 | s106, s108 unpaid (no rows)
-- ----------------------------------------------------------------------------
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 3000, 'bKash', 'RCP-QA-101', 'ডামি পেমেন্ট — ১ম কিস্তি', 'QA-TRX-101', 1, 2, 'paid', '2026-12-02'
from public.students s where s.registration_no = 'REG-2026-101'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-101');
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 3000, 'cash', 'RCP-QA-102', 'ডামি পেমেন্ট — ২য় কিস্তি', 'QA-TRX-101', 2, 2, 'paid', '2026-12-07'
from public.students s where s.registration_no = 'REG-2026-101'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-102');
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 3000, 'Nagad', 'RCP-QA-103', 'ডামি পেমেন্ট — ১ম কিস্তি', 'QA-TRX-102', 1, 2, 'partial', '2026-12-03'
from public.students s where s.registration_no = 'REG-2026-102'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-103');
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 9000, 'bank', 'RCP-QA-104', 'ডামি পেমেন্ট — সম্পূর্ণ', 'QA-TRX-104', 1, 1, 'paid', '2026-12-04'
from public.students s where s.registration_no = 'REG-2026-104'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-104');
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 4500, 'cash', 'RCP-QA-105', 'ডামি পেমেন্ট — ১ম কিস্তি', 'QA-TRX-105', 1, 2, 'partial', '2026-12-05'
from public.students s where s.registration_no = 'REG-2026-105'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-105');
insert into public.payments (student_id, amount, method, receipt_no, note, transaction_id, installment_no, total_installments, status, paid_at)
select s.id, 7500, 'bKash', 'RCP-QA-106', 'ডামি পেমেন্ট — সম্পূর্ণ', 'QA-TRX-107', 1, 1, 'paid', '2026-12-06'
from public.students s where s.registration_no = 'REG-2026-107'
  and not exists (select 1 from public.payments p where p.receipt_no = 'RCP-QA-106');

-- ----------------------------------------------------------------------------
-- 12. EXPENSES (2 dummy rows)
-- ----------------------------------------------------------------------------
insert into public.expenses (title, category, amount, expense_date, method, note)
select 'ডিসেম্বর রুম ভাড়া (ডামি)', 'rent', 15000, '2026-12-01', 'cash', 'ডামি খরচ — QA টেস্টের জন্য।'
where not exists (select 1 from public.expenses e where e.title = 'ডিসেম্বর রুম ভাড়া (ডামি)' and e.expense_date = '2026-12-01');
insert into public.expenses (title, category, amount, expense_date, method, note)
select 'লেকচার শীট প্রিন্টিং (ডামি)', 'printing', 3500, '2026-12-05', 'bKash', 'ডামি খরচ — QA টেস্টের জন্য।'
where not exists (select 1 from public.expenses e where e.title = 'লেকচার শীট প্রিন্টিং (ডামি)' and e.expense_date = '2026-12-05');

-- ----------------------------------------------------------------------------
-- 13. NOTICES (general + batch-scoped + one expired)
-- ----------------------------------------------------------------------------
insert into public.notices (title, body, scope, publish_date, expiry_date, is_published, pinned)
select 'শীতকালীন ছুটির নোটিশ (ডামি)', 'ডামি নোটিশ — QA টেস্টের জন্য। শীতকালীন ছুটির সময়সূচি পরে জানানো হবে।', 'general', '2026-12-09', null, true, true
where not exists (select 1 from public.notices n where n.title = 'শীতকালীন ছুটির নোটিশ (ডামি)');
insert into public.notices (title, body, scope, batch_id, publish_date, expiry_date, is_published, pinned)
select 'SSC-26-B মডেল টেস্টের সময়সূচি (ডামি)', 'ডামি নোটিশ — শুধু SSC-26-B ব্যাচের জন্য। মডেল টেস্ট শনিবার সকাল ১০টায়।', 'batch',
  (select id from public.batches where code = 'SSC-26-B'), '2026-12-09', null, true, false
where not exists (select 1 from public.notices n where n.title = 'SSC-26-B মডেল টেস্টের সময়সূচি (ডামি)');
insert into public.notices (title, body, scope, publish_date, expiry_date, is_published, pinned)
select 'নভেম্বর মাসের ফি জমার শেষ তারিখ (ডামি)', 'ডামি নোটিশ — এই নোটিশের মেয়াদ শেষ (৩০ নভেম্বর ২০২৬)। ছাত্রদের কাছে দেখানো উচিত নয়।', 'general', '2026-11-20', '2026-11-30', true, false
where not exists (select 1 from public.notices n where n.title = 'নভেম্বর মাসের ফি জমার শেষ তারিখ (ডামি)');

-- ----------------------------------------------------------------------------
-- 14. QUIZ 2 (next week: Saturday 2026-12-19, 10:00-11:00 +06) + 5 questions
-- ----------------------------------------------------------------------------
insert into public.quizzes (title, subject, description, category, quiz_date, time_limit_min, is_published, is_active, start_at, end_at, attempt_limit, negative_mark, pass_mark, batch_id)
select 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)', 'মডেল টেস্ট', 'সাপ্তাহিক কন্টেস্ট কুইজ (ডামি প্রশ্ন)।', 'weekly', '2026-12-19', 30, true, true, '2026-12-19 04:00:00+00', '2026-12-19 05:00:00+00', 1, 0, 3, null
where not exists (select 1 from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)');

insert into public.quiz_questions (quiz_id, question_text, options, correct_index, marks, order_no)
select q.id, 'বাংলাদেশের জাতীয় ফল কোনটি?', '["আম", "কাঁঠাল", "লিচু", "কলা"]'::jsonb, 1, 1, 1
from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)'
  and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = q.id and qq.order_no = 1);
insert into public.quiz_questions (quiz_id, question_text, options, correct_index, marks, order_no)
select q.id, 'Choose the correct sentence.', '["He go to school.", "He goes to school.", "He going to school.", "He gone to school."]'::jsonb, 1, 1, 2
from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)'
  and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = q.id and qq.order_no = 2);
insert into public.quiz_questions (quiz_id, question_text, options, correct_index, marks, order_no)
select q.id, '২৫ × ৪ = ?', '["৯০", "৯৫", "১০০", "১১০"]'::jsonb, 2, 1, 3
from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)'
  and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = q.id and qq.order_no = 3);
insert into public.quiz_questions (quiz_id, question_text, options, correct_index, marks, order_no)
select q.id, 'সূর্যের সবচেয়ে কাছের গ্রহ কোনটি?', '["শুক্র", "মঙ্গল", "বুধ", "বৃহস্পতি"]'::jsonb, 2, 1, 4
from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)'
  and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = q.id and qq.order_no = 4);
insert into public.quiz_questions (quiz_id, question_text, options, correct_index, marks, order_no)
select q.id, 'বাংলা নববর্ষ পালিত হয় কোন তারিখে?', '["১লা বৈশাখ", "১লা ফাল্গুন", "১লা আষাঢ়", "১লা মাঘ"]'::jsonb, 0, 1, 5
from public.quizzes q where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ২ (ডামি)'
  and not exists (select 1 from public.quiz_questions qq where qq.quiz_id = q.id and qq.order_no = 5);

-- ----------------------------------------------------------------------------
-- 15. QUIZ ATTEMPTS on the existing sample quiz (2026-12-12, window
--     10:00-11:00 +06) — dummy scores so Results + Leaderboard can be tested.
--     NOTE: submitted_at is set inside that quiz's scheduled window; the
--     quiz itself is in the future relative to the seed date (dummy data).
--     Correct answers of quiz 1: Q1=1, Q2=1, Q3=2, Q4=1, Q5=1.
-- ----------------------------------------------------------------------------
insert into public.quiz_attempts (quiz_id, student_id, user_id, score, total_marks, correct_count, total_questions, started_at, submitted_at)
select q.id, s.id, null, 4, 5, 4, 5, '2026-12-12 04:05:00+00', '2026-12-12 04:28:00+00'
from public.quizzes q, public.students s
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-101'
  and not exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = s.id);
insert into public.quiz_attempts (quiz_id, student_id, user_id, score, total_marks, correct_count, total_questions, started_at, submitted_at)
select q.id, s.id, null, 5, 5, 5, 5, '2026-12-12 04:02:00+00', '2026-12-12 04:20:00+00'
from public.quizzes q, public.students s
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-102'
  and not exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = s.id);
insert into public.quiz_attempts (quiz_id, student_id, user_id, score, total_marks, correct_count, total_questions, started_at, submitted_at)
select q.id, s.id, null, 3, 5, 3, 5, '2026-12-12 04:10:00+00', '2026-12-12 04:40:00+00'
from public.quizzes q, public.students s
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-104'
  and not exists (select 1 from public.quiz_attempts a where a.quiz_id = q.id and a.student_id = s.id);

-- Answers behind those attempts (selected indexes per question).
insert into public.quiz_answers (attempt_id, question_index, selected_index)
select a.id, v.qi, v.sel
from public.quiz_attempts a
join public.quizzes q on q.id = a.quiz_id
join public.students s on s.id = a.student_id
join (values (0, 1), (1, 1), (2, 2), (3, 0), (4, 1)) v(qi, sel) on true
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-101'
on conflict (attempt_id, question_index) do nothing;
insert into public.quiz_answers (attempt_id, question_index, selected_index)
select a.id, v.qi, v.sel
from public.quiz_attempts a
join public.quizzes q on q.id = a.quiz_id
join public.students s on s.id = a.student_id
join (values (0, 1), (1, 1), (2, 2), (3, 1), (4, 1)) v(qi, sel) on true
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-102'
on conflict (attempt_id, question_index) do nothing;
insert into public.quiz_answers (attempt_id, question_index, selected_index)
select a.id, v.qi, v.sel
from public.quiz_attempts a
join public.quizzes q on q.id = a.quiz_id
join public.students s on s.id = a.student_id
join (values (0, 1), (1, 0), (2, 2), (3, 1), (4, 0)) v(qi, sel) on true
where q.title = 'কন্টেস্ট কুইজ — সাপ্তাহিক মডেল টেস্ট ১' and s.registration_no = 'REG-2026-104'
on conflict (attempt_id, question_index) do nothing;

-- ----------------------------------------------------------------------------
-- VERIFICATION (run after the seed; each count is the dummy rows added)
-- ----------------------------------------------------------------------------
select 'students' as tbl, count(*) from public.students where registration_no like 'REG-2026-1%';
select 'teachers' as tbl, count(*) from public.teachers where email like '%@example.com';
select 'batches' as tbl, count(*) from public.batches where code in ('SSC-26-B','HSC-26-B');
select 'enrollments' as tbl, count(*) from public.student_enrollments where student_id in (select id from public.students where registration_no like 'REG-2026-1%');
select 'batch_students' as tbl, count(*) from public.batch_students where student_id in (select id from public.students where registration_no like 'REG-2026-1%');
select 'teacher_class_records' as tbl, count(*) from public.teacher_class_records where teacher_id in (select id from public.teachers where email like '%@example.com');
select 'teacher_payments' as tbl, count(*) from public.teacher_payments where receipt_no like 'TPAY-QA-%';
select 'routines' as tbl, count(*) from public.routines where batch_id in (select id from public.batches where code in ('SSC-26-B','HSC-26-B'));
select 'attendance' as tbl, count(*) from public.attendance where batch_id in (select id from public.batches where code = 'SSC-26-B');
select 'exams' as tbl, count(*) from public.exams where title like '%(ডামি)%';
select 'exam_results' as tbl, count(*) from public.exam_results where exam_id in (select id from public.exams where title like '%(ডামি)%');
select 'fee_structures_manobik' as tbl, count(*) from public.fee_structures where course_id in (select id from public.courses where title_bn like 'মানবিক%');
select 'payments' as tbl, count(*) from public.payments where receipt_no like 'RCP-QA-%';
select 'expenses' as tbl, count(*) from public.expenses where title like '%(ডামি)%';
select 'notices' as tbl, count(*) from public.notices where title like '%(ডামি)%';
select 'quizzes' as tbl, count(*) from public.quizzes where title like '%(ডামি)%';
select 'quiz_questions' as tbl, count(*) from public.quiz_questions where quiz_id in (select id from public.quizzes where title like '%(ডামি)%');
select 'quiz_attempts' as tbl, count(*) from public.quiz_attempts where student_id in (select id from public.students where registration_no like 'REG-2026-1%');
select 'quiz_answers' as tbl, count(*) from public.quiz_answers where attempt_id in (select id from public.quiz_attempts where student_id in (select id from public.students where registration_no like 'REG-2026-1%'));
