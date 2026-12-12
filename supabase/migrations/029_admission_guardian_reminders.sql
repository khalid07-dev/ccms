-- 029_admission_guardian_reminders.sql
--
-- Complete admission process: guardian contact on the admission form
-- and the student record, plus a log of due-fee reminders sent to
-- guardians (WhatsApp / SMS). Fully automatic sending is NOT possible
-- from the app alone — WhatsApp/SMS need a messaging provider — so the
-- app composes the reminder and opens it ready to send with one tap,
-- and records every reminder here so staff can see who was reminded
-- and when.
--
--   * admissions.guardian_name / guardian_mobile / guardian_relation
--   * students.guardian_name / guardian_mobile / guardian_relation
--   * fee_reminders — one row per reminder sent (channel, message,
--     due amount at the time, who sent it, when).
--   * submit_admission() and approve_admission() carry the guardian
--     fields through (same signatures/return types, so CREATE OR
--     REPLACE is safe — no DROP needed).
-- ---------------------------------------------------------------------------

alter table public.admissions
  add column if not exists guardian_name text,
  add column if not exists guardian_mobile text,
  add column if not exists guardian_relation text;

alter table public.students
  add column if not exists guardian_name text,
  add column if not exists guardian_mobile text,
  add column if not exists guardian_relation text;

-- ---- fee_reminders ---------------------------------------------------------
create table if not exists public.fee_reminders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'sms')),
  message text not null,
  due_amount numeric not null default 0,
  sent_at timestamptz not null default now(),
  sent_by uuid references auth.users(id)
);

create index if not exists fee_reminders_student_idx
  on public.fee_reminders (student_id, sent_at desc);

alter table public.fee_reminders enable row level security;

drop policy if exists "staff manage" on public.fee_reminders;
create policy "staff manage" on public.fee_reminders for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'accountant'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'accountant'));

grant select, insert, update, delete on public.fee_reminders to authenticated;

-- ---- submit_admission(): carry the guardian fields -------------------------
create or replace function public.submit_admission(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_no text;
begin
  if coalesce(trim(p->>'student_name'),'') = '' then raise exception 'Student name is required'; end if;
  if coalesce(p->>'mobile','') !~ '^01[3-9][0-9]{8}$' then raise exception 'Invalid mobile number'; end if;
  if coalesce(p->>'guardian_mobile','') <> '' and p->>'guardian_mobile' !~ '^01[3-9][0-9]{8}$' then raise exception 'Invalid guardian mobile number'; end if;
  insert into public.admissions (student_name, father_name, mother_name, mobile, email, date_of_birth, gender,
    institution, class_level, group_name, address, course_id, course_mode,
    guardian_name, guardian_mobile, guardian_relation)
  values (trim(p->>'student_name'), p->>'father_name', p->>'mother_name', p->>'mobile', p->>'email',
    nullif(p->>'date_of_birth','')::date, p->>'gender', p->>'institution', p->>'class_level', p->>'group_name',
    p->>'address', nullif(p->>'course_id','')::uuid, coalesce(nullif(p->>'course_mode',''),'online'),
    nullif(p->>'guardian_name',''), nullif(p->>'guardian_mobile',''), nullif(p->>'guardian_relation',''))
  returning application_no into v_no;
  return v_no;
end $$;

-- ---- approve_admission(): copy the guardian fields to the student ---------
create or replace function public.approve_admission(_admission_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.admissions; v_student uuid;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  select * into a from public.admissions where id = _admission_id for update;
  if not found then raise exception 'Admission not found'; end if;
  if a.status <> 'pending' then raise exception 'Admission already %', a.status; end if;
  insert into public.students (admission_id, full_name, father_name, mother_name, mobile, email, date_of_birth,
    gender, institution, class_level, group_name, address,
    guardian_name, guardian_mobile, guardian_relation)
  values (a.id, a.student_name, a.father_name, a.mother_name, a.mobile, a.email, a.date_of_birth,
    a.gender, a.institution, a.class_level, a.group_name, a.address,
    a.guardian_name, a.guardian_mobile, a.guardian_relation)
  returning id into v_student;
  update public.admissions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
  insert into public.audit_logs (actor_id, action, entity, entity_id) values (auth.uid(), 'approve_admission', 'admissions', a.id);
  return v_student;
end $$;
