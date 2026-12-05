-- Remove o onboarding guiado (revertido): colunas de progresso do tour no perfil.
revoke update (onboarding_completed_at, seen_tips) on public.profiles from authenticated;
alter table public.profiles
  drop constraint if exists profiles_seen_tips_len,
  drop column if exists onboarding_completed_at,
  drop column if exists seen_tips;
