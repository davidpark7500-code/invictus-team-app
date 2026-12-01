-- Keep the Leaderboard in step with Pulse Leaderboard while the team switches over:
-- every 5 minutes, call the sync-pulse Edge Function (copies new Pulse people, logins
-- and sales, one way). It does nothing until the OLD_SERVICE_ROLE_KEY secret is set.
--
-- To stop it once Pulse Leaderboard is retired:
--   select cron.unschedule('sync-pulse');

create extension if not exists pg_cron;

select cron.unschedule('sync-pulse') where exists (select 1 from cron.job where jobname = 'sync-pulse');
select cron.schedule('sync-pulse', '*/5 * * * *', $$ select private.call_function('sync-pulse', '{}'::jsonb) $$);
