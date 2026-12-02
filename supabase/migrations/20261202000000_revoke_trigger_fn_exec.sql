-- Funções de trigger não devem ser chamáveis via /rest/v1/rpc (o trigger continua disparando normalmente).
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
