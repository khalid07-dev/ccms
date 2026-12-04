-- CCMS core schema (Phase 2). Run once in Supabase SQL Editor.
create type public.app_role as enum ('super_admin','admin','accountant','teacher','student','guardian');
create type public.admission_status as enum ('pending','approved','rejected');

create sequence public.admission_seq;
create sequence public.student_seq;

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

-- Role helpers (security definer so policies can read user_roles without recursion)
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = auth.uid() and role in ('super_admin','admin')) $$;

-- Every new signup gets a profile and the lowest role (student). Roles are never taken from user input.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''));
  insert into public.user_roles (user_id, role) values (new.id, 'student');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title_bn text not null,
  title_en text not null,
  category text not null,
  description text,
  thumbnail_url text,
  fee numeric(10,2) not null check (fee >= 0),
  discounted_fee numeric(10,2) check (discounted_fee >= 0 and discounted_fee <= fee),
  duration text,
  total_classes int not null default 0,
  total_exams int not null default 0,
  mode text not null default 'both' check (mode in ('online','offline','both')),
  admission_deadline date,
  is_published boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null,
  subject text,
  bio text,
  photo_url text,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admissions (
  id uuid primary key default gen_random_uuid(),
  application_no text not null unique
    default ('APP-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.admission_seq')::text, 5, '0')),
  student_name text not null,
  father_name text, mother_name text,
  mobile text not null check (mobile ~ '^01[3-9][0-9]{8}$'),
  email text, date_of_birth date, gender text, institution text,
  class_level text, group_name text, address text,
  course_id uuid references public.courses(id) on delete set null,
  course_mode text not null default 'online' check (course_mode in ('online','offline')),
  status public.admission_status not null default 'pending',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  student_id text not null unique
    default ('STU-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.student_seq')::text, 5, '0')),
  profile_id uuid unique references public.profiles(id) on delete set null,
  admission_id uuid unique references public.admissions(id) on delete set null,
  full_name text not null,
  father_name text, mother_name text,
  mobile text not null, email text, date_of_birth date, gender text,
  institution text, class_level text, group_name text, address text,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  code text not null unique,
  name text not null,
  teacher_id uuid references public.teachers(id) on delete set null,
  start_date date, end_date date,
  capacity int not null default 40 check (capacity > 0),
  status text not null default 'upcoming' check (status in ('upcoming','running','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.batch_students (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (batch_id, student_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null, entity text not null, entity_id uuid, details jsonb,
  created_at timestamptz not null default now()
);

create table public.website_settings (
  key text primary key, value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index on public.admissions (status);
create index on public.students (mobile);
create index on public.students (full_name);
create index on public.batches (course_id);
create index on public.batch_students (student_id);
create index on public.courses (category);

-- updated_at triggers + RLS on every table
do $$ declare t text; begin
  foreach t in array array['profiles','courses','teachers','students','batches'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
  foreach t in array array['profiles','user_roles','courses','teachers','admissions','students','batches','batch_students','audit_logs','website_settings'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ===== RLS POLICIES =====
create policy "read own or staff" on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy "update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "read own or staff" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "super admin manages roles" on public.user_roles for all to authenticated
  using (public.has_role(auth.uid(),'super_admin')) with check (public.has_role(auth.uid(),'super_admin'));

create policy "public reads published" on public.courses for select to anon, authenticated using (is_published or public.is_staff());
create policy "staff manage" on public.courses for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "public reads public teachers" on public.teachers for select to anon, authenticated using (is_public or public.is_staff());
create policy "staff manage" on public.teachers for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "staff manage" on public.admissions for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "own, staff or accountant read" on public.students for select to authenticated
  using (profile_id = auth.uid() or public.is_staff() or public.has_role(auth.uid(),'accountant'));
create policy "staff manage" on public.students for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "signed-in read" on public.batches for select to authenticated using (true);
create policy "staff manage" on public.batches for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "own or staff read" on public.batch_students for select to authenticated
  using (public.is_staff() or student_id in (select id from public.students where profile_id = auth.uid()));
create policy "staff manage" on public.batch_students for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "staff read" on public.audit_logs for select to authenticated using (public.is_staff());
create policy "staff write own" on public.audit_logs for insert to authenticated with check (public.is_staff() and actor_id = auth.uid());

create policy "public read" on public.website_settings for select to anon, authenticated using (true);
create policy "staff manage" on public.website_settings for all to authenticated using (public.is_staff()) with check (public.is_staff());

grant usage on all sequences in schema public to authenticated;

-- ===== SAFE PUBLIC ACTIONS =====
-- Visitors cannot write to tables directly. They submit an admission only through this validated function.
create function public.submit_admission(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_no text;
begin
  if coalesce(trim(p->>'student_name'),'') = '' then raise exception 'Student name is required'; end if;
  if coalesce(p->>'mobile','') !~ '^01[3-9][0-9]{8}$' then raise exception 'Invalid mobile number'; end if;
  insert into public.admissions (student_name, father_name, mother_name, mobile, email, date_of_birth, gender,
    institution, class_level, group_name, address, course_id, course_mode)
  values (trim(p->>'student_name'), p->>'father_name', p->>'mother_name', p->>'mobile', p->>'email',
    nullif(p->>'date_of_birth','')::date, p->>'gender', p->>'institution', p->>'class_level', p->>'group_name',
    p->>'address', nullif(p->>'course_id','')::uuid, coalesce(nullif(p->>'course_mode',''),'online'))
  returning application_no into v_no;
  return v_no;
end $$;
grant execute on function public.submit_admission(jsonb) to anon, authenticated;

-- Staff only: approve a pending admission and create the student record in one safe step.
create function public.approve_admission(_admission_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.admissions; v_student uuid;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  select * into a from public.admissions where id = _admission_id for update;
  if not found then raise exception 'Admission not found'; end if;
  if a.status <> 'pending' then raise exception 'Admission already %', a.status; end if;
  insert into public.students (admission_id, full_name, father_name, mother_name, mobile, email, date_of_birth,
    gender, institution, class_level, group_name, address)
  values (a.id, a.student_name, a.father_name, a.mother_name, a.mobile, a.email, a.date_of_birth,
    a.gender, a.institution, a.class_level, a.group_name, a.address)
  returning id into v_student;
  update public.admissions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
  insert into public.audit_logs (actor_id, action, entity, entity_id) values (auth.uid(), 'approve_admission', 'admissions', a.id);
  return v_student;
end $$;
revoke execute on function public.approve_admission(uuid) from public, anon;
grant execute on function public.approve_admission(uuid) to authenticated;
