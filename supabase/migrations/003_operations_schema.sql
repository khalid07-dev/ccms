-- CCMS operations schema (Phases 5-7). Run AFTER 001 and 002 in Supabase SQL Editor.
-- Attendance, exams/results, fees/payments, study materials, notices, routines.

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  att_date date not null default current_date,
  status text not null default 'present' check (status in ('present','absent','late')),
  marked_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (batch_id, student_id, att_date)
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null default '',
  batch_id uuid references public.batches(id) on delete set null,
  exam_date date not null default current_date,
  total_marks int not null default 100 check (total_marks > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.exam_results (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  marks numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (exam_id, student_id)
);

create table public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete set null,
  label text not null,
  amount numeric(10,2) not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','bKash','Nagad','bank')),
  receipt_no text not null unique default ('RCP-' || to_char(now(),'YYYYMMDD') || '-' || lpad(floor(random()*9000+1000)::text,4,'0')),
  note text,
  received_by uuid references auth.users(id),
  paid_at timestamptz not null default now()
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null default '',
  type text not null default 'PDF নোট',
  file_url text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  pinned boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.batches(id) on delete cascade,
  day_of_week text not null,
  start_time time not null,
  subject text not null,
  teacher_id uuid references public.teachers(id) on delete set null,
  created_at timestamptz not null default now()
);

create index on public.attendance (batch_id, att_date);
create index on public.exam_results (exam_id);
create index on public.payments (student_id);
create index on public.notices (created_at);

alter table public.attendance enable row level security;
alter table public.exams enable row level security;
alter table public.exam_results enable row level security;
alter table public.fee_structures enable row level security;
alter table public.payments enable row level security;
alter table public.materials enable row level security;
alter table public.notices enable row level security;
alter table public.routines enable row level security;

create policy "signed-in read" on public.exams for select to authenticated using (true);
create policy "staff manage" on public.exams for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "own or staff read" on public.exam_results for select to authenticated
  using (public.is_staff() or student_id in (select id from public.students where profile_id = auth.uid()));
create policy "staff manage" on public.exam_results for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "own or staff read" on public.attendance for select to authenticated
  using (public.is_staff() or student_id in (select id from public.students where profile_id = auth.uid()));
create policy "staff manage" on public.attendance for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "signed-in read" on public.fee_structures for select to authenticated using (true);
create policy "staff manage" on public.fee_structures for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "own or staff read" on public.payments for select to authenticated
  using (public.is_staff() or public.has_role(auth.uid(),'accountant') or student_id in (select id from public.students where profile_id = auth.uid()));
create policy "staff manage" on public.payments for all to authenticated using (public.is_staff() or public.has_role(auth.uid(),'accountant')) with check (public.is_staff() or public.has_role(auth.uid(),'accountant'));
create policy "signed-in read" on public.materials for select to authenticated using (true);
create policy "staff manage" on public.materials for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "signed-in read" on public.notices for select to authenticated using (true);
create policy "staff manage" on public.notices for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "signed-in read" on public.routines for select to authenticated using (true);
create policy "staff manage" on public.routines for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Sample fee structures (match seed courses)
insert into public.fee_structures (course_id, label, amount)
select id, 'ফুল কোর্স ফি', coalesce(discounted_fee, fee) from public.courses;
