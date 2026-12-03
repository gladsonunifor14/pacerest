-- Marca quando o detalhe da atividade foi consultado na Garmin Personal API
-- (fonte da carga de treino oficial), para não consultar de novo atividades sem carga.
alter table public.activities add column garmin_detail_at timestamptz;
create index activities_detail_pending_idx on public.activities (user_id, start_time desc)
  where source = 'garmin_api' and garmin_detail_at is null;
