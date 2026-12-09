-- 015: Phase D part C — Notices scoping, in-app notifications, activity log.
-- Run AFTER 001-014 in Supabase SQL Editor.
-- Idempotent-safe: IF NOT EXISTS / DO blocks for columns, DROP POLICY IF
-- EXISTS + CREATE for policies, so re-running is harmless.
-- No service_role key is used anywhere.
--
-- activity_logs is the app-facing log (separate from the 001 audit_logs
-- table, which is kept as-is). Logs are append-only: there is deliberately
-- NO delete policy for anyone — not even super_admin can delete log rows.

-- Notices: scoping + scheduling columns -------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'scope') then
    alter table public.notices add column scope text not null default 'general'
      check (scope in ('general','batch','course','student'));
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'batch_id') then
    alter table public.notices add column batch_id uuid references public.batches(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'course_id') then
    alter table public.notices add column course_id uuid references public.courses(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'student_id') then
    alter table public.notices add column student_id uuid references public.students(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'publish_date') then
    alter table public.notices add column publish_date date not null default current_date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'expiry_date') then
    alter table public.notices add column expiry_date date;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notices' and column_name = 'is_published') then
    alter table public.notices add column is_published boolean not null default true;
  end if;
end $$;

create index if not exists notices_scope_publish_idx
  on public.notices (scope, publish_date, expiry_date);
create index if not exists notices_target_idx
  on public.notices (batch_id, course_id, student_id);

-- Notices RLS refresh (idempotent): authenticated users see notices that are
-- published and not expired (or not yet expired); staff see everything.
-- Staff manage all notices.
drop policy if exists "signed-in read" on public.notices;
drop policy if exists "staff manage" on public.notices;
create policy "published read" on public.notices for select to authenticated
  using (
    public.is_staff()
    or (
      is_published
      and (publish_date is null or publish_date <= current_date)
      and (expiry_date is null or expiry_date >= current_date)
    )
  );
create policy "staff manage" on public.notices for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Notifications (in-app only) ------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  title text not null,
  body text not null default '',
  kind text not null default 'general'
    check (kind in ('routine','payment','exam','quiz','notice','general')),
  related_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

create index if not exists notifications_user_read_idx
  on public.notifications (user_id, is_read);
create index if not exists notifications_created_idx
  on public.notifications (created_at desc);

-- A user reads only their own notifications; staff read all; staff insert.
-- Users may mark their own notifications read (update is_read only via the
-- app; no delete policy — notifications are not deletable from the app).
drop policy if exists "own read" on public.notifications;
create policy "own read" on public.notifications for select to authenticated
  using (public.is_staff() or user_id = auth.uid());
drop policy if exists "staff insert" on public.notifications;
create policy "staff insert" on public.notifications for insert to authenticated
  with check (public.is_staff());
drop policy if exists "own mark read" on public.notifications;
create policy "own mark read" on public.notifications for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

-- Activity log (app-facing, append-only) --------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.activity_logs enable row level security;

create index if not exists activity_logs_created_actor_idx
  on public.activity_logs (created_at desc, actor_id);

-- super_admin select + insert only. NO delete policy for anyone: activity
-- logs are append-only and even an admin cannot delete them.
drop policy if exists "super admin read" on public.activity_logs;
create policy "super admin read" on public.activity_logs for select to authenticated
  using (public.has_role(auth.uid(), 'super_admin'));
drop policy if exists "super admin insert" on public.activity_logs;
create policy "super admin insert" on public.activity_logs for insert to authenticated
  with check (public.has_role(auth.uid(), 'super_admin') and actor_id = auth.uid());

-- Helper: log an activity as the current user. SECURITY DEFINER so the
-- actor_email can be read from auth.users; the caller never supplies an
-- actor id — it always comes from auth.uid().
create or replace function public.log_activity(
  p_action text, p_entity text, p_entity_id uuid, p_details jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_email text;
begin
  select email into v_email from auth.users where id = auth.uid();
  insert into public.activity_logs (actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), v_email, p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

grant execute on function public.log_activity(text, text, uuid, jsonb) to authenticated;
