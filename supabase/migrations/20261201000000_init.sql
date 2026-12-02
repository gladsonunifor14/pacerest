-- PaceRest — schema inicial
-- Princípios: dados mínimos (LGPD), RLS em todas as tabelas, exclusão em cascata ao apagar a conta.

-- ───────────────────────── Perfis ─────────────────────────
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null check (char_length(full_name) between 2 and 120),
  phone_whatsapp text not null check (phone_whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  theme         text not null default 'system' check (theme in ('light', 'dark', 'system')),
  max_hr        smallint check (max_hr between 120 and 230),
  terms_accepted_at timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ───────────────────────── Atividades ─────────────────────────
create table public.activities (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,
  source          text not null check (source in ('garmin_api', 'garmin_csv', 'garmin_json', 'manual')),
  external_id     text not null,
  start_time      timestamptz not null,
  sport           text not null,                       -- running, trail_running, treadmill_running, cycling, ...
  distance_m      real check (distance_m >= 0),
  duration_s      real check (duration_s >= 0),
  avg_hr          smallint check (avg_hr between 30 and 250),
  max_hr          smallint check (max_hr between 30 and 250),
  elevation_gain_m real,
  aerobic_te      real check (aerobic_te between 0 and 5),
  anaerobic_te    real check (anaerobic_te between 0 and 5),
  training_load   real check (training_load >= 0),
  vo2max          real check (vo2max between 10 and 100),
  hr_zone_s       real[] check (hr_zone_s is null or cardinality(hr_zone_s) = 5),  -- segundos em Z1..Z5
  created_at      timestamptz not null default now(),
  unique (user_id, external_id)
);
create index activities_user_start_idx on public.activities (user_id, start_time desc);

-- ───────────────────────── Métricas diárias (wellness) ─────────────────────────
create table public.daily_metrics (
  user_id            uuid not null references auth.users (id) on delete cascade,
  day                date not null,
  vo2max             real check (vo2max between 10 and 100),
  hrv_night_ms       real check (hrv_night_ms between 5 and 300),
  resting_hr         smallint check (resting_hr between 25 and 130),
  sleep_seconds      integer check (sleep_seconds between 0 and 86400),
  deep_sleep_seconds integer,
  rem_sleep_seconds  integer,
  light_sleep_seconds integer,
  awake_seconds      integer,
  sleep_score        smallint check (sleep_score between 0 and 100),
  spo2_avg           real check (spo2_avg between 50 and 100),
  respiration_avg    real check (respiration_avg between 4 and 60),
  stress_avg         smallint check (stress_avg between 0 and 100),
  body_battery_high  smallint check (body_battery_high between 0 and 100),
  body_battery_low   smallint check (body_battery_low between 0 and 100),
  source             text not null default 'import',
  updated_at         timestamptz not null default now(),
  primary key (user_id, day)
);

-- ───────────────────────── Integração Garmin (API) ─────────────────────────
-- Tokens ficam inacessíveis ao cliente: sem policies => só service_role (Edge Functions) lê/escreve.
create table public.garmin_connections (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  garmin_user_id   text unique,
  access_token     text,
  refresh_token    text,
  expires_at       timestamptz,
  status           text not null default 'pending' check (status in ('pending', 'connected', 'revoked', 'error')),
  pkce_verifier    text,
  oauth_state      text,
  updated_at       timestamptz not null default now()
);

-- Visão segura (sem tokens) para o app mostrar o status da conexão
create view public.garmin_connection_status with (security_invoker = true) as
  select user_id, status, updated_at from public.garmin_connections;

-- ───────────────────────── Log de importações ─────────────────────────
create table public.imports (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  file_name    text not null check (char_length(file_name) <= 255),
  kind         text not null,
  rows_ok      integer not null default 0,
  rows_skipped integer not null default 0,
  created_at   timestamptz not null default now()
);
create index imports_user_idx on public.imports (user_id, created_at desc);

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles          enable row level security;
alter table public.activities        enable row level security;
alter table public.daily_metrics     enable row level security;
alter table public.garmin_connections enable row level security;
alter table public.imports           enable row level security;

create policy "own profile: select" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "own activities: all" on public.activities for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own daily: all" on public.daily_metrics for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own imports: all" on public.imports for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Usuário só pode VER o status da própria conexão (via view security_invoker); tokens nunca saem.
create policy "own garmin: select" on public.garmin_connections for select to authenticated
  using ((select auth.uid()) = user_id);
revoke select on public.garmin_connections from authenticated, anon;
grant select (user_id, status, updated_at) on public.garmin_connections to authenticated;
grant select on public.garmin_connection_status to authenticated;

-- Colunas que o usuário pode alterar no próprio perfil (evita mass-assignment de id/terms/created_at)
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone_whatsapp, theme, max_hr, updated_at) on public.profiles to authenticated;

-- ───────────────────────── Triggers ─────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone_whatsapp)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'phone_whatsapp', ''), '+0000000000')
  );
  return new;
end;
$$;
-- '+0000000000' não passa no check do telefone: força o cadastro a enviar um número válido.
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger daily_touch before update on public.daily_metrics
  for each row execute function public.touch_updated_at();

-- ───────────────────────── Exclusão de conta (LGPD art. 18, VI) ─────────────────────────
-- Remove o usuário de auth.users; todas as tabelas acima caem em cascata.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
