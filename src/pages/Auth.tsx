import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import type { EmailOtpType } from '@supabase/supabase-js';
import { Brand } from '../components/ui';
import { useAuth } from '../lib/auth';
import { authErrorMessage, isSupabaseConfigured, supabase, whatsappOtpEnabled } from '../lib/supabase';

const redirectTo = () => `${location.origin}/auth/callback`;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Normaliza o celular para E.164. Sem DDI, assume Brasil (+55). */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`; // DDD + número
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return `+${digits}`;
  return null;
}

function maskBR(v: string) {
  if (v.trim().startsWith('+')) return v;
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
}

function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <div className="auth">
        <div style={{ display: 'flex', justifyContent: 'center' }}><Brand /></div>
        <p className="tagline">Suas métricas Garmin, transformadas em decisões de treino e descanso.</p>
        {children}
      </div>
    </div>
  );
}

function NotConfigured() {
  const { enterDemo } = useAuth();
  const nav = useNavigate();
  return (
    <div className="card">
      <p className="muted small" style={{ marginBottom: 12 }}>
        O Supabase ainda não foi configurado neste ambiente (defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>).
        Você pode explorar o app com dados de demonstração.
      </p>
      <button className="btn block" onClick={() => { enterDemo(); nav('/inicio'); }}>Ver demonstração</button>
    </div>
  );
}

export function SignupPage() {
  const nav = useNavigate();
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (session) return <Navigate to="/inicio" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const e164 = normalizePhone(phone);
    if (name.trim().length < 2) return setErr('Informe seu nome.');
    if (!EMAIL_RE.test(email.trim())) return setErr('Informe um e-mail válido.');
    if (!e164) return setErr('Informe um celular (WhatsApp) válido com DDD.');
    if (!accepted) return setErr('Aceite os Termos de Uso e a Política de Privacidade para continuar.');
    setBusy(true);
    const { error } = await supabase!.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true, emailRedirectTo: redirectTo(), data: { full_name: name.trim(), phone_whatsapp: e164 } },
    });
    setBusy(false);
    if (error) return setErr(authErrorMessage(error));
    nav(`/verificar?email=${encodeURIComponent(email.trim().toLowerCase())}`);
  }

  return (
    <AuthShell>
      {!isSupabaseConfigured ? <NotConfigured /> : (
        <form className="card" onSubmit={submit} noValidate>
          <h2 style={{ marginBottom: 14 }}>Criar conta</h2>
          {err && <div className="form-error" role="alert">{err}</div>}
          <div className="field">
            <label htmlFor="name">Nome</label>
            <input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
          </div>
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="phone">Celular (WhatsApp)</label>
            <input id="phone" className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="(85) 99999-9999" value={phone} onChange={(e) => setPhone(maskBR(e.target.value))} required />
          </div>
          <label className="check">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            <span>Li e aceito os <Link to="/termos" target="_blank">Termos de Uso</Link> e a <Link to="/privacidade" target="_blank">Política de Privacidade</Link>. Não pedimos CPF.</span>
          </label>
          <button className="btn block" disabled={busy}>{busy ? 'Enviando…' : 'Criar conta e receber código'}</button>
          <p className="tiny" style={{ marginTop: 10, textAlign: 'center' }}>Você receberá um código de acesso e um link de login por e-mail.</p>
        </form>
      )}
      <p className="auth-foot">Já tem conta? <Link to="/entrar">Entrar</Link></p>
    </AuthShell>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const { session, enterDemo } = useAuth();
  const [channel, setChannel] = useState<'email' | 'whatsapp'>('email');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (session) return <Navigate to="/inicio" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    let error;
    if (channel === 'email') {
      const email = value.trim().toLowerCase();
      if (!EMAIL_RE.test(email)) { setBusy(false); return setErr('Informe um e-mail válido.'); }
      ({ error } = await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo() } }));
      if (!error) nav(`/verificar?email=${encodeURIComponent(email)}`);
    } else {
      const phone = normalizePhone(value);
      if (!phone) { setBusy(false); return setErr('Informe um celular válido com DDD.'); }
      ({ error } = await supabase!.auth.signInWithOtp({ phone, options: { shouldCreateUser: false, channel: 'whatsapp' } }));
      if (!error) nav(`/verificar?phone=${encodeURIComponent(phone)}`);
    }
    setBusy(false);
    if (error) setErr(authErrorMessage(error));
  }

  return (
    <AuthShell>
      {!isSupabaseConfigured ? <NotConfigured /> : (
        <form className="card" onSubmit={submit} noValidate>
          <h2 style={{ marginBottom: 14 }}>Entrar</h2>
          {err && <div className="form-error" role="alert">{err}</div>}
          {whatsappOtpEnabled && (
            <div className="segment" role="group" aria-label="Receber código por" style={{ marginBottom: 14 }}>
              <button type="button" aria-pressed={channel === 'email'} onClick={() => { setChannel('email'); setValue(''); }}>E-mail</button>
              <button type="button" aria-pressed={channel === 'whatsapp'} onClick={() => { setChannel('whatsapp'); setValue(''); }}>WhatsApp</button>
            </div>
          )}
          <div className="field">
            <label htmlFor="id">{channel === 'email' ? 'E-mail' : 'Celular (WhatsApp)'}</label>
            {channel === 'email'
              ? <input id="id" className="input" type="email" inputMode="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} />
              : <input id="id" className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="(85) 99999-9999" value={value} onChange={(e) => setValue(maskBR(e.target.value))} />}
          </div>
          <button className="btn block" disabled={busy}>{busy ? 'Enviando…' : 'Receber código de acesso'}</button>
          <p className="tiny" style={{ marginTop: 10, textAlign: 'center' }}>Depois do primeiro acesso você continua conectado neste aparelho.</p>
        </form>
      )}
      <p className="auth-foot">Novo por aqui? <Link to="/cadastro">Criar conta</Link></p>
      {isSupabaseConfigured && <p className="auth-foot"><button className="btn link" onClick={() => { enterDemo(); nav('/inicio'); }}>Ver demonstração sem conta</button></p>}
    </AuthShell>
  );
}

export function VerifyPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const email = params.get('email');
  const phone = params.get('phone');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(60);
  const { session } = useAuth();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (session) return <Navigate to="/inicio" replace />;
  if (!email && !phone) return <Navigate to="/entrar" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const token = code.replace(/\D/g, '');
    if (token.length < 6) return setErr('Digite o código completo.');
    setBusy(true);
    const { error } = email
      ? await supabase!.auth.verifyOtp({ email, token, type: 'email' })
      : await supabase!.auth.verifyOtp({ phone: phone!, token, type: 'sms' });
    setBusy(false);
    if (error) return setErr(authErrorMessage(error));
    nav('/inicio', { replace: true });
  }

  async function resend() {
    setErr(null); setOk(null);
    const { error } = email
      ? await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo() } })
      : await supabase!.auth.signInWithOtp({ phone: phone!, options: { shouldCreateUser: false, channel: 'whatsapp' } });
    if (error) setErr(authErrorMessage(error)); else { setOk('Novo código enviado.'); setCooldown(60); }
  }

  return (
    <AuthShell>
      <form className="card" onSubmit={submit}>
        <h2 style={{ marginBottom: 6 }}>Digite o código</h2>
        <p className="muted small" style={{ marginBottom: 14 }}>
          Enviamos um código para <strong>{email ?? phone}</strong>{email ? '. Você também pode tocar no link do e-mail.' : ' pelo WhatsApp.'}
        </p>
        {err && <div className="form-error" role="alert">{err}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}
        <div className="field">
          <label htmlFor="code" className="sr-only">Código</label>
          <input id="code" className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </div>
        <button className="btn block" disabled={busy}>{busy ? 'Verificando…' : 'Entrar'}</button>
        <p className="auth-foot">
          {cooldown > 0 ? <span className="tiny">Reenviar em {cooldown}s</span> : <button type="button" className="btn link" onClick={resend}>Reenviar código</button>}
        </p>
      </form>
      <p className="auth-foot"><Link to="/entrar">Usar outro e-mail</Link></p>
    </AuthShell>
  );
}

/** Destino do link mágico. Aceita ?code= (PKCE, mesmo navegador) e ?token_hash=&type= (qualquer navegador). */
export function AuthCallbackPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!supabase) return;
    const code = params.get('code');
    const tokenHash = params.get('token_hash');
    const type = (params.get('type') ?? 'email') as EmailOtpType;
    const run = async () => {
      const { error } = tokenHash
        ? await supabase!.auth.verifyOtp({ token_hash: tokenHash, type })
        : code ? await supabase!.auth.exchangeCodeForSession(code) : { error: new Error('missing code') };
      if (error) setErr('Link inválido ou expirado. Entre novamente para receber um novo código.');
      else nav('/inicio', { replace: true });
    };
    void run();
  }, [params, nav]);
  return (
    <AuthShell>
      <div className="card" style={{ textAlign: 'center' }}>
        {err ? <><div className="form-error">{err}</div><Link to="/entrar" className="btn">Entrar</Link></> : <p className="muted">Conectando…</p>}
      </div>
    </AuthShell>
  );
}
