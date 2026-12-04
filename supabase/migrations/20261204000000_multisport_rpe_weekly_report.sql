-- Multiesporte com carga por esforço percebido (RPE × duração) e relatório semanal por e-mail.

-- ── RPE por atividade (escala 1–10 do relógio Garmin / CR10)
alter table public.activities
  add column rpe smallint check (rpe between 1 and 10),
  add column rpe_source text check (rpe_source in ('garmin', 'manual'));

-- Reconsulta o detalhe das atividades da Garmin para importar o RPE registrado no relógio
-- (a sincronização busca ~1 detalhe/s, dentro de 60 s por execução, das mais recentes às antigas).
update public.activities set garmin_detail_at = null where source = 'garmin_api' and rpe is null;

-- ── Preferência do relatório semanal (opt-in; padrão desligado)
alter table public.profiles add column report_email boolean not null default false;
grant update (report_email) on public.profiles to authenticated;

-- ── Registro de envios: garante no máximo um envio por usuário/semana/canal
create table public.weekly_reports (
  user_id    uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  channel    text not null check (channel in ('email', 'whatsapp')),
  status     text not null check (status in ('sending', 'sent', 'failed', 'skipped')),
  error      text check (error is null or char_length(error) <= 160),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  primary key (user_id, week_start, channel)
);
alter table public.weekly_reports enable row level security;
create policy "own weekly reports: select" on public.weekly_reports for select to authenticated
  using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.weekly_reports from anon, authenticated;

-- Limite do botão "enviar teste" (consultado só pela Edge Function)
create table public.weekly_report_tests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index weekly_report_tests_user_idx on public.weekly_report_tests (user_id, created_at desc);
alter table public.weekly_report_tests enable row level security;

-- ── Segredo do agendamento do relatório (gerado aqui, guardado no Vault)
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'report_cron_secret', 'Autentica a chamada semanal do pg_cron à função weekly-report'
) where not exists (select 1 from vault.secrets where name = 'report_cron_secret');

create or replace function public.report_cron_secret_matches(p_secret text)
returns boolean language sql security definer set search_path = '' stable as $$
  select coalesce(length(p_secret) >= 32 and p_secret = (select decrypted_secret from vault.decrypted_secrets where name = 'report_cron_secret'), false);
$$;
revoke all on function public.report_cron_secret_matches(text) from public, anon, authenticated;
grant execute on function public.report_cron_secret_matches(text) to service_role;

-- ── Toda segunda às 07:00 de Brasília (10:00 UTC; o Brasil não tem horário de verão desde 2019)
select cron.schedule(
  'weekly-report-email',
  '0 10 * * 1',
  $cron$
  select net.http_post(
    url := 'https://pwasafhkurqlenbyrcmd.supabase.co/functions/v1/weekly-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'report_cron_secret')
    ),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
