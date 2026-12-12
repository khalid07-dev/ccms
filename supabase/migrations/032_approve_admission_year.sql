-- 032_approve_admission_year.sql
-- QA finding (2026-12-12, A-Z testing cluster B): the Students list showed
-- ভর্তি বছর (admission year) as "—" for a student approved after migration
-- 029, because approve_admission() never set students.admission_year.
-- Set it to the current year on approval, and backfill the rows that were
-- approved without one (all of them are 2026 students).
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
    guardian_name, guardian_mobile, guardian_relation, admission_year)
  values (a.id, a.student_name, a.father_name, a.mother_name, a.mobile, a.email, a.date_of_birth,
    a.gender, a.institution, a.class_level, a.group_name, a.address,
    a.guardian_name, a.guardian_mobile, a.guardian_relation, extract(year from now())::int)
  returning id into v_student;
  update public.admissions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
  insert into public.audit_logs (actor_id, action, entity, entity_id) values (auth.uid(), 'approve_admission', 'admissions', a.id);
  return v_student;
end $$;

update public.students set admission_year = 2026 where admission_year is null;
