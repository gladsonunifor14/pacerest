-- Onboarding guiado: conclusão do tour e explicações de métricas já vistas (por usuário).
alter table public.profiles
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists seen_tips text[] not null default '{}';

alter table public.profiles
  add constraint profiles_seen_tips_len check (cardinality(seen_tips) <= 100);

grant update (onboarding_completed_at, seen_tips) on public.profiles to authenticated;
