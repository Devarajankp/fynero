-- =====================================================================
--  Fynero — daily push reminders (OPTIONAL — do this after the app works)
--  Run AFTER you deployed the "notify" Edge Function (see docs/SELF_HOSTING.md, step 9).
--
--  1) Replace YOUR-PROJECT-REF  (the part before .supabase.co in your Project URL)
--  2) Replace YOUR-CRON-SECRET  (any long random text; the SAME text you saved as the CRON_SECRET secret)
--  3) Run it in SQL Editor.
--
--  The job wakes up every 15 minutes ('*/15 * * * *'). The notify function then sends each person's
--  reminders once a day, within 15 minutes after the time they chose in Settings → Reminders
--  (09:00 in their own time zone until they change it).
--
--  Already have the old once-a-day job? Do NOT run this whole file again. Just run:
--    select cron.alter_job((select jobid from cron.job where jobname = 'neocard-daily-reminders'), schedule := '*/15 * * * *');
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'neocard-daily-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url     := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'YOUR-CRON-SECRET'),
    body    := '{}'::jsonb
  );
  $$
);

-- To stop the reminders later:  select cron.unschedule('neocard-daily-reminders');
-- To see if it ran:             select * from cron.job_run_details order by start_time desc limit 5;
