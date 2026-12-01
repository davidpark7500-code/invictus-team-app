-- Invictus Culture: photos and videos from team events, opened from Home's team photo.
-- Everyone signed in sees published items; only admins add, change or remove them (from the app).
create table if not exists public.culture_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('photo', 'video')),
  -- Public address of the photo or video: a file in the "culture" bucket, or a Dropbox link.
  url text not null,
  -- Still picture for a video's tile (optional; a play cover shows without one).
  thumb_url text,
  -- Files this item owns in the "culture" bucket, removed with it.
  storage_paths text[] not null default '{}',
  -- The event or moment it belongs to, e.g. "Spring Leadership 2026". Groups the gallery.
  album text not null default 'Team moments',
  caption text not null default '',
  width int,
  height int,
  taken_on date,
  published boolean not null default true,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists culture_items_order on public.culture_items (taken_on desc nulls last, created_at desc);

alter table public.culture_items enable row level security;

create policy culture_read on public.culture_items for select to authenticated
  using (published or public.is_admin());
create policy culture_admin_insert on public.culture_items for insert to authenticated
  with check (public.is_admin());
create policy culture_admin_update on public.culture_items for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy culture_admin_delete on public.culture_items for delete to authenticated
  using (public.is_admin());

grant select, insert, update, delete on public.culture_items to authenticated;

-- Files. Public (like team-photos), so phones can stream and cache them without a token.
-- 500 MB per file leaves room for phone videos; photos are shrunk before upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('culture', 'culture', true, 524288000,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'])
on conflict (id) do update
  set public = true, file_size_limit = 524288000,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'];

create policy culture_files_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'culture' and public.is_admin());
create policy culture_files_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'culture' and public.is_admin()) with check (bucket_id = 'culture' and public.is_admin());
create policy culture_files_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'culture' and public.is_admin());
create policy culture_files_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'culture' and public.is_admin());
