-- ============================================================================
-- seed_realistic_2026.sql — Realistic Contest Coaching data (Dec 2026)
-- ----------------------------------------------------------------------------
-- User request 2026-12-12: remove the 3 sample courses (SSC Science,
-- HSC Science, Medical Admission); add Science division (বিজ্ঞান বিভাগ)
-- plus Business division and HSC preparation, matching the real DU/RU
-- admission units (DU 2026-27: Science, Arts/Law/Social Sciences, Business
-- Studies, Fine Arts, IBA; RU 2026-27: A Humanities, B Business Studies,
-- C Science). 5-6 batches (incl. "HSC preparation" and "exam batch"),
-- teachers, students to reach 10-12 total, 3 classes/week per batch,
-- some attendance, and clean, consistent payment accounts.
--
-- Existing live data kept: মানবিক বিভাগ II ২০২৬ course, batch 1_lab/BB01,
-- teacher abdullah, students Khalid + নাঈম/ফারহানা/সজীব, payments
-- RCP-0007/0008, exam eng-1, quiz Test 1, Sabbir's attempt.
-- New data uses approximate (user-approved) fees and sample people.
-- All inserts are guarded (WHERE NOT EXISTS / ON CONFLICT), so re-running
-- this file is safe and creates no duplicates.
-- ============================================================================

-- 1. Remove the 3 sample courses --------------------------------------------
DELETE FROM public.course_custom_fields WHERE course_id IN
  (SELECT id FROM public.courses WHERE slug IN ('ssc-science','hsc-science','medical-admission'));
DELETE FROM public.fee_structures WHERE course_id IN
  (SELECT id FROM public.courses WHERE slug IN ('ssc-science','hsc-science','medical-admission'));
DELETE FROM public.courses WHERE slug IN ('ssc-science','hsc-science','medical-admission');

-- 2. New courses -------------------------------------------------------------
-- বিজ্ঞান বিভাগ: DU Science Unit + RU C Unit. Fee 10000 + admission 2000 = 12000.
INSERT INTO public.courses (slug, title_bn, title_en, category, description, fee, admission_fee, duration, total_classes, total_exams, mode, is_published)
VALUES ('biggan-bibhag', 'বিজ্ঞান বিভাগ', 'Science Division', 'Admission',
  'ঢাকা বিশ্ববিদ্যালয় Science Unit ও রাজশাহী বিশ্ববিদ্যালয় C Unit (বিজ্ঞান)-এর ভর্তি পরীক্ষার পূর্ণাঙ্গ প্রস্তুতি — পদার্থবিজ্ঞান, রসায়ন, গণিত/জীববিজ্ঞান, ইংরেজি ও আইসিটি। নিয়মিত ক্লাস, মডেল টেস্ট ও লেকচার শীট।',
  10000, 2000, '৬ মাস', 120, 40, 'offline', true)
ON CONFLICT (slug) DO NOTHING;
-- বাণিজ্য বিভাগ: DU Business Studies Unit + RU B Unit. Fee 8000 + admission 2000 = 10000.
INSERT INTO public.courses (slug, title_bn, title_en, category, description, fee, admission_fee, duration, total_classes, total_exams, mode, is_published)
VALUES ('banijjo-bibhag', 'বাণিজ্য বিভাগ', 'Business Studies Division', 'Admission',
  'ঢাকা বিশ্ববিদ্যালয় Business Studies Unit ও রাজশাহী বিশ্ববিদ্যালয় B Unit (বাণিজ্য)-এর ভর্তি পরীক্ষার প্রস্তুতি — হিসাববিজ্ঞান, ব্যবসায় সংগঠন ও ব্যবস্থাপনা, ফিন্যান্স, ইংরেজি ও বাংলা। নিয়মিত ক্লাস, মডেল টেস্ট ও লেকচার শীট।',
  8000, 2000, '৬ মাস', 100, 35, 'offline', true)
ON CONFLICT (slug) DO NOTHING;
-- HSC প্রস্তুতি: HSC exam preparation. Fee 6000 + admission 2000 = 8000.
INSERT INTO public.courses (slug, title_bn, title_en, category, description, fee, admission_fee, duration, total_classes, total_exams, mode, is_published)
VALUES ('hsc-prostuti', 'HSC প্রস্তুতি', 'HSC Preparation', 'HSC',
  'এইচএসসি পরীক্ষার পূর্ণাঙ্গ প্রস্তুতি — বাংলা, ইংরেজি, আইসিটি ও বিভাগভিত্তিক বিষয়। নিয়মিত ক্লাস, অধ্যায়ভিত্তিক পরীক্ষা ও ব্যক্তিগত গাইডলাইন।',
  6000, 2000, '৬ মাস', 90, 30, 'offline', true)
