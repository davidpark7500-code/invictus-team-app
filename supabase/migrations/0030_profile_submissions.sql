-- 0030: editors can send profile changes (names, pin, bio, photos) for an admin to approve,
-- like events and resources (0026). Approving copies only those fields into team_profiles.

alter table public.content_submissions drop constraint if exists content_submissions_kind_check;
alter table public.content_submissions add constraint content_submissions_kind_check
  check (kind in ('event', 'resource', 'profile'));

-- Editors upload photos when they send a change; the profile only shows them once it's approved.
drop policy if exists team_photos_editor_insert on storage.objects;
create policy team_photos_editor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'team-photos' and public.is_editor());

create or replace function public.approve_submission(p_id uuid) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  s public.content_submissions;
  tbl text;
  allowed text[];
  cols text;
  new_id uuid;
begin
  if not public.is_admin() then raise exception 'Only admins can approve.'; end if;
  select * into s from public.content_submissions where id = p_id for update;
  if s.id is null then raise exception 'Not found.'; end if;
  if s.status <> 'pending' then raise exception 'Already %.', s.status; end if;

  if s.kind = 'event' then
    tbl := 'events';
    allowed := array['title', 'type', 'event_date', 'starts_at', 'ends_at', 'venue', 'city', 'is_virtual',
                     'registration_url', 'recording_url', 'description', 'published'];
  elsif s.kind = 'profile' then
    -- Editors change existing profiles only; adding a person stays with the admins.
    if s.target_id is null then raise exception 'Profile changes need a profile.'; end if;
    tbl := 'team_profiles';
    allowed := array['first_names', 'last_name', 'pin', 'founders', 'qualifying', 'bio', 'photos', 'photo_url'];
  else
    tbl := 'resources';
    allowed := array['title', 'section', 'kind', 'summary', 'url', 'storage_path', 'speaker', 'published', 'sort_order'];
  end if;

  select string_agg(quote_ident(k), ', ') into cols
    from jsonb_object_keys(s.data) k where k = any (allowed);
  if cols is null then raise exception 'Nothing to change.'; end if;

  if s.target_id is null then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) returning id',
                   tbl, cols, cols, tbl)
      using s.data into new_id;
  else
    execute format('update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = $2 returning id',
                   tbl, cols, cols, tbl)
      using s.data, s.target_id into new_id;
    if new_id is null then raise exception 'That item no longer exists.'; end if;
  end if;

  update public.content_submissions
     set status = 'approved', decided_by = auth.uid(), decided_at = now(), target_id = new_id
   where id = p_id;
  return new_id;
end;
$$;
revoke all on function public.approve_submission(uuid) from public, anon;
grant execute on function public.approve_submission(uuid) to authenticated;
