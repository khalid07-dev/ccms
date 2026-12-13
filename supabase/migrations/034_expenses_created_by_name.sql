-- 034_expenses_created_by_name.sql — who entered each expense.
--
-- The expenses table already has created_by (auth user id), but the app
-- never wrote or read it, and an id alone tells staff nothing on the
-- page. Store the entering admin's display name (full name from the auth
-- account, else the email) at insert time so every expense row can show
-- "যোগ করেছেন: <name>" and the monthly per-admin summary can group by it.
-- created_by is set by the app on insert as well (payload field).
alter table public.expenses
  add column if not exists created_by_name text;
