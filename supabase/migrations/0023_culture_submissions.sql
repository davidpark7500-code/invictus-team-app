-- 0023: members send photos to Invictus Culture; an admin approves each before the team sees it.
-- A member's photo arrives as an unpublished, pending row (files under submissions/<their id>/
-- in the "culture" bucket). Admins see a "Waiting for review" list on the Culture screen and
-- get a notification (notify-content); Approve publishes it, Delete removes row and file.

alter table public.culture_items add column if not exists pending boolean not null default false;

-- Members: photos only, always pending and unpublished, always credited to themselves.
drop policy if exists culture_member_submit on public.culture_items;
create policy culture_member_submit on public.culture_items for insert to authenticated
  with check (
    public.is_team_member()
    and created_by = (select auth.uid())
    and kind = 'photo'
    and pending
    and not published
  );

drop policy if exists culture_files_member_insert on storage.objects;
create policy culture_files_member_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'culture'
    and (storage.foldername(name))[1] = 'submissions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_team_member()
  );

-- Tell the admins when something is waiting.
create or replace function private.on_culture_submission() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.pending then
    perform private.call_function('notify-content', jsonb_build_object('table', 'culture_items', 'id', new.id));
  end if;
  return new;
end;
$$;
drop trigger if exists on_culture_submission on public.culture_items;
create trigger on_culture_submission after insert on public.culture_items
  for each row execute function private.on_culture_submission();
