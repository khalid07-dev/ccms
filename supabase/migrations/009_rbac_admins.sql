-- 009: RBAC hardening — admins table + admin management functions.
--
-- Admins are created ONLY by a super_admin, and only for an email that
-- already has an auth account (the person must sign up on the site first).
-- Admins can NEVER change system security settings, create other admins,
-- or touch a super_admin — enforced here in SQL, not just in the UI:
--   * assign_admin_role / revoke_admin_role / set_admin_permissions all
--     refuse when the caller is not super_admin or the target is super_admin.
--   * RLS on public.admins lets a super_admin manage every row, lets an
--     admin read only their own row, and hides the table from everyone else.
-- Idempotent where practical: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY
-- IF EXISTS, so the migration can be re-run safely.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  -- Per-area permissions, boolean keys. All default to true (full admin).
  -- Keys: can_students, can_teachers, can_courses, can_fees, can_quiz,
  -- can_content, can_routine, can_reports.
  permissions jsonb not null default '{
    "can_students": true, "can_teachers": true, "can_courses": true,
    "can_fees": true, "can_quiz": true, "can_content": true,
    "can_routine": true, "can_reports": true
  }'::jsonb
);

comment on table public.admins is
  'Admin accounts managed only by super_admin. Admins cannot create admins, '
  'cannot change a super_admin, and cannot change system security settings '
  '(enforced by the assign/revoke/set_admin_permissions functions below and '
  'by the app UI).';

create index if not exists admins_email_idx on public.admins (lower(email));

alter table public.admins enable row level security;

drop policy if exists "super_admin manage admins" on public.admins;
create policy "super_admin manage admins" on public.admins
  for all to authenticated
  using (public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'super_admin'));

drop policy if exists "admin read own row" on public.admins;
create policy "admin read own row" on public.admins
  for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Look up an auth user id by email (case-insensitive). auth.users is not
-- directly readable by anon/authenticated, so this runs as SECURITY DEFINER.
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1
$$;

-- ---------------------------------------------------------------------------
-- assign_admin_role(p_email) — super_admin only.
-- Grants the 'admin' role and upserts the admins row. Returns false (no
-- raise) when the email has no auth account yet or the target is super_admin,
-- so the UI can show a friendly message instead of a raw error.
-- ---------------------------------------------------------------------------
create or replace function public.assign_admin_role(p_email text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not public.has_role(auth.uid(), 'super_admin') then
    return false;
  end if;

  v_uid := public.user_id_by_email(p_email);
  if v_uid is null then
    return false; -- no auth account for this email yet: they must sign up first
  end if;

  if public.has_role(v_uid, 'super_admin') then
    return false; -- never demote or re-create a super_admin through this path
  end if;

  insert into public.user_roles (user_id, role) values (v_uid, 'admin')
    on conflict (user_id, role) do nothing;

  insert into public.admins (user_id, email, created_by)
    values (v_uid, lower(p_email), auth.uid())
    on conflict (email) do update
      set user_id = excluded.user_id, created_by = excluded.created_by;

  return true;
end
$$;

-- ---------------------------------------------------------------------------
-- revoke_admin_role(p_email) — super_admin only.
-- Removes the 'admin' role and the admins row. Refuses (false) when the
-- target holds the super_admin role.
-- ---------------------------------------------------------------------------
create or replace function public.revoke_admin_role(p_email text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not public.has_role(auth.uid(), 'super_admin') then
    return false;
  end if;

  v_uid := public.user_id_by_email(p_email);
  if v_uid is null then
    return false;
  end if;

  if public.has_role(v_uid, 'super_admin') then
    return false; -- a super_admin can never be revoked this way
  end if;

  delete from public.user_roles where user_id = v_uid and role = 'admin';
  delete from public.admins where user_id = v_uid;

  return true;
end
$$;

-- ---------------------------------------------------------------------------
-- set_admin_permissions(p_email, p_perms) — super_admin only.
-- Replaces admins.permissions (merged with the existing row so partial
-- updates keep the other keys). Refuses (false) for super_admin targets.
-- ---------------------------------------------------------------------------
create or replace function public.set_admin_permissions(p_email text, p_perms jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not public.has_role(auth.uid(), 'super_admin') then
    return false;
  end if;

  v_uid := public.user_id_by_email(p_email);
  if v_uid is null then
    return false;
  end if;

  if public.has_role(v_uid, 'super_admin') then
    return false; -- super_admin permissions are never limited
  end if;

  update public.admins
    set permissions = coalesce(permissions, '{}'::jsonb) || p_perms
    where user_id = v_uid;

  return found;
end
$$;

grant execute on function public.user_id_by_email(text) to authenticated;
grant execute on function public.assign_admin_role(text) to authenticated;
grant execute on function public.revoke_admin_role(text) to authenticated;
grant execute on function public.set_admin_permissions(text, jsonb) to authenticated;
