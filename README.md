# PaceRest

App pessoal (PWA, mobile-first) que analisa suas métricas do Garmin — VO2máx, VFC, FC de repouso, carga de treino, zonas, efeito de treino, sono e recuperação — para encontrar tendências e sugerir correções. **Sem feed, sem ranking, sem perfil público.**

Stack: **Vite + React + TypeScript**, **Recharts**, **Supabase** (Auth OTP, Postgres com RLS, Edge Functions).

## Funcionalidades

| Menu | O que mostra |
|---|---|
| **Início** | Cards de VO2máx, VFC noturna, FC de repouso e volume de 30 dias (com variação e sparkline) + recomendações de treino, pausas detectadas, descanso e sono |
| **Provas** | Previsão do VO2máx para 30 dias (tendência OLS + regressão VO2 × eficiência velocidade/FC, intervalo de 95%, correlações com ritmo e FC) e previsões de 5 km, 10 km, 15 km, meia e maratona (VDOT de Daniels) com evolução em tempo e % nos últimos 30 dias |
| **Treino** | Carga diária/aguda (EWMA 7d)/crônica (EWMA 28d), ACWR com faixas de risco e lista dos períodos de risco, saltos semanais > 30%, monotonia; zonas Z1–Z5 por mês, 30 dias, treinos leves, longos e alvo polarizado; efeito de treino aeróbico/anaeróbico com sugestões para subir o VO2máx; evolução de ritmo mensal (geral e aeróbio Z2) |
| **Recovery** | Sono (fases), VFC com faixa normal, FC de repouso, SpO2, respiração, estresse e Body Battery versus linha de base de 60 dias; índice de recuperação × carga aguda e veredito "descanso suficiente / no limite / insuficiente" |
| **Perfil** | Dados da conta (edição), FC máx., tema claro/escuro/automático, Termos e Privacidade (LGPD), sair, excluir conta |

Toda a análise está em `src/lib/analytics/` (funções puras, testadas em `src/lib/__tests__`).

## Integração Garmin

1. **Garmin Connect Personal API (ativa)** — integração pessoal do dono do app, sem aprovação da Garmin.
   - Em Perfil → *Garmin Connect*, cole a chave criada em [Personal API Key](https://connect.garmin.com/app/settings/personalApiToken).
   - A Edge Function `garmin-personal` valida a chave, guarda-a cifrada no **Supabase Vault** e importa 1 ano de atividades,
     resumo diário (FC de repouso, estresse, Body Battery, respiração, SpO2), sono, VFC e VO2máx.
   - `pg_cron` sincroniza todo dia às 06:17 (Brasília); há também "Sincronizar agora".
   - Atividades importadas antes por CSV são substituídas pelas da API (sem duplicar).
   - Pelos termos da Garmin, a Personal API é para os próprios dados: só contas em `garmin_personal_access` veem o recurso.
     Para liberar outra conta: `insert into garmin_personal_access (user_id) select id from auth.users where email = '...';`
   - Endpoints e campos seguem a especificação OpenAPI oficial (Personal API 1.0.0, https://developer.garmin.com/gc-developer-program/personal/swagger-docs/).
2. **Importação de arquivos** (`/importar`), para qualquer usuário:
   - CSV de atividades do Garmin Connect (PT ou EN);
   - JSON do "Exportar seus dados" da Garmin (`*_summarizedActivities.json`, `*_sleepData.json`, `UDSFile_*.json`, `*healthStatusData*.json`, `MetricsMaxMetData*.json`);
   - CSV de métricas diárias no modelo do app.
   Reimportar é idempotente (upsert por `external_id` / dia).
3. **Garmin Connect Developer Program (não ativo)** — para conectar *qualquer* usuário via OAuth seria preciso aprovação da Garmin.
   O esboço está em `supabase/functions/garmin-auth` e `garmin-webhook` (não publicados).

## Configuração

```bash
git clone https://github.com/gladsonunifor14/pacerest.git
cd pacerest
git checkout claude/fervent-archimedes-pas3ac
npm install
npm run dev        # abre em http://localhost:5173
```

`.env.development` / `.env.production` já apontam para o projeto Supabase do PaceRest (a chave publicável é pública por design; quem protege os dados é o RLS). Para usar outro projeto, crie um `.env.local` (tem prioridade). Sem variáveis, o app abre em **modo demonstração**.

### Supabase

```bash
supabase link --project-ref <ref>
supabase db push                      # aplica supabase/migrations
supabase functions deploy garmin-personal --no-verify-jwt   # autentica JWT/cron internamente
```

No painel:
- **Authentication → URL Configuration**: Site URL = domínio do app; Redirect URLs = `https://seu-dominio/auth/callback`.
- **Authentication → Emails → Magic Link**: use `supabase/templates/magic_link.html` (envia código **e** link; o link usa `token_hash`, então funciona mesmo se aberto em outro navegador).
- **SMTP próprio** (Resend, SES…) para produção — o SMTP padrão do Supabase tem limite baixo de envios.
- **WhatsApp (opcional)**: Auth → Providers → Phone → Twilio (canal WhatsApp) e `VITE_ENABLE_WHATSAPP_OTP=true`. Observação: para logar por WhatsApp o telefone precisa estar vinculado ao usuário do Auth; no cadastro o celular é guardado no perfil e o código padrão vai por e-mail.

### Login persistente

A sessão fica em **cookies** (`@supabase/ssr`, `maxAge` de 400 dias, `SameSite=Lax`, `Secure`). O access token dura 1 h e é renovado automaticamente com refresh token rotativo — o usuário não precisa receber novos códigos enquanto usar o app. Para cookies `HttpOnly` seria necessário um backend/SSR intermediando o Auth (evolução possível).

## Segurança e LGPD

- RLS em todas as tabelas (`auth.uid() = user_id`); permissões de coluna impedem alterar `id`/`terms_accepted_at` do perfil.
- Tokens Garmin em `garmin_connections` não são legíveis pelo cliente (só colunas `status/updated_at`); apenas Edge Functions com service role os acessam. Recomendado: mover para Supabase Vault em produção.
- Webhook autenticado por token secreto (comparação em tempo constante) e limite de tamanho.
- `delete_my_account()` (SECURITY DEFINER) apaga o usuário e todos os dados em cascata.
- Cabeçalhos de segurança (CSP sem `unsafe-inline` para scripts, HSTS, frame-ancestors none…) em `public/_headers` (Netlify/Cloudflare Pages).
- Coleta mínima: nome, e-mail e celular. Sem CPF.

## Scripts

| | |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm test` | testes (Vitest) do motor de análise e importadores |
| `npm run build` | typecheck + build de produção em `dist/` |

## Observação

As previsões e recomendações são estimativas estatísticas/educativas e não substituem orientação médica ou de treinador.