ON CONFLICT (slug) DO NOTHING;

-- 3. New teachers (5; abdullah already exists) -------------------------------
INSERT INTO public.teachers (full_name, subject, phone, qualification, joining_date, bio)
SELECT 'মোঃ রফিকুল ইসলাম', 'বাংলা', '01711223344', 'এমএ (বাংলা), রাজশাহী বিশ্ববিদ্যালয়', '2026-12-01', 'বাংলা ও সাধারণ জ্ঞান পড়ান।'
WHERE NOT EXISTS (SELECT 1 FROM public.teachers WHERE full_name='মোঃ রফিকুল ইসলাম' AND phone='01711223344');
INSERT INTO public.teachers (full_name, subject, phone, qualification, joining_date, bio)
SELECT 'সাবরিনা আক্তার', 'পদার্থবিজ্ঞান', '01822334455', 'এমএসসি (পদার্থবিজ্ঞান), ঢাকা বিশ্ববিদ্যালয়', '2026-12-01', 'পদার্থবিজ্ঞান ও জীববিজ্ঞান পড়ান।'
WHERE NOT EXISTS (SELECT 1 FROM public.teachers WHERE full_name='সাবরিনা আক্তার' AND phone='01822334455');
INSERT INTO public.teachers (full_name, subject, phone, qualification, joining_date, bio)
SELECT 'মোঃ তানভীর হাসান', 'রসায়ন', '01933445566', 'এমএসসি (রসায়ন), রাজশাহী বিশ্ববিদ্যালয়', '2026-12-01', 'রসায়ন পড়ান।'
WHERE NOT EXISTS (SELECT 1 FROM public.teachers WHERE full_name='মোঃ তানভীর হাসান' AND phone='01933445566');
INSERT INTO public.teachers (full_name, subject, phone, qualification, joining_date, bio)
SELECT 'নুসরাত জাহান', 'গণিত', '01744556677', 'এমএসসি (গণিত), জাহাঙ্গীরনগর বিশ্ববিদ্যালয়', '2026-12-01', 'গণিত ও আইসিটি পড়ান।'
WHERE NOT EXISTS (SELECT 1 FROM public.teachers WHERE full_name='নুসরাত জাহান' AND phone='01744556677');
INSERT INTO public.teachers (full_name, subject, phone, qualification, joining_date, bio)
SELECT 'মোঃ আরিফুল ইসলাম', 'হিসাববিজ্ঞান', '01855667788', 'বিবিএ, এমবিএ (হিসাববিজ্ঞান), রাজশাহী বিশ্ববিদ্যালয়', '2026-12-01', 'হিসাববিজ্ঞান ও ফিন্যান্স পড়ান।'
WHERE NOT EXISTS (SELECT 1 FROM public.teachers WHERE full_name='মোঃ আরিফুল ইসলাম' AND phone='01855667788');

