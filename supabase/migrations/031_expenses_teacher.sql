-- 031: Link expenses to teachers — ব্যয় হিসাব page, teacher-payment support.
-- When the category is "teacher_payment", the expense records WHICH teacher
-- was paid via teacher_id (the form picks from active teachers). ON DELETE
-- SET NULL so the expense history survives even if a teacher record is
-- later removed; the paid-to name stays on the row as plain text.
-- Idempotent-safe: the column is added only if missing.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'expenses' and column_name = 'teacher_id') then
    alter table public.expenses
      add column teacher_id uuid references public.teachers(id) on delete set null;
  end if;
end $$;

comment on column public.expenses.teacher_id is
  'Teacher who received this payment (only for category teacher_payment). NULL for all other expense types.';
