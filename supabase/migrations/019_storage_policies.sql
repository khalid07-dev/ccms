-- 019_storage_policies.sql — Storage policies for the two public buckets.
--
-- ROOT CAUSE (found 2026-12-10): both buckets (course-materials, cms-images)
-- exist and are public, but storage.objects had ZERO policies. Storage RLS
-- is on, so every upload from the app was denied ("new row violates
-- row-level security policy") and course thumbnails / CMS images could never
-- be uploaded from a device — only the URL field worked. Same class of bug
-- as migration 018 (missing GRANTs): the bucket alone is not permission.
--
--   public (anyone) : SELECT (read) objects in both buckets, so uploaded
--                      images display on the site.
--   staff only       : INSERT / UPDATE / DELETE, enforced with the existing
--                      SECURITY DEFINER public.is_staff() (super_admin,
--                      admin, accountant, teacher). Students and anonymous
--                      visitors cannot write into the buckets.
-- Safe to re-run (policies are dropped first if they exist).

drop policy if exists "public read course-materials" on storage.objects;
drop policy if exists "public read cms-images" on storage.objects;
drop policy if exists "staff write course-materials" on storage.objects;
drop policy if exists "staff update course-materials" on storage.objects;
drop policy if exists "staff delete course-materials" on storage.objects;
drop policy if exists "staff write cms-images" on storage.objects;
drop policy if exists "staff update cms-images" on storage.objects;
drop policy if exists "staff delete cms-images" on storage.objects;

create policy "public read course-materials" on storage.objects
  for select to public
  using (bucket_id = 'course-materials');

create policy "public read cms-images" on storage.objects
  for select to public
  using (bucket_id = 'cms-images');

create policy "staff write course-materials" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'course-materials' and public.is_staff());

create policy "staff update course-materials" on storage.objects
  for update to authenticated
  using (bucket_id = 'course-materials' and public.is_staff())
  with check (bucket_id = 'course-materials' and public.is_staff());

create policy "staff delete course-materials" on storage.objects
  for delete to authenticated
  using (bucket_id = 'course-materials' and public.is_staff());

create policy "staff write cms-images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cms-images' and public.is_staff());

create policy "staff update cms-images" on storage.objects
  for update to authenticated
  using (bucket_id = 'cms-images' and public.is_staff())
  with check (bucket_id = 'cms-images' and public.is_staff());

create policy "staff delete cms-images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cms-images' and public.is_staff());
