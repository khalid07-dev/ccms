-- 030: Expense vouchers — ব্যয় হিসাব page (separate from Accounts).
-- Adds a voucher photo URL and a "paid to" field to public.expenses so
-- staff can keep proof (photo of the voucher/receipt) with every expense.
-- Idempotent-safe: columns are added only if missing, so re-running is
-- harmless. No RLS change: the 012 "finance staff manage" policy already
-- covers the table (super_admin / admin / accountant only).
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'expenses' and column_name = 'voucher_url') then
    alter table public.expenses add column voucher_url text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'expenses' and column_name = 'paid_to') then
    alter table public.expenses add column paid_to text;
  end if;
end $$;

comment on column public.expenses.voucher_url is
  'Public URL of the voucher/receipt photo uploaded to the cms-images Storage bucket (expense proof).';
comment on column public.expenses.paid_to is
  'Who the money was paid to (person/shop/organisation).';
