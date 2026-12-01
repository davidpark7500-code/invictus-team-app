-- Accounts that aren't team members (Apple's App Review sign-in, for one) stay off the
-- Leaderboard. Admins set profiles.hide_from_leaderboard in the dashboard; nothing in the app
-- changes, because both board functions filter on it.

alter table public.profiles add column if not exists hide_from_leaderboard boolean not null default false;

create or replace function public.leaderboard(p_week date)
 returns table(user_id uuid, full_name text, memberships integer, orders integer, total integer, points integer, photo_url text)
 language sql stable set search_path to 'public' as $$
  with b as (select public.week_start(p_week) as s)
  select p.id, p.full_name,
         (count(s.id) filter (where s.kind = 'membership'))::int,
         (count(s.id) filter (where s.kind = 'order'))::int,
         count(s.id)::int,
         ((count(s.id) filter (where s.kind = 'membership')) + 2 * (count(s.id) filter (where s.kind = 'order')))::int,
         p.photo_url
  from public.profiles p
  cross join b
  left join public.sales s on s.user_id = p.id and s.sale_date >= b.s and s.sale_date < b.s + 7
  where not p.hide_from_leaderboard
  group by p.id, p.full_name, p.photo_url
$$;

create or replace function public.leaderboard_all_time()
 returns table(user_id uuid, full_name text, memberships integer, orders integer, total integer, points integer, photo_url text)
 language sql stable set search_path to 'public' as $$
  select p.id, p.full_name,
         (count(s.id) filter (where s.kind = 'membership'))::int,
         (count(s.id) filter (where s.kind = 'order'))::int,
         count(s.id)::int,
         ((count(s.id) filter (where s.kind = 'membership')) + 2 * (count(s.id) filter (where s.kind = 'order')))::int,
         p.photo_url
  from public.profiles p
  left join public.sales s on s.user_id = p.id
  where not p.hide_from_leaderboard
  group by p.id, p.full_name, p.photo_url
$$;
