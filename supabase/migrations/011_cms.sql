-- 011: Phase C part 3 — Dynamic CMS.
-- Adds public.website_contents (hero/about/announcement/header/footer/
-- contact/social/gallery/achievement/faq rows) and public.testimonials.
-- Nothing is seeded here: no invented testimonials, reviews or achievements.
-- Idempotent-safe: IF NOT EXISTS / drop policy if exists + create policy.
-- Run AFTER 001 in Supabase SQL Editor.

-- NOTE on images: CMS images are stored as plain URL fields (image_url /
-- photo_url). If a 'cms-images' Storage bucket exists, the app uploads files
-- via supabase.storage.from('cms-images') and stores the returned public URL.
-- Do NOT create the bucket in SQL — Storage buckets are not created reliably
-- by a plain SQL migration; create 'cms-images' (public) in the Supabase
-- dashboard under Storage if uploads are wanted. Without the bucket the URL
-- field is the fallback and the app keeps working.

create table if not exists public.website_contents (
  id uuid primary key default gen_random_uuid(),
  section text not null
    check (section in ('hero','about','announcement','header','footer',
                       'contact','social','gallery','achievement','faq')),
  title text not null,
  body text,
  image_url text,
  link_url text,
  sort_order int not null default 0,
  is_published boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (section, title)
);

create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  student_name text not null,
  course text,
  review_text text not null,
  rating int not null default 5 check (rating between 1 and 5),
  photo_url text,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

-- Keep updated_at fresh (set_updated_at() comes from 001).
drop trigger if exists trg_website_contents_updated_at on public.website_contents;
create trigger trg_website_contents_updated_at
  before update on public.website_contents
  for each row execute function public.set_updated_at();

create index if not exists idx_website_contents_section_published
  on public.website_contents (section, is_published);
create index if not exists idx_testimonials_published
  on public.testimonials (is_published);

alter table public.website_contents enable row level security;
alter table public.testimonials enable row level security;

-- website_contents: anyone (anon + signed-in) reads published rows only;
-- staff (super_admin / admin, see public.is_staff() in 001) manage everything
-- (which also lets staff read unpublished rows in the CMS admin).
drop policy if exists "public reads published" on public.website_contents;
create policy "public reads published" on public.website_contents
  for select to anon, authenticated using (is_published);
drop policy if exists "staff manage" on public.website_contents;
create policy "staff manage" on public.website_contents
  for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- testimonials: same shape — public reads published, staff manage all.
drop policy if exists "public reads published" on public.testimonials;
create policy "public reads published" on public.testimonials
  for select to anon, authenticated using (is_published);
drop policy if exists "staff manage" on public.testimonials;
create policy "staff manage" on public.testimonials
  for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
