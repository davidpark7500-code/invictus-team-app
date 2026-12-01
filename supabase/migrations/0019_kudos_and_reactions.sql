-- Kudos on sales (Pulse live activity) and hearts on Invictus Culture posts.
-- One per person per sale / post: tapping again takes it back.

-- ---------------------------------------------------------------- kudos on sales
create table if not exists public.sale_kudos (
  sale_id    uuid not null references public.sales (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sale_id, user_id)
);
comment on table public.sale_kudos is 'A teammate''s kudos on a sale. The seller gets one push per burst of kudos.';
alter table public.sale_kudos enable row level security;

create policy "kudos: team reads" on public.sale_kudos for select to authenticated
  using (public.is_team_member());
-- You give kudos as yourself, and not to your own sale.
create policy "kudos: give" on public.sale_kudos for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_team_member()
    and not exists (select 1 from public.sales s where s.id = sale_id and s.user_id = auth.uid())
  );
create policy "kudos: take back your own" on public.sale_kudos for delete to authenticated
  using (user_id = auth.uid());
grant select, insert, delete on public.sale_kudos to authenticated;

-- Live updates for the feed's kudos counts.
alter publication supabase_realtime add table public.sale_kudos;

-- Push the seller, at most once every few minutes per sale (see notify-kudos).
alter table public.sales add column if not exists kudos_notified_at timestamptz;
alter table public.profiles add column if not exists notify_kudos boolean not null default true;

create or replace function private.on_new_kudos() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform private.call_function('notify-kudos', jsonb_build_object('sale_id', new.sale_id));
  return new;
end;
$$;
drop trigger if exists sale_kudos_notify on public.sale_kudos;
create trigger sale_kudos_notify after insert on public.sale_kudos
  for each row execute function private.on_new_kudos();

-- ---------------------------------------------------------------- hearts on culture posts
create table if not exists public.culture_reactions (
  item_id    uuid not null references public.culture_items (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
comment on table public.culture_reactions is 'A heart on an Invictus Culture photo or video.';
alter table public.culture_reactions enable row level security;

create policy "reactions: team reads" on public.culture_reactions for select to authenticated
  using (public.is_team_member());
create policy "reactions: give" on public.culture_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_team_member());
create policy "reactions: take back your own" on public.culture_reactions for delete to authenticated
  using (user_id = auth.uid());
grant select, insert, delete on public.culture_reactions to authenticated;
