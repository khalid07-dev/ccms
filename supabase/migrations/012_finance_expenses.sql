-- 012: Phase C part 4 — Accounts & Finance (expenses + payment installments).
-- Run AFTER 001-011 in Supabase SQL Editor.
-- Idempotent-safe: IF NOT EXISTS / DO blocks for columns, drop policy if
-- exists + create policy, so re-running is harmless.
-- No service_role key is used anywhere; RLS follows the 003/006 pattern
-- (public.is_staff() + public.has_role(auth.uid(), 'accountant')).
--
-- Duplicate-payment prevention note: payments.receipt_no is already UNIQUE
-- (001/003). Installment payments share a transaction_id only when the same
-- real-world transaction is split across installments — there is no payment
-- gateway integration; all payments are manual records of cash / bKash /
-- Nagad / bank money received by hand.

-- Expenses ------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'general',
  amount numeric(10,2) not null check (amount > 0),
  expense_date date not null default current_date,
  method text not null default 'cash',
  note text,
  receipt_no text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

comment on table public.expenses is
  'Manual expense records (rent, salaries, utilities, printing, ...). No gateway; staff record spending by hand.';

alter table public.expenses enable row level security;

drop policy if exists "finance staff manage" on public.expenses;
create policy "finance staff manage" on public.expenses for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'accountant'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'accountant'));
-- No read policy for anyone else: only super_admin / admin / accountant
-- can see expenses (teachers, students and guardians get no rows).

-- Payments: installment / transaction tracking --------------------------------
-- Supabase payments (003) has paid_at timestamptz; the app maps its demo
-- Payment.date onto paid_at. These new columns are added only if missing.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'payments' and column_name = 'transaction_id') then
    alter table public.payments add column transaction_id text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'payments' and column_name = 'installment_no') then
    alter table public.payments add column installment_no int not null default 1 check (installment_no >= 1);
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'payments' and column_name = 'total_installments') then
    alter table public.payments add column total_installments int not null default 1 check (total_installments >= 1);
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'payments' and column_name = 'status') then
    alter table public.payments add column status text not null default 'paid'
      check (status in ('paid', 'partial', 'unpaid', 'overdue'));
  end if;
end $$;

comment on column public.payments.transaction_id is
  'External reference for the real-world transaction (bKash/Nagad trxID, bank ref, or blank for cash). Shared across rows only when one transaction is split into installments.';
comment on column public.payments.receipt_no is
  'Unique per payment row (001/003). Duplicate-payment prevention relies on this uniqueness, not on transaction_id.';

-- Payments RLS refresh (idempotent): student reads own payments (as in 003),
-- staff + accountant manage. Drop + recreate so a re-run cannot stack
-- duplicate policies.
drop policy if exists "own or staff read" on public.payments;
create policy "own or staff read" on public.payments for select to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'accountant')
         or student_id in (select id from public.students where profile_id = auth.uid()));
drop policy if exists "staff manage" on public.payments;
create policy "staff manage" on public.payments for all to authenticated
  using (public.is_staff() or public.has_role(auth.uid(), 'accountant'))
  with check (public.is_staff() or public.has_role(auth.uid(), 'accountant'));

-- Indexes ---------------------------------------------------------------------
create index if not exists expenses_date_category_idx on public.expenses (expense_date, category);
create index if not exists payments_student_paid_idx on public.payments (student_id, paid_at);
