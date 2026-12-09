-- 013: Phase D part A — batch + attendance support.
-- Run AFTER 001-012 in Supabase SQL Editor. Idempotent: re-running is harmless.
-- Adds lookup indexes, guarantees batches.end_date exists, adds an
-- attendance_summary view, and a staff/teacher manage policy for attendance
-- (003 already has RLS + a "staff manage" policy; this one is named distinctly
-- so it can be dropped/re-created without touching the 003 policies).

-- Indexes --------------------------------------------------------------------
create index if not exists idx_attendance_batch_date_013
  on public.attendance (batch_id, att_date);
create index if not exists idx_attendance_student_013
  on public.attendance (student_id);
create index if not exists idx_batches_course_status_013
  on public.batches (course_id, status);

-- batches.end_date (001 already creates it, but older/partial DBs may lack it)
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'batches'
                   and column_name = 'end_date') then
    alter table public.batches add column end_date date;
  end if;
end $$;

-- Attendance summary view ----------------------------------------------------
-- One row per (student, batch): totals + % present.
-- pct_present = present / total * 100 (late counts as attended in "total"
-- but not in "present"; the app shows present/absent/late separately).
create or replace view public.attendance_summary as
select
  student_id,
  batch_id,
  count(*)::int as total,
  count(*) filter (where status = 'present')::int as present,
  count(*) filter (where status = 'absent')::int as absent,
  count(*) filter (where status = 'late')::int as late,
  round(100.0 * count(*) filter (where status = 'present')
        / nullif(count(*), 0), 1) as pct_present
from public.attendance
group by student_id, batch_id;

-- RLS: teachers must be able to mark attendance, not only super_admin/admin
-- (public.is_staff() covers only super_admin/admin; 010 already uses the
-- same is_staff()-or-teacher pattern for quizzes). Existing 003 policies
-- are NOT dropped.
drop policy if exists "staff manage attendance 013" on public.attendance;
create policy "staff manage attendance 013" on public.attendance for all
  to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'teacher'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'teacher'));
