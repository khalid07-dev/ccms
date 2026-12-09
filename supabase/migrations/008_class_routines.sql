-- 008: Phase B — class routines.
-- Extends the existing public.routines table (003) and exposes it under the
-- name public.class_routines as a view — no second table, no duplicated data.
-- Run AFTER 001-005 in Supabase SQL Editor.
-- Idempotent-safe where practical: IF NOT EXISTS / DO blocks for columns,
-- create or replace view, drop policy if exists + create policy.
-- No separate class_sessions table is created (not needed).

-- New columns on routines -----------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'course_id') then
    alter table public.routines add column course_id uuid references public.courses(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'end_time') then
    alter table public.routines add column end_time time;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'room') then
    alter table public.routines add column room text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'class_type') then
    alter table public.routines add column class_type text not null default 'offline'
      check (class_type in ('online', 'offline'));
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'status') then
    alter table public.routines add column status text not null default 'published'
      check (status in ('draft', 'published', 'cancelled'));
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'routines' and column_name = 'is_published') then
    alter table public.routines add column is_published boolean not null default true;
  end if;
end $$;

-- Backfill end_time where missing (start + 60 minutes) -------------------------
update public.routines
  set end_time = (start_time + interval '60 minutes')::time
  where end_time is null;

-- View alias so the name class_routines exists without duplicating data -------
create or replace view public.class_routines as select * from public.routines;

create index if not exists idx_routines_batch_day on public.routines (batch_id, day_of_week);
create index if not exists idx_routines_teacher_day on public.routines (teacher_id, day_of_week);
create index if not exists idx_routines_day_start on public.routines (day_of_week, start_time);

-- RLS on routines already exists from 003; re-create idempotently to be safe --
alter table public.routines enable row level security;

drop policy if exists "signed-in read" on public.routines;
create policy "signed-in read" on public.routines for select to authenticated using (true);
drop policy if exists "staff manage" on public.routines;
create policy "staff manage" on public.routines for all to authenticated using (public.is_staff()) with check (public.is_staff());
