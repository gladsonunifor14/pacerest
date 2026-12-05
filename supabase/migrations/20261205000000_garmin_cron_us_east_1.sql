-- A Garmin só emite o token da Personal API para pedidos vindos de us-east-1 (outras regiões recebem 500).
-- A sincronização diária passa a forçar a execução da Edge Function na Virgínia.
select cron.unschedule('garmin-personal-daily-sync');
select cron.schedule(
  'garmin-personal-daily-sync',
  '17 9 * * *',
  $cron$
  select net.http_post(
    url := 'https://pwasafhkurqlenbyrcmd.supabase.co/functions/v1/garmin-personal?forceFunctionRegion=us-east-1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-region', 'us-east-1',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'garmin_cron_secret')
    ),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
