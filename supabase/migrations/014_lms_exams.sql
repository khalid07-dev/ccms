-- 014: Phase D part B — LMS (course materials, assignments) + exam schedule columns.
-- Run AFTER 001-013 in Supabase SQL Editor.
-- Idempotent-safe: IF NOT EXISTS / DO blocks for tables, columns and indexes,
-- DROP POLICY IF EXISTS + CREATE POLICY, so re-running is harmless.
-- No service_role key is used anywhere. Staff here means super_admin / admin
-- (public.is_staff()) OR teacher (public.has_role(auth.uid(), 'teacher')),
-- matching the app's staff gating (super_admin | admin | teacher).
--
-- STORAGE BUCKET NOTE (do not create a bucket in plain SQL here):
-- Create a Supabase Storage bucket named 'course-materials' in the Supabase
-- dashboard (Storage -> New bucket, public read) and add a storage policy
-- allowing authenticated staff uploads and public/authenticated reads.
-- Until that bucket exists, the app only stores file_url links pasted by
-- staff / students; the upload input falls back to asking for a URL and
-- never crashes. The `file_url` / `storage_path` columns below hold the
-- public URL and the bucket path respectively once uploads are enabled.

-- Exams: exam_date already exists in 003. Add schedule columns only if missing.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'exam_date') then
    alter table public.exams add column exam_date date not null default current_date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'start_time') then
    alter table public.exams add column start_time time;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'end_time') then
    alter table public.exams add column end_time time;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'exams' and column_name = 'room') then
    alter table public.exams add column room text;
  end if;
end $$;

-- Course materials (enrolled-course LMS). Separate from the legacy 003
-- `materials` table (title/subject/type/file_url, no course link), which is
-- kept as-is for backward compatibility.
create table if not exists public.course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete cascade,
  title text not null,
  subject text not null default '',
  type text not null default 'pdf'
    check (type in ('pdf', 'video', 'note', 'link', 'other')),
  file_url text,
  storage_path text,
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_date date,
  total_marks int not null default 100 check (total_marks > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  user_id uuid references auth.users(id),
  file_url text,
  text_answer text,
  submitted_at timestamptz not null default now(),
  marks numeric(10,2),
  feedback text,
  created_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create index if not exists course_materials_course_idx on public.course_materials (course_id);
create index if not exists assignments_batch_course_idx on public.assignments (batch_id, course_id);
create index if not exists assignment_submissions_assignment_student_idx on public.assignment_submissions (assignment_id, student_id);

alter table public.course_materials enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;

-- Staff manage all three tables ----------------------------------------------
drop policy if exists "staff manage" on public.course_materials;
create policy "staff manage" on public.course_materials for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'teacher'));

drop policy if exists "staff manage" on public.assignments;
create policy "staff manage" on public.assignments for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'teacher'));

drop policy if exists "staff manage" on public.assignment_submissions;
create policy "staff manage" on public.assignment_submissions for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'teacher'));

-- Students: read only materials / assignments for courses they are enrolled
-- in (via student_enrollments, or via batch_students -> batches.course_id
-- for rows enrolled through a batch). Legacy materials (003) have no course
-- link, so they stay staff-visible only through the app, not via this table.
drop policy if exists "enrolled read" on public.course_materials;
create policy "enrolled read" on public.course_materials for select to authenticated
  using (
    public.is_staff() or public.has_role(auth.uid(), 'teacher')
    or course_id is null
    or exists (
      select 1 from public.student_enrollments e
      where e.course_id = course_materials.course_id
        and e.status = 'active'
        and e.student_id in (select id from public.students where profile_id = auth.uid())
    )
    or exists (
      select 1 from public.students s
      join public.batch_students bs on bs.student_id = s.id
      join public.batches b on b.id = bs.batch_id
      where s.profile_id = auth.uid() and b.course_id = course_materials.course_id
    )
  );

drop policy if exists "enrolled read" on public.assignments;
create policy "enrolled read" on public.assignments for select to authenticated
  using (
    public.is_staff() or public.has_role(auth.uid(), 'teacher')
    or exists (
      select 1 from public.student_enrollments e
      where (assignments.course_id is null or e.course_id = assignments.course_id)
        and (assignments.batch_id is null or e.batch_id = assignments.batch_id)
        and e.status = 'active'
        and e.student_id in (select id from public.students where profile_id = auth.uid())
    )
    or exists (
      select 1 from public.students s
      join public.batch_students bs on bs.student_id = s.id
      where s.profile_id = auth.uid()
        and (assignments.batch_id is null or bs.batch_id = assignments.batch_id)
    )
  );

-- Students: read only their own submissions, insert/update only their own.
-- (The app enforces one submission per student per assignment; the UNIQUE
-- constraint above is the server-side backstop.)
drop policy if exists "own read" on public.assignment_submissions;
create policy "own read" on public.assignment_submissions for select to authenticated
  using (
    public.is_staff() or public.has_role(auth.uid(), 'teacher')
    or student_id in (select id from public.students where profile_id = auth.uid())
  );

drop policy if exists "own submit" on public.assignment_submissions;
create policy "own submit" on public.assignment_submissions for insert to authenticated
  with check (
    student_id in (select id from public.students where profile_id = auth.uid())
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists "own update" on public.assignment_submissions;
create policy "own update" on public.assignment_submissions for update to authenticated
  using (student_id in (select id from public.students where profile_id = auth.uid()))
  with check (student_id in (select id from public.students where profile_id = auth.uid()));
