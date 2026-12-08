-- Libera a integração Garmin Personal API para todos os usuários do app
-- (cada pessoa conecta a própria chave da Garmin, com os próprios dados).

-- usuários já cadastrados
insert into public.garmin_personal_access (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- novos cadastros
create or replace function public.grant_garmin_personal_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.garmin_personal_access (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.grant_garmin_personal_access() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_garmin_access on auth.users;
create trigger on_auth_user_created_garmin_access
  after insert on auth.users
  for each row execute function public.grant_garmin_personal_access();
