-- Private storage buckets. Every object path must start with the owner's user id:
--   <user_id>/<trade_id>/<uuid>.webp
-- Files are only ever served through short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('trade-screenshots', 'trade-screenshots', false, 15728640, array['image/png', 'image/jpeg', 'image/webp']),
  ('strategy-images', 'strategy-images', false, 15728640, array['image/png', 'image/jpeg', 'image/webp']),
  ('imports', 'imports', false, 209715200, array[
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff', 'image/x-emf', 'image/x-wmf'
  ]),
  ('backups', 'backups', false, 1073741824, array['application/zip', 'application/json'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "tj storage: owner can read"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('trade-screenshots', 'strategy-images', 'imports', 'backups')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "tj storage: owner can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('trade-screenshots', 'strategy-images', 'imports', 'backups')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "tj storage: owner can update"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('trade-screenshots', 'strategy-images', 'imports', 'backups')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('trade-screenshots', 'strategy-images', 'imports', 'backups')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "tj storage: owner can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('trade-screenshots', 'strategy-images', 'imports', 'backups')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
