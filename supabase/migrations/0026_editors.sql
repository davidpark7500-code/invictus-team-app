-- 0026: editors, a second tier of admin. Editors use the same Add / Edit screens for events and
-- resources, but nothing they save goes live: it lands in content_submissions, an admin
-- approves (or turns down) each one, and only then is it written to events / resources.
-- Admins make someone an editor in the app (Account > Team access, admin_set_role).

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role = any (array['member', 'editor', 'admin']));

create or replace function public.is_editor() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('editor', 'admin'));
$$;

create table if not exists public.content_submissions (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('event', 'resource')),
  -- The event or resource being changed; null for a new one.
  target_id    uuid,
  -- The fields as the editor saved them (same shape the edit screens write).
  data         jsonb not null,
  title        text not null default '',
  submitted_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note         text,
  decided_by   uuid references public.profiles (id) on delete set null,
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists content_submissions_status_idx on public.content_submissions (status, created_at desc);

alter table public.content_submissions enable row level security;

drop policy if exists submissions_send on public.content_submissions;
create policy submissions_send on public.content_submissions for insert to authenticated
  with check (submitted_by = (select auth.uid()) and status = 'pending' and public.is_editor());

drop policy if exists submissions_read on public.content_submissions;
create policy submissions_read on public.content_submissions for select to authenticated
  using (submitted_by = (select auth.uid()) or public.is_admin());

-- Editors can withdraw their own while it's still pending.
drop policy if exists submissions_withdraw on public.content_submissions;
create policy submissions_withdraw on public.content_submissions for delete to authenticated
  using ((submitted_by = (select auth.uid()) and status = 'pending') or public.is_admin());

grant select, insert, delete on public.content_submissions to authenticated;

-- Editors can read unpublished events and resources (to edit drafts) and upload files for
-- resources (a PDF or picture goes up when they submit; it only shows once approved).
drop policy if exists "events: editors read" on public.events;
create policy "events: editors read" on public.events for select to authenticated using (public.is_editor());
drop policy if exists "resources: editors read" on public.resources;
create policy "resources: editors read" on public.resources for select to authenticated using (public.is_editor());
drop policy if exists resources_editor_insert on storage.objects;
create policy resources_editor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'resources' and public.is_editor());

/**
 * Admins: apply a submission to events / resources and mark it approved. Only the fields the
 * edit screens write are copied; id, slug and bookkeeping columns are never taken from it.
 */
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

create or replace function public.reject_submission(p_id uuid, p_note text default null) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can turn this down.'; end if;
  update public.content_submissions
     set status = 'rejected', note = nullif(btrim(coalesce(p_note, '')), ''), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending';
end;
$$;
revoke all on function public.reject_submission(uuid, text) from public, anon;
grant execute on function public.reject_submission(uuid, text) to authenticated;

/** Admins: make someone an editor, or a member again. Admin rights stay a dashboard change. */
create or replace function public.admin_set_role(p_user uuid, p_role text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can change roles.'; end if;
  if p_role not in ('member', 'editor') then raise exception 'Role must be member or editor.'; end if;
  if p_user = auth.uid() then raise exception 'You can''t change your own role.'; end if;
  update public.profiles set role = p_role where id = p_user and role <> 'admin';
end;
$$;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

-- Tell the admins when something is submitted, and the editor when it's decided.
create or replace function private.on_content_submission() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    perform private.call_function('notify-content', jsonb_build_object('table', 'content_submissions', 'id', new.id));
  end if;
  return new;
end;
$$;
drop trigger if exists on_content_submission on public.content_submissions;
create trigger on_content_submission after insert or update on public.content_submissions
  for each row execute function private.on_content_submission();
