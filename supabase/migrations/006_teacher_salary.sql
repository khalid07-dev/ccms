-- 006: Phase B — teacher salary foundation.
-- Extends public.teachers; adds teacher_class_records and teacher_payments.
-- Run AFTER 001-005 in Supabase SQL Editor.
-- Idempotent-safe where practical: IF NOT EXISTS / DO blocks for columns,
-- drop policy if exists + create policy, so re-running is harmless.
-- No service_role key is used anywhere; RLS follows the 003/005 pattern.

-- New columns on teachers ----------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'phone') then
    alter table public.teachers add column phone text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'email') then
    alter table public.teachers add column email text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'address') then
    alter table public.teachers add column address text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'qualification') then
    alter table public.teachers add column qualification text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'specialization') then
    alter table public.teachers add column specialization text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'joining_date') then
    alter table public.teachers add column joining_date date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'employment_status') then
    alter table public.teachers add column employment_status text not null default 'active'
      check (employment_status in ('active', 'on_leave', 'resigned'));
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'assigned_course_ids') then
    alter table public.teachers add column assigned_course_ids uuid[] not null default '{}';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'teachers' and column_name = 'assigned_batch_ids') then
    alter table public.teachers add column assigned_batch_ids uuid[] not null default '{}';
  end if;
end $$;

-- Teacher class records (one row per class taught; drives salary) -------------
create table if not exists public.teacher_class_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  subject text not null default '',
  class_date date not null default current_date,
  duration_min int not null default 60 check (duration_min > 0),
  rate_per_class numeric(10,2) not null default 0 check (rate_per_class >= 0),
  -- Plain column (not generated): the app computes amount from
  -- duration_min / rate_per_class (e.g. duration_min/60 * hourly rate,
  -- or rate_per_class directly for a flat per-class rate) and writes it.
  amount numeric(10,2) not null default 0 check (amount >= 0),
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
comment on column public.teacher_class_records.amount is
  'Computed by the app from duration_min and rate_per_class; not a generated column.';

-- Teacher payments (salary paid out) ------------------------------------------
create table if not exists public.teacher_payments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  paid_at date not null default current_date,
  method text not null default 'bank' check (method in ('cash', 'bKash', 'Nagad', 'bank')),
  note text,
  receipt_no text unique default ('TPAY-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(floor(random() * 9000 + 1000)::text, 4, '0')),
  received_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_teacher_class_records_teacher on public.teacher_class_records (teacher_id);
create index if not exists idx_teacher_class_records_date on public.teacher_class_records (teacher_id, class_date);
create index if not exists idx_teacher_payments_teacher on public.teacher_payments (teacher_id);
create index if not exists idx_teacher_payments_paid_at on public.teacher_payments (teacher_id, paid_at);

-- RLS (same style as 003/005: staff manage, signed-in read, own read) --------
alter table public.teacher_class_records enable row level security;
alter table public.teacher_payments enable row level security;

drop policy if exists "signed-in read" on public.teacher_class_records;
create policy "signed-in read" on public.teacher_class_records for select to authenticated using (true);
drop policy if exists "own read" on public.teacher_class_records;
create policy "own read" on public.teacher_class_records for select to authenticated
  using (teacher_id in (select id from public.teachers where profile_id = auth.uid()));
drop policy if exists "staff manage" on public.teacher_class_records;
create policy "staff manage" on public.teacher_class_records for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "signed-in read" on public.teacher_payments;
create policy "signed-in read" on public.teacher_payments for select to authenticated using (true);
drop policy if exists "own read" on public.teacher_payments;
create policy "own read" on public.teacher_payments for select to authenticated
  using (teacher_id in (select id from public.teachers where profile_id = auth.uid()));
drop policy if exists "staff manage" on public.teacher_payments;
create policy "staff manage" on public.teacher_payments for all to authenticated using (public.is_staff()) with check (public.is_staff());
