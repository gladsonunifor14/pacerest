# Configuração do painel Supabase — projeto PaceRest

Projeto: `pwasafhkurqlenbyrcmd` (região sa-east-1). Ambiente atual: **local** (`http://localhost:5173`).

## 1. URLs de autenticação
Painel → Authentication → URL Configuration
(https://supabase.com/dashboard/project/pwasafhkurqlenbyrcmd/auth/url-configuration)

- **Site URL:** `http://localhost:5173`
- **Redirect URLs → Add URL:** `http://localhost:5173/auth/callback`

Quando houver domínio de produção: troque a Site URL pelo domínio e adicione `https://SEU-DOMINIO/auth/callback`
(mantenha a de localhost para desenvolvimento).

## 2. Modelos de e-mail (código + link)
Painel → Authentication → Emails → Templates
(https://supabase.com/dashboard/project/pwasafhkurqlenbyrcmd/auth/templates)

| Modelo | Assunto | Corpo (colar o HTML inteiro) |
|---|---|---|
| **Confirm signup** (1º cadastro) | `Ative sua conta PaceRest` | `supabase/templates/confirm_signup.html` |
| **Magic link** (logins seguintes) | `Seu código de acesso PaceRest` | `supabase/templates/magic_link.html` |

O link usa `token_hash`, então funciona mesmo se o e-mail for aberto em outro navegador/aparelho.

## 3. SMTP próprio (Resend)
1. Resend → API Keys → **Create API Key**
   (https://resend.com/api-keys): nome `pacerest-supabase-smtp`, permissão **Sending access**, domínio **360cash.tech**. Copie a chave (aparece uma vez).
2. Painel Supabase → Authentication → Emails → **SMTP Settings** → Enable custom SMTP:
   - Sender email: `acesso@360cash.tech`
   - Sender name: `PaceRest`
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: *a API key do passo 1*
   - Minimum interval between emails: `60` s
3. Authentication → Rate Limits: ajuste "Rate limit for sending emails" (ex.: 100/h).

Observação: o remetente é de outro domínio (360cash.tech). Para a marca PaceRest, depois verifique um domínio próprio no Resend e troque o Sender email.

## Teste
```bash
npm install && npm run dev
```
Abra http://localhost:5173/cadastro, crie a conta com seu e-mail e confira: chega o e-mail com o código de 6 dígitos e o botão; ambos devem levar ao Início.
