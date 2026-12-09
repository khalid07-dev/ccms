-- 007: Phase B — course custom fields.
-- Extends public.courses; adds course_custom_fields.
-- Run AFTER 001-005 in Supabase SQL Editor.
-- Idempotent-safe where practical: IF NOT EXISTS / DO blocks for columns,
-- drop policy if exists + create policy, so re-running is harmless.

-- New columns on courses ------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'code') then
    alter table public.courses add column code text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'banner_image_url') then
    alter table public.courses add column banner_image_url text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'admission_fee') then
    alter table public.courses add column admission_fee numeric(10,2) not null default 0 check (admission_fee >= 0);
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'start_date') then
    alter table public.courses add column start_date date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'end_date') then
    alter table public.courses add column end_date date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'teacher_id') then
    alter table public.courses add column teacher_id uuid references public.teachers(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'status') then
    alter table public.courses add column status text not null default 'active'
      check (status in ('active', 'inactive'));
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'features') then
    alter table public.courses add column features jsonb not null default '[]'::jsonb;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'syllabus') then
    alter table public.courses add column syllabus text;
  end if;
end $$;

-- Course code unique only where not null --------------------------------------
create unique index if not exists idx_courses_code_unique on public.courses (code) where code is not null;

-- Per-course custom fields (admin-defined extra attributes) -------------------
create table if not exists public.course_custom_fields (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  field_name text not null,
  field_type text not null default 'text' check (field_type in ('text', 'number', 'date', 'boolean', 'textarea')),
  field_value text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (course_id, field_name)
);

create index if not exists idx_course_custom_fields_course on public.course_custom_fields (course_id);
create index if not exists idx_course_custom_fields_sort on public.course_custom_fields (course_id, sort_order);

-- RLS (same pattern as courses in 001: signed-in read, staff manage) ---------
alter table public.course_custom_fields enable row level security;

drop policy if exists "signed-in read" on public.course_custom_fields;
create policy "signed-in read" on public.course_custom_fields for select to authenticated using (true);
drop policy if exists "staff manage" on public.course_custom_fields;
create policy "staff manage" on public.course_custom_fields for all to authenticated using (public.is_staff()) with check (public.is_staff());
