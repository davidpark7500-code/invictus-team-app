-- 0024: Feedback and ideas from the team (Account > Feedback & ideas).
-- Anyone signed in sends one; they see their own, admins see all of them and mark them done.
-- The app adds which phone/browser and app version it came from, to help with bug reports.

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind        text not null default 'idea' check (kind in ('idea', 'problem', 'other')),
  message     text not null check (char_length(btrim(message)) between 1 and 4000),
  platform    text,
  app_version text,
  status      text not null default 'new' check (status in ('new', 'done')),
  created_at  timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;

drop policy if exists feedback_send on public.feedback;
create policy feedback_send on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new' and public.is_team_member());

drop policy if exists feedback_read on public.feedback;
create policy feedback_read on public.feedback for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists feedback_admin_update on public.feedback;
create policy feedback_admin_update on public.feedback for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists feedback_admin_delete on public.feedback;
create policy feedback_admin_delete on public.feedback for delete to authenticated
  using (public.is_admin());

grant select, insert, update, delete on public.feedback to authenticated;
