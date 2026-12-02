-- 0022: a personal weekly recap notification, Wednesday 9am Central, right after a board week
-- (Wednesday to Tuesday) closes: "You finished #4 with 3 memberships and 1 order. 2 points
-- behind Sam for #3." Sent by the weekly-recap Edge Function; people turn it off under
-- Account > Notifications (profiles.notify_recap).

alter table public.profiles add column if not exists notify_recap boolean not null default true;

-- One recap per week, even if the schedule or a retry calls the function twice.
create table if not exists private.weekly_recaps (
  week_start date primary key,
  sent_at    timestamptz not null default now()
);

create or replace function public.claim_weekly_recap(p_week date) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into private.weekly_recaps (week_start) values (p_week) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.claim_weekly_recap(date) from public, anon, authenticated;
grant execute on function public.claim_weekly_recap(date) to service_role;

-- Wednesdays 15:00 UTC = 9am Central in winter (10am in summer).
select cron.unschedule('weekly-recap') where exists (select 1 from cron.job where jobname = 'weekly-recap');
select cron.schedule('weekly-recap', '0 15 * * 3', $$ select private.call_function('weekly-recap', '{}'::jsonb) $$);