-- 4. New batches (5; 1_lab already exists — total 6) -------------------------
INSERT INTO public.batches (course_id, code, name, teacher_id, start_date, end_date, status, capacity)
SELECT (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'SCI-26-A', 'বিজ্ঞান ব্যাচ A',
  (SELECT id FROM public.teachers WHERE full_name='সাবরিনা আক্তার'), '2026-12-07', '2027-03-31', 'running', 40
WHERE NOT EXISTS (SELECT 1 FROM public.batches WHERE code='SCI-26-A');
INSERT INTO public.batches (course_id, code, name, teacher_id, start_date, end_date, status, capacity)
SELECT (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'SCI-26-B', 'বিজ্ঞান ব্যাচ B',
  (SELECT id FROM public.teachers WHERE full_name='সাবরিনা আক্তার'), '2026-12-07', '2027-03-31', 'running', 40
WHERE NOT EXISTS (SELECT 1 FROM public.batches WHERE code='SCI-26-B');
INSERT INTO public.batches (course_id, code, name, teacher_id, start_date, end_date, status, capacity)
SELECT (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'COM-26-A', 'বাণিজ্য ব্যাচ A',
  (SELECT id FROM public.teachers WHERE full_name='মোঃ আরিফুল ইসলাম'), '2026-12-07', '2027-03-31', 'running', 40
WHERE NOT EXISTS (SELECT 1 FROM public.batches WHERE code='COM-26-A');
INSERT INTO public.batches (course_id, code, name, teacher_id, start_date, end_date, status, capacity)
SELECT (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'HSC-26-A', 'HSC preparation',
  (SELECT id FROM public.teachers WHERE full_name='মোঃ রফিকুল ইসলাম'), '2026-12-07', '2027-03-31', 'running', 40
WHERE NOT EXISTS (SELECT 1 FROM public.batches WHERE code='HSC-26-A');
INSERT INTO public.batches (course_id, code, name, teacher_id, start_date, end_date, status, capacity)
SELECT (SELECT course_id FROM public.batches WHERE code='BB01'), 'EXAM-26-A', 'exam batch',
  (SELECT id FROM public.teachers WHERE full_name='abdullah'), '2026-12-07', '2027-03-31', 'running', 40
WHERE NOT EXISTS (SELECT 1 FROM public.batches WHERE code='EXAM-26-A');

-- 5. Fee structures for the new courses --------------------------------------
INSERT INTO public.fee_structures (course_id, label, amount)
SELECT (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'ফুল কোর্স ফি', 10000
WHERE NOT EXISTS (SELECT 1 FROM public.fee_structures WHERE course_id=(SELECT id FROM public.courses WHERE slug='biggan-bibhag') AND label='ফুল কোর্স ফি');
INSERT INTO public.fee_structures (course_id, label, amount)
SELECT (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'ফুল কোর্স ফি', 8000
WHERE NOT EXISTS (SELECT 1 FROM public.fee_structures WHERE course_id=(SELECT id FROM public.courses WHERE slug='banijjo-bibhag') AND label='ফুল কোর্স ফি');
INSERT INTO public.fee_structures (course_id, label, amount)
SELECT (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'ফুল কোর্স ফি', 6000
WHERE NOT EXISTS (SELECT 1 FROM public.fee_structures WHERE course_id=(SELECT id FROM public.courses WHERE slug='hsc-prostuti') AND label='ফুল কোর্স ফি');

-- 6. Admissions (7, approved, dated 2026-12-08) ------------------------------
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'তামিম ইকবাল', 'মোঃ জাহাঙ্গীর আলম', '01712340001', 'রাজশাহী কলেজ', 'Admission', 'Science', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'offline', 'approved',
  'মোঃ জাহাঙ্গীর আলম', '01719870001', 'বাবা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01712340001');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'মেহজাবিন আক্তার', 'মোঃ আব্দুল মান্নান', '01823450002', 'রাজশাহী সরকারি মহিলা কলেজ', 'Admission', 'Science', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'offline', 'approved',
  'মোছাঃ শাহনাজ বেগম', '01828760002', 'মা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01823450002');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'সাকিব হাসান', 'মোঃ রেজাউল করিম', '01934560003', 'নিউ গভঃ ডিগ্রী কলেজ, রাজশাহী', 'Admission', 'Science', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'offline', 'approved',
  'মোঃ রেজাউল করিম', '01937650003', 'বাবা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01934560003');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'তানিয়া সুলতানা', 'মোঃ তোফাজ্জল হোসেন', '01712340004', 'রাজশাহী কলেজ', 'Admission', 'Commerce', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'offline', 'approved',
  'মোঃ তোফাজ্জল হোসেন', '01719870004', 'বাবা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01712340004');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'রাকিবুল ইসলাম', 'মোঃ শফিকুল ইসলাম', '01823450005', 'শহীদ এ.এইচ.এম কামারুজ্জামান ডিগ্রি কলেজ', 'Admission', 'Commerce', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'offline', 'approved',
  'মোছাঃ নাজমা খাতুন', '01828760005', 'মা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01823450005');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'আফরিন জাহান', 'মোঃ আমিনুল ইসলাম', '01934560006', 'রাজশাহী সরকারি মহিলা কলেজ', 'HSC', 'Science', 'রাজশাহী',
  (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'offline', 'approved',
  'মোঃ আমিনুল ইসলাম', '01937650006', 'বাবা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01934560006');
INSERT INTO public.admissions (student_name, father_name, mobile, institution, class_level, group_name, address, course_id, course_mode, status, guardian_name, guardian_mobile, guardian_relation, created_at, reviewed_at)
SELECT 'হাসান আলী', 'মোঃ কামাল উদ্দিন', '01712340007', 'রাজশাহী কলেজ', 'Admission', 'Arts', 'রাজশাহী',
  (SELECT course_id FROM public.batches WHERE code='BB01'), 'offline', 'approved',
  'মোঃ কামাল উদ্দিন', '01719870007', 'বাবা', '2026-12-08 10:00:00+06', now()
WHERE NOT EXISTS (SELECT 1 FROM public.admissions WHERE mobile='01712340007');

-- 7. Students (7; student_id auto-generated STU-2026-00006..) -----------------
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01712340001'), 'তামিম ইকবাল', 'মোঃ জাহাঙ্গীর আলম', '01712340001', 'রাজশাহী কলেজ', 'Admission', 'Science', 'রাজশাহী', 'active', 2026, 'মোঃ জাহাঙ্গীর আলম', '01719870001', 'বাবা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01712340001');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01823450002'), 'মেহজাবিন আক্তার', 'মোঃ আব্দুল মান্নান', '01823450002', 'রাজশাহী সরকারি মহিলা কলেজ', 'Admission', 'Science', 'রাজশাহী', 'active', 2026, 'মোছাঃ শাহনাজ বেগম', '01828760002', 'মা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01823450002');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01934560003'), 'সাকিব হাসান', 'মোঃ রেজাউল করিম', '01934560003', 'নিউ গভঃ ডিগ্রী কলেজ, রাজশাহী', 'Admission', 'Science', 'রাজশাহী', 'active', 2026, 'মোঃ রেজাউল করিম', '01937650003', 'বাবা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01934560003');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01712340004'), 'তানিয়া সুলতানা', 'মোঃ তোফাজ্জল হোসেন', '01712340004', 'রাজশাহী কলেজ', 'Admission', 'Commerce', 'রাজশাহী', 'active', 2026, 'মোঃ তোফাজ্জল হোসেন', '01719870004', 'বাবা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01712340004');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01823450005'), 'রাকিবুল ইসলাম', 'মোঃ শফিকুল ইসলাম', '01823450005', 'শহীদ এ.এইচ.এম কামারুজ্জামান ডিগ্রি কলেজ', 'Admission', 'Commerce', 'রাজশাহী', 'active', 2026, 'মোছাঃ নাজমা খাতুন', '01828760005', 'মা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01823450005');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01934560006'), 'আফরিন জাহান', 'মোঃ আমিনুল ইসলাম', '01934560006', 'রাজশাহী সরকারি মহিলা কলেজ', 'HSC', 'Science', 'রাজশাহী', 'active', 2026, 'মোঃ আমিনুল ইসলাম', '01937650006', 'বাবা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01934560006');
INSERT INTO public.students (admission_id, full_name, father_name, mobile, institution, class_level, group_name, address, status, admission_year, guardian_name, guardian_mobile, guardian_relation, created_at)
SELECT (SELECT id FROM public.admissions WHERE mobile='01712340007'), 'হাসান আলী', 'মোঃ কামাল উদ্দিন', '01712340007', 'রাজশাহী কলেজ', 'Admission', 'Arts', 'রাজশাহী', 'active', 2026, 'মোঃ কামাল উদ্দিন', '01719870007', 'বাবা', '2026-12-08 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE mobile='01712340007');

