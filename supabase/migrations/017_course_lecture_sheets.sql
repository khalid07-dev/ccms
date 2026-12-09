-- 017: Phase E — lecture_sheets on courses (printed lecture-sheet count
-- shown on the homepage course card, e.g. "প্রিন্টেড লেকচার শীট: 36 টি").
-- Run AFTER 001-016 in the Supabase SQL Editor. Idempotent: safe to re-run.
-- No service_role key is used anywhere.

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'courses' and column_name = 'lecture_sheets') then
    alter table public.courses add column lecture_sheets int;
  end if;
end $$;
