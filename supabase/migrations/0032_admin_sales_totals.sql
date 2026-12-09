-- Account > Sales totals: memberships and $150 orders for each week (Wednesday to Tuesday) the
-- team has logged sales, for the admin view of weekly and to-date totals. Admins only. Accounts
-- kept off the Leaderboard (the store reviewers' sign-in) aren't counted.
create or replace function public.admin_sales_totals()
returns table (week_start date, memberships int, orders int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return query
    select public.week_start(s.sale_date),
           (count(*) filter (where s.kind = 'membership'))::int,
           (count(*) filter (where s.kind = 'order'))::int
    from public.sales s
    join public.profiles p on p.id = s.user_id
    where not p.hide_from_leaderboard
    group by 1
    order by 1;
end;
$$;
revoke all on function public.admin_sales_totals() from public, anon;
grant execute on function public.admin_sales_totals() to authenticated;
