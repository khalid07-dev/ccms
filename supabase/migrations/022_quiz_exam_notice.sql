-- 022_quiz_exam_notice.sql — Contest Quiz scheduling, exams under courses,
-- offline exam mode, and result-sheet PDF attachments on notices.
-- Run AFTER 001-021 in Supabase SQL Editor.
-- Idempotent-safe: DO blocks with IF NOT EXISTS checks, so re-running is harmless.
-- No service_role key is used anywhere. No column is dropped.
--
-- What this adds:
--   * notices.attachment_url + notices.attachment_name — a result-sheet PDF
--     uploaded from the device into the public 'course-materials' bucket
--     under result-sheets/ (storage policies from 019 already allow staff
--     upload + public read; no new bucket).
--   * exams.course_id (uuid, references courses) — exams live under a course;
--     backfilled from the exam's batch course where possible.
--   * exams.mode text default 'offline' (offline/online) — regular exams
--     happen offline; the admin/teacher enters the marks.
--   * index on exams(course_id) for exams-by-course lists.
-- Quiz scheduling needs no new columns: quizzes.start_at / end_at (010)
-- already define the window; the app now treats quizzes as weekly
-- (1-2 per week, specific dates) instead of daily.

-- ---- Notices: result-sheet PDF attachment ---------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'attachment_url') then
    alter table public.notices add column attachment_url text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'attachment_name') then
    alter table public.notices add column attachment_name text;
  end if;
end $$;

-- ---- Exams: course link + offline/online mode ------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'course_id') then
    alter table public.exams add column course_id uuid references public.courses(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'mode') then
    alter table public.exams add column mode text not null default 'offline'
      check (mode in ('offline', 'online'));
  end if;
end $$;

-- Backfill course_id from the exam's batch (batches belong to a course).
update public.exams e
set course_id = b.course_id
from public.batches b
where e.course_id is null
  and e.batch_id is not null
  and b.id = e.batch_id
  and b.course_id is not null;

create index if not exists exams_course_idx on public.exams (course_id);
create index if not exists exams_course_date_idx on public.exams (course_id, exam_date desc);
