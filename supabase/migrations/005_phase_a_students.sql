-- 005: Phase A — academic years, student registration/admission-year fields,
-- student enrollments. Run AFTER 001-004 in Supabase SQL Editor.
-- Idempotent-safe where practical: IF NOT EXISTS / DO blocks for columns,
-- constraints and seed rows, so re-running is harmless.

-- Academic years -------------------------------------------------------------
create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);

-- New columns on students ----------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'students' and column_name = 'admission_year') then
    alter table public.students add column admission_year int;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'students' and column_name = 'registration_no') then
    alter table public.students add column registration_no text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'students' and column_name = 'academic_year_id') then
    alter table public.students add column academic_year_id uuid references public.academic_years(id) on delete set null;
  end if;
end $$;

-- 001 only allowed status ('active','archived'); the Students page also
-- filters 'inactive', so widen the check (drop + re-add, idempotent).
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.students'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%status%' loop
    execute 'alter table public.students drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;
alter table public.students
  add constraint students_status_check check (status in ('active','inactive','archived'));

-- Student enrollments (one row per student + batch + academic year) -----------
create table if not exists public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  enrolled_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','inactive','completed')),
  created_at timestamptz not null default now(),
  unique (student_id, batch_id, academic_year_id)
);

create index if not exists idx_students_admission_year_status on public.students (admission_year, status);
create index if not exists idx_enrollments_student_batch on public.student_enrollments (student_id, batch_id);
create index if not exists idx_enrollments_academic_year on public.student_enrollments (academic_year_id);

-- RLS (same style as 003: staff manage, signed-in read / own read) -----------
alter table public.academic_years enable row level security;
alter table public.student_enrollments enable row level security;

drop policy if exists "signed-in read" on public.academic_years;
create policy "signed-in read" on public.academic_years for select to authenticated using (true);
drop policy if exists "staff manage" on public.academic_years;
create policy "staff manage" on public.academic_years for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "own or staff read" on public.student_enrollments;
create policy "own or staff read" on public.student_enrollments for select to authenticated
  using (public.is_staff() or student_id in (select id from public.students where profile_id = auth.uid()));
drop policy if exists "staff manage" on public.student_enrollments;
create policy "staff manage" on public.student_enrollments for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Seed academic years --------------------------------------------------------
insert into public.academic_years (name, start_date, end_date, is_current) values
  ('2025', '2025-01-01', '2025-12-31', false),
  ('2026', '2026-01-01', '2026-12-31', true)
on conflict (name) do nothing;

-- Backfill admission year from the student's creation date -------------------
update public.students
  set admission_year = extract(year from created_at)::int
  where admission_year is null;

-- Link existing students to the current academic year where still unlinked ----
update public.students s
  set academic_year_id = y.id
  from public.academic_years y
  where s.academic_year_id is null and y.is_current = true;
