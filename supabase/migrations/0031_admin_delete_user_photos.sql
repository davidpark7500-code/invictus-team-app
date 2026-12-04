-- 0031: admins delete someone's account from Account > App users (admin_remove_member, 0004).
-- Their profile photos live in avatars/<user id>/, which only the owner could delete; this lets
-- admins remove them too, so a deleted person's photo doesn't stay online.
drop policy if exists avatars_delete_admin on storage.objects;
create policy avatars_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_admin());
