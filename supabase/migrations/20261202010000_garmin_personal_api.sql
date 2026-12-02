-- Garmin Connect Personal API (uso pessoal).
-- A chave pessoal fica cifrada no Supabase Vault; só a Edge Function (service_role) a lê.

-- Quem pode usar a integração (termos da Garmin: Personal API é para os próprios dados,
-- não para apps que atendem vários usuários). Sem policies: invisível para o cliente.
create table public.garmin_personal_access (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table public.garmin_personal_access enable row level security;

create table public.garmin_personal_connections (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  vault_secret_id   uuid not null,
  key_expires_on    date,
  status            text not null default 'connected' check (status in ('connected', 'error', 'expired')),
  last_sync_at      timestamptz,
  last_sync_summary jsonb,
  last_error        text check (last_error is null or char_length(last_error) <= 64),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table public.garmin_personal_connections enable row level security;
create policy "own garmin personal: select" on public.garmin_personal_connections
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.garmin_personal_connections from anon, authenticated;
grant select (user_id, key_expires_on, status, last_sync_at, last_sync_summary, last_error, created_at, updated_at)
  on public.garmin_personal_connections to authenticated;

-- ── Vault: guardar / ler / apagar a chave (somente service_role)
create or replace function public.garmin_personal_save_key(p_user uuid, p_key text, p_expires date)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select vault_secret_id into sid from public.garmin_personal_connections where user_id = p_user;
  if sid is null then
    sid := vault.create_secret(p_key, 'garmin_personal_' || p_user::text, 'Garmin Personal API key');
  else
    perform vault.update_secret(sid, p_key);
  end if;
  insert into public.garmin_personal_connections (user_id, vault_secret_id, key_expires_on, status, last_error)
  values (p_user, sid, p_expires, 'connected', null)
  on conflict (user_id) do update
    set vault_secret_id = excluded.vault_secret_id, key_expires_on = excluded.key_expires_on,
        status = 'connected', last_error = null, updated_at = now();
end; $$;

create or replace function public.garmin_personal_get_key(p_user uuid)
returns text language sql security definer set search_path = '' stable as $$
  select s.decrypted_secret from vault.decrypted_secrets s
  join public.garmin_personal_connections c on c.vault_secret_id = s.id
  where c.user_id = p_user;
$$;

create or replace function public.garmin_personal_delete(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select vault_secret_id into sid from public.garmin_personal_connections where user_id = p_user;
  delete from public.garmin_personal_connections where user_id = p_user;
  if sid is not null then delete from vault.secrets where id = sid; end if;
end; $$;

-- Exclusão de conta: apagar também a chave do Vault (o cascade só remove a linha de conexão)
create or replace function public.garmin_personal_cleanup_vault()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.vault_secret_id;
  return old;
end; $$;
create trigger garmin_personal_connections_vault_cleanup
  after delete on public.garmin_personal_connections
  for each row execute function public.garmin_personal_cleanup_vault();

-- ── Remove atividades importadas por CSV que agora vieram pela API (mesmo início ± 2 min)
create or replace function public.garmin_dedupe_activities(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.activities f
  where f.user_id = p_user and f.source = 'garmin_csv'
    and exists (
      select 1 from public.activities a
      where a.user_id = p_user and a.source = 'garmin_api'
        and a.start_time between f.start_time - interval '2 minutes' and f.start_time + interval '2 minutes'
    );
  get diagnostics n = row_count;
  return n;
end; $$;

-- ── Segredo do agendamento (gerado aqui, guardado no Vault; a função compara)
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'garmin_cron_secret', 'Autentica a chamada diária do pg_cron à função garmin-personal'
) where not exists (select 1 from vault.secrets where name = 'garmin_cron_secret');

create or replace function public.garmin_cron_secret_matches(p_secret text)
returns boolean language sql security definer set search_path = '' stable as $$
  select coalesce(length(p_secret) >= 32 and p_secret = (select decrypted_secret from vault.decrypted_secrets where name = 'garmin_cron_secret'), false);
$$;

revoke all on function public.garmin_personal_save_key(uuid, text, date) from public, anon, authenticated;
revoke all on function public.garmin_personal_get_key(uuid) from public, anon, authenticated;
revoke all on function public.garmin_personal_delete(uuid) from public, anon, authenticated;
revoke all on function public.garmin_personal_cleanup_vault() from public, anon, authenticated;
revoke all on function public.garmin_dedupe_activities(uuid) from public, anon, authenticated;
revoke all on function public.garmin_cron_secret_matches(text) from public, anon, authenticated;
grant execute on function public.garmin_personal_save_key(uuid, text, date) to service_role;
grant execute on function public.garmin_personal_get_key(uuid) to service_role;
grant execute on function public.garmin_personal_delete(uuid) to service_role;
grant execute on function public.garmin_dedupe_activities(uuid) to service_role;
grant execute on function public.garmin_cron_secret_matches(text) to service_role;

-- ── Sincronização diária às 06:17 (horário de Brasília) = 09:17 UTC
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

select cron.schedule(
  'garmin-personal-daily-sync',
  '17 9 * * *',
  $cron$
  select net.http_post(
    url := 'https://pwasafhkurqlenbyrcmd.supabase.co/functions/v1/garmin-personal',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'garmin_cron_secret')
    ),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
