# PaceRest

App pessoal (PWA, mobile-first) que analisa suas métricas do Garmin — VO2máx, VFC, FC de repouso, carga de treino multiesporte, zonas, efeito de treino, sono e recuperação — para encontrar tendências e sugerir ajustes. **Sem feed, sem ranking, sem perfil público.**

Em produção: <https://pacerest.netlify.app> (deploy automático do Netlify a cada merge na `main`).

Stack: **Vite + React + TypeScript**, **Recharts**, **Supabase** (Auth OTP, Postgres com RLS, Vault, pg_cron, Edge Functions), **Resend** (e-mail).

## Funcionalidades

| Menu | O que mostra |
|---|---|
| **Início** | Cards de VO2máx, VFC noturna, FC de repouso e volume de 30 dias; resumo multiesporte (corrida, ciclismo, natação, musculação); recomendações de treino, pausas, descanso e sono |
| **Provas** | Previsão do VO2máx para 30 dias com intervalo de 95%; previsões de 5 km, 10 km, 15 km, meia e maratona com faixa provável e evolução nos últimos 30 dias |
| **Treino** | Evolução do ritmo (diária, mensal e anual); carga por esporte; esforço percebido (RPE) por treino; carga diária/aguda/crônica, monotonia e strain; picos de distância por corrida; relação aguda:crônica; zonas Z1–Z5 com referências polarizada e piramidal; efeito de treino aeróbico/anaeróbico |
| **Recovery** | Sono, VFC com faixa normal, FC de repouso, SpO2, respiração, estresse e Body Battery versus a sua linha de base de 60 dias; índice de recuperação × carga e veredito do descanso |
| **Perfil** | Conta, FC máx., tema claro/escuro/automático, Garmin Connect, relatório semanal, Termos e Privacidade (LGPD), sair, excluir conta |

Toda a análise está em `src/lib/analytics/` (funções puras, testadas em `src/lib/__tests__`). Sem login, o app abre em **modo demonstração** com dados sintéticos.

## Como os cálculos funcionam

