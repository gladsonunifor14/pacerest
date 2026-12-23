-- Código de acesso do widget do iPhone (Scriptable): só leitura do resumo do dia, um por usuário.
-- Guardamos apenas o SHA-256 do código. Sem policies: só a Edge Function (service_role) acessa.
create table public.widget_tokens (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon, authenticated;