-- 8. Enrollments (7) ----------------------------------------------------------
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01712340001'), (SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01712340001' AND se.batch_id=(SELECT id FROM public.batches WHERE code='SCI-26-A'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01823450002'), (SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01823450002' AND se.batch_id=(SELECT id FROM public.batches WHERE code='SCI-26-A'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01934560003'), (SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01934560003' AND se.batch_id=(SELECT id FROM public.batches WHERE code='SCI-26-B'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01712340004'), (SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01712340004' AND se.batch_id=(SELECT id FROM public.batches WHERE code='COM-26-A'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01823450005'), (SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01823450005' AND se.batch_id=(SELECT id FROM public.batches WHERE code='COM-26-A'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01934560006'), (SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01934560006' AND se.batch_id=(SELECT id FROM public.batches WHERE code='HSC-26-A'));
INSERT INTO public.student_enrollments (student_id, batch_id, course_id, academic_year_id, enrolled_at, status)
SELECT (SELECT id FROM public.students WHERE mobile='01712340007'), (SELECT id FROM public.batches WHERE code='EXAM-26-A'), (SELECT course_id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.academic_years WHERE name='2026'), '2026-12-08 10:00:00+06', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.student_enrollments se JOIN public.students s ON s.id=se.student_id WHERE s.mobile='01712340007' AND se.batch_id=(SELECT id FROM public.batches WHERE code='EXAM-26-A'));

-- 9. Payments (5; C and G pay nothing) — dated 2026-12-12 --------------------
-- তামিম 12000 full (বিজ্ঞান 12000), মেহজাবিন 6000 partial (due 6000),
-- তানিয়া 10000 full (বাণিজ্য 10000), রাকিবুল 4000 partial (due 6000),
-- আফরিন 8000 full (HSC 8000).
INSERT INTO public.payments (student_id, amount, method, receipt_no, note, paid_at)
SELECT (SELECT id FROM public.students WHERE mobile='01712340001'), 12000, 'cash', 'RCP-0009', 'সম্পূর্ণ কোর্স ফি', '2026-12-12 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.payments WHERE receipt_no='RCP-0009');
INSERT INTO public.payments (student_id, amount, method, receipt_no, note, paid_at)
SELECT (SELECT id FROM public.students WHERE mobile='01823450002'), 6000, 'cash', 'RCP-0010', 'প্রথম কিস্তি', '2026-12-12 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.payments WHERE receipt_no='RCP-0010');
INSERT INTO public.payments (student_id, amount, method, receipt_no, note, paid_at)
SELECT (SELECT id FROM public.students WHERE mobile='01712340004'), 10000, 'cash', 'RCP-0011', 'সম্পূর্ণ কোর্স ফি', '2026-12-12 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.payments WHERE receipt_no='RCP-0011');
INSERT INTO public.payments (student_id, amount, method, receipt_no, note, paid_at)
SELECT (SELECT id FROM public.students WHERE mobile='01823450005'), 4000, 'cash', 'RCP-0012', 'প্রথম কিস্তি', '2026-12-12 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.payments WHERE receipt_no='RCP-0012');
INSERT INTO public.payments (student_id, amount, method, receipt_no, note, paid_at)
SELECT (SELECT id FROM public.students WHERE mobile='01934560006'), 8000, 'cash', 'RCP-0013', 'সম্পূর্ণ কোর্স ফি', '2026-12-12 10:00:00+06'
WHERE NOT EXISTS (SELECT 1 FROM public.payments WHERE receipt_no='RCP-0013');

-- 10. Routines — 3 classes/week for each of the 6 batches --------------------
INSERT INTO public.routines (batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status)
SELECT * FROM (VALUES
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Saturday', '10:00'::time, '11:30'::time, 'বাংলা', (SELECT id FROM public.teachers WHERE full_name='মোঃ রফিকুল ইসলাম'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Monday', '10:00'::time, '11:30'::time, 'English', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Wednesday', '10:00'::time, '11:30'::time, 'সাধারণ জ্ঞান', (SELECT id FROM public.teachers WHERE full_name='মোঃ রফিকুল ইসলাম'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Sunday', '09:00'::time, '10:30'::time, 'পদার্থবিজ্ঞান', (SELECT id FROM public.teachers WHERE full_name='সাবরিনা আক্তার'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Tuesday', '09:00'::time, '10:30'::time, 'রসায়ন', (SELECT id FROM public.teachers WHERE full_name='মোঃ তানভীর হাসান'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Thursday', '09:00'::time, '10:30'::time, 'গণিত', (SELECT id FROM public.teachers WHERE full_name='নুসরাত জাহান'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Sunday', '11:00'::time, '12:30'::time, 'জীববিজ্ঞান', (SELECT id FROM public.teachers WHERE full_name='সাবরিনা আক্তার'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Tuesday', '11:00'::time, '12:30'::time, 'পদার্থবিজ্ঞান', (SELECT id FROM public.teachers WHERE full_name='সাবরিনা আক্তার'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.courses WHERE slug='biggan-bibhag'), 'Thursday', '11:00'::time, '12:30'::time, 'English', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ২', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'Saturday', '09:00'::time, '10:30'::time, 'হিসাববিজ্ঞান', (SELECT id FROM public.teachers WHERE full_name='মোঃ আরিফুল ইসলাম'), 'রুম ৩', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'Monday', '09:00'::time, '10:30'::time, 'ফিন্যান্স ও ব্যাংকিং', (SELECT id FROM public.teachers WHERE full_name='মোঃ আরিফুল ইসলাম'), 'রুম ৩', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.courses WHERE slug='banijjo-bibhag'), 'Wednesday', '09:00'::time, '10:30'::time, 'English', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ৩', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'Sunday', '10:00'::time, '11:30'::time, 'বাংলা', (SELECT id FROM public.teachers WHERE full_name='মোঃ রফিকুল ইসলাম'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'Tuesday', '10:00'::time, '11:30'::time, 'আইসিটি', (SELECT id FROM public.teachers WHERE full_name='নুসরাত জাহান'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.courses WHERE slug='hsc-prostuti'), 'Thursday', '10:00'::time, '11:30'::time, 'English', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ১', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='EXAM-26-A'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Saturday', '10:00'::time, '12:00'::time, 'মডেল টেস্ট', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ৩', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='EXAM-26-A'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Monday', '10:00'::time, '11:30'::time, 'English', (SELECT id FROM public.teachers WHERE full_name='abdullah'), 'রুম ৩', 'offline', 'published'),
  ((SELECT id FROM public.batches WHERE code='EXAM-26-A'), (SELECT course_id FROM public.batches WHERE code='BB01'), 'Wednesday', '10:00'::time, '11:30'::time, 'গণিত', (SELECT id FROM public.teachers WHERE full_name='নুসরাত জাহান'), 'রুম ৩', 'offline', 'published')
) AS v(batch_id, course_id, day_of_week, start_time, end_time, subject, teacher_id, room, class_type, status)
WHERE NOT EXISTS (SELECT 1 FROM public.routines r WHERE r.batch_id=v.batch_id AND r.day_of_week=v.day_of_week AND r.start_time=v.start_time AND r.subject=v.subject);

-- 11. Attendance — 2026-12-10 and 2026-12-11 for all 11 students --------------
-- Absent: 12-10 ফারহানা + সাকিব; 12-11 তামিম. Everyone else present.
INSERT INTO public.attendance (batch_id, student_id, att_date, status)
SELECT * FROM (VALUES
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01791694478'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01712345678'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01823456789'), '2026-12-10'::date, 'absent'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01934567890'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01712340007'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.students WHERE mobile='01712340001'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.students WHERE mobile='01823450002'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.students WHERE mobile='01934560003'), '2026-12-10'::date, 'absent'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.students WHERE mobile='01712340004'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.students WHERE mobile='01823450005'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.students WHERE mobile='01934560006'), '2026-12-10'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01791694478'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01712345678'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01823456789'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01934567890'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='BB01'), (SELECT id FROM public.students WHERE mobile='01712340007'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.students WHERE mobile='01712340001'), '2026-12-11'::date, 'absent'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-A'), (SELECT id FROM public.students WHERE mobile='01823450002'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='SCI-26-B'), (SELECT id FROM public.students WHERE mobile='01934560003'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.students WHERE mobile='01712340004'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='COM-26-A'), (SELECT id FROM public.students WHERE mobile='01823450005'), '2026-12-11'::date, 'present'),
  ((SELECT id FROM public.batches WHERE code='HSC-26-A'), (SELECT id FROM public.students WHERE mobile='01934560006'), '2026-12-11'::date, 'present')
) AS v(batch_id, student_id, att_date, status)
ON CONFLICT (batch_id, student_id, att_date) DO NOTHING;

-- 12. Verification ------------------------------------------------------------
SELECT 'courses' AS tbl, count(*) AS n FROM public.courses
UNION ALL SELECT 'batches', count(*) FROM public.batches
UNION ALL SELECT 'teachers', count(*) FROM public.teachers
UNION ALL SELECT 'students', count(*) FROM public.students
UNION ALL SELECT 'admissions', count(*) FROM public.admissions
UNION ALL SELECT 'enrollments', count(*) FROM public.student_enrollments
UNION ALL SELECT 'payments', count(*) FROM public.payments
UNION ALL SELECT 'routines', count(*) FROM public.routines
UNION ALL SELECT 'attendance', count(*) FROM public.attendance
UNION ALL SELECT 'fee_structures', count(*) FROM public.fee_structures;
SELECT s.student_id, s.full_name, coalesce(sum(p.amount),0) AS paid
FROM public.students s LEFT JOIN public.payments p ON p.student_id=s.id
GROUP BY s.student_id, s.full_name ORDER BY s.student_id;
SELECT count(*) AS students, (SELECT count(*) FROM public.payments) AS payments,
  (SELECT coalesce(sum(amount),0) FROM public.payments) AS collected FROM public.students;