Revisados em dez/2026 com base na literatura recente (detalhes e referências em [gladsonunifor14/pacerest#8](https://github.com/gladsonunifor14/pacerest/pull/8)).

| Cálculo | Método |
|---|---|
| **Carga da sessão** | RPE × minutos (session RPE de Foster), em UA, para todos os esportes. RPE vem do relógio (Garmin `directWorkoutRpe`) ou do app; sem RPE, é estimado pela reserva de FC — tabela de intensidade do ACSM ou, com ≥ 10 treinos com RPE, regressão calibrada com os seus dados |
| **Aguda / crônica** | Médias exponenciais de 7 e 28 dias; ACWR **desacoplado** (crônica de 7 dias atrás), mostrado como contexto da progressão, não como previsão de lesão |
| **Pico por corrida** | Corrida > 110% da mais longa dos 30 dias anteriores (Frandsen et al., BJSM 2025), com limite sugerido para o próximo longão |
| **Monotonia / strain** | Foster: média ÷ desvio da carga diária de 7 dias; strain = carga semanal × monotonia |
| **Zonas** | % da FCmáx; modelo de 3 zonas (leve < ~80%, moderada Z4, intensa Z5); distribuição polarizada ou piramidal são consideradas adequadas |
| **FC máxima** | A do perfil; senão percentil 98 da FC máxima das atividades dos últimos 12 meses |
| **VO2máx em 30 dias** | Tendência linear (60 dias) combinada com a regressão VO2máx × eficiência (velocidade/FC), ponderadas pelo R² e limitadas a ±1,5 ml/kg/min por mês |
| **Provas** | VDOT de Daniels a partir da média entre o VO2máx do relógio e o melhor esforço forte de 90 dias; correção de volume semanal na meia (até +4%) e maratona (até +8%); faixa de ±2 VDOT |
| **Recuperação** | VFC em escala logarítmica; FC de repouso só pontua com elevação ≥ 3 bpm, > 1 DP e por 2 dos últimos 3 dias; estresse pela escala da Garmin e pela sua base; SpO2 e fases do sono apenas informativos |

As previsões e recomendações são estimativas estatísticas e educativas e não substituem orientação médica ou de treinador.

## Integração Garmin

1. **Garmin Connect Personal API (ativa)** — cada usuário conecta a própria chave pessoal, sem aprovação da Garmin.
   - Em Perfil → *Garmin Connect*, cole a chave criada em [Personal API Key](https://connect.garmin.com/app/settings/personalApiToken) (sem colchetes, começando em `GCDC_`).
   - A Edge Function `garmin-personal` valida a chave, guarda-a cifrada no **Supabase Vault** e importa 1 ano de atividades, resumo diário (FC de repouso, estresse, Body Battery, respiração, SpO2), sono, VFC e VO2máx. O detalhe de cada atividade traz o RPE registrado no relógio (~1 consulta/s, até 60 s por execução; o restante segue nas próximas).
   - `pg_cron` sincroniza todo dia às 06:17 (Brasília); há também "Sincronizar agora".
   - **A função precisa rodar em `us-east-1`.** A Garmin responde HTTP 500 no endpoint de token para chaves válidas vindas de outras regiões (sa-east-1, us-east-2, us-west-1, ca-central-1, eu-west-1 — testado em 05/12/2026). O app chama a função com `region: FunctionRegion.UsEast1` e o cron envia `x-region: us-east-1`.
   - A Personal API não fornece a carga de treino oficial da Garmin; por isso a carga é calculada por RPE × duração.
   - Atividades importadas antes por arquivo são substituídas pelas da API (sem duplicar).
   - Liberada para todos os usuários: cada pessoa conecta a própria chave da Garmin, com os próprios dados. Todo cadastro novo entra em `garmin_personal_access` automaticamente (trigger em `auth.users`).
     Para bloquear uma conta: `delete from garmin_personal_access where user_id = '...';`
   - Endpoints e campos seguem a especificação OpenAPI oficial (Personal API 1.0.0, <https://developer.garmin.com/gc-developer-program/personal/swagger-docs/>).
2. **Importação de arquivos** (`/importar`), para qualquer usuário:
   - CSV de atividades do Garmin Connect (PT ou EN);
   - JSON do "Exportar seus dados" da Garmin (`*_summarizedActivities.json`, `*_sleepData.json`, `UDSFile_*.json`, `*healthStatusData*.json`, `MetricsMaxMetData*.json`);
   - CSV de métricas diárias no modelo do app.
   Reimportar é idempotente (upsert por `external_id` / dia).
3. **Garmin Connect Developer Program (não ativo)** — para conectar *qualquer* usuário via OAuth seria preciso aprovação da Garmin.
   O esboço está em `supabase/functions/garmin-auth` e `garmin-webhook` (não publicados).

## Relatório semanal por e-mail

- Opt-in em Perfil → *Relatório semanal* (desligado por padrão), com botão "Enviar teste agora" (3 por hora).
- Toda segunda às 07:00 (Brasília) o `pg_cron` chama a Edge Function `weekly-report`, que monta o resumo da semana anterior (treinos por esporte, carga, sono, VFC, FC de repouso, VO2máx, previsões e recomendações) com o mesmo motor de `src/lib/analytics` e envia pelo Resend.
- Envio idempotente por usuário/semana (`weekly_reports`). WhatsApp fica preparado (versão em texto) aguardando provedor.
- Como a função importa `src/lib/analytics`, **reimplante `weekly-report` sempre que os cálculos mudarem**.

## Widget do iPhone (Scriptable)

O iOS não permite que PWAs criem widgets; por isso usamos o app gratuito [Scriptable](https://scriptable.app). A pessoa copia o script (`public/widget/pacerest.js`) e gera um código em Perfil → *Widget do iPhone*.

- Tela de início: pequeno (prontidão), médio (prontidão + métricas) e grande (painel do dia). Tela bloqueada: circular, retangular e linha.
- Provas: com `provas` no campo *Parameter* do widget, os tamanhos pequeno, médio, retangular e linha mostram os tempos previstos (10 km em destaque) e a evolução em 30 dias.
- Carga: com `carga` no mesmo campo, esses tamanhos mostram a carga somada dos últimos 7 dias, a situação (estável, subindo rápido…) e o limite do próximo longão. O médio inclui as barras por dia.
- A Edge Function `widget` devolve só o resumo do dia (`src/lib/widget/summary.ts`), com o mesmo motor de análise do app. **Reimplante-a sempre que os cálculos mudarem.**
- O código (`prw_…`) é de leitura, um por usuário e cancelável. O banco guarda só o SHA-256 (`widget_tokens`); no iPhone ele fica no Keychain.

## Configuração

```bash
git clone https://github.com/gladsonunifor14/pacerest.git
cd pacerest
npm install
npm run dev        # abre em http://localhost:5173
```

`.env.development` / `.env.production` já apontam para o projeto Supabase do PaceRest (a chave publicável é pública por design; quem protege os dados é o RLS). Para usar outro projeto, crie um `.env.local` (tem prioridade). Sem variáveis, o app abre em modo demonstração.

### Supabase

```bash
supabase link --project-ref <ref>
supabase db push                                           # aplica supabase/migrations
supabase functions deploy garmin-personal --no-verify-jwt  # autentica JWT/cron internamente
supabase functions deploy weekly-report --no-verify-jwt
supabase functions deploy widget --no-verify-jwt
```

Segredos das Edge Functions: `RESEND_API_KEY` (envio do relatório). Os segredos do cron (`garmin_cron_secret`, `report_cron_secret`) e as chaves da Garmin ficam no Vault, criados pelas migrações/app.

No painel (passo a passo em `docs/supabase-painel.md`):
- **Authentication → URL Configuration**: Site URL = domínio do app; Redirect URLs = `https://seu-dominio/auth/callback`.
- **Authentication → Emails**: templates em `supabase/templates/` (enviam código **e** link; o link usa `token_hash`, então funciona mesmo se aberto em outro navegador).
- **SMTP próprio** (Resend) para produção — o SMTP padrão do Supabase tem limite baixo de envios.
- **WhatsApp (opcional)**: Auth → Providers → Phone → Twilio (canal WhatsApp) e `VITE_ENABLE_WHATSAPP_OTP=true`.

### Netlify

`netlify.toml` define o build (`npm run build`, pasta `dist`). `public/_redirects` faz o fallback da SPA e `public/_headers` aplica CSP, HSTS e demais cabeçalhos de segurança. Cada merge na `main` publica em produção; PRs geram deploy preview.

### Login persistente

A sessão fica em **cookies** (`@supabase/ssr`, `maxAge` de 400 dias, `SameSite=Lax`, `Secure`). O access token dura 1 h e é renovado automaticamente com refresh token rotativo — o usuário não precisa receber novos códigos enquanto usar o app.

## Segurança e LGPD

- RLS em todas as tabelas (`auth.uid() = user_id`); permissões de coluna impedem alterar `id`/`terms_accepted_at` do perfil.
- Chaves da Garmin Personal API no **Supabase Vault**; o cliente nunca as lê, e logs registram só status HTTP e região, nunca chave ou token.
- Funções `SECURITY DEFINER` restritas ao `service_role`; Edge Functions autenticam o JWT do usuário ou um segredo de cron.
- `delete_my_account()` apaga o usuário e todos os dados em cascata (inclusive a chave no Vault).
- Cabeçalhos de segurança (CSP sem `unsafe-inline` para scripts, HSTS, `frame-ancestors 'none'`…) em `public/_headers`.
- Coleta mínima: nome, e-mail e celular. Sem CPF. Operadores: Supabase, Netlify e Resend.

## Estrutura

```
src/
  pages/            Início, Provas, Treino, Recovery, Perfil, Importar, Auth, Termos/Privacidade
  components/       UI, cartões Garmin e relatório semanal, resumo multiesporte
  lib/analytics/    motor de análise (load, sport, training, recovery, vo2, race, home)
  lib/report/       relatório semanal (HTML + texto)
  lib/import/       importadores CSV/JSON
supabase/
  migrations/       schema, RLS, Vault, pg_cron
  functions/        garmin-personal, weekly-report, widget (+ esboços garmin-auth/garmin-webhook)
  templates/        e-mails de login
```

## Scripts

| | |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm test` | testes (Vitest) do motor de análise, relatório e importadores |
| `npm run build` | typecheck + build de produção em `dist/` |
