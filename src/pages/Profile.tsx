import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Card, PageHead } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { garminApiEnabled, supabase } from '../lib/supabase';
import { useTheme } from '../lib/theme';
import type { ThemePref } from '../lib/types';
import { normalizePhone } from './Auth';

const THEMES: { v: ThemePref; label: string }[] = [
  { v: 'light', label: 'Claro' },
  { v: 'dark', label: 'Escuro' },
  { v: 'system', label: 'Automático' },
];

const formatPhone = (p: string) => {
  const m = p.match(/^\+55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
};

export default function Profile() {
  const nav = useNavigate();
  const { session, demo, signOut } = useAuth();
  const { profile, setProfile, analysis } = useData();
  const { pref, setPref } = useTheme();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone_whatsapp ?? '');
  const [maxHr, setMaxHr] = useState(profile?.max_hr ? String(profile.max_hr) : '');
  const [params] = useSearchParams();
  const garminResult = params.get('garmin');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    garminResult === 'ok' ? { ok: true, text: 'Conta Garmin conectada! Novos dados chegarão automaticamente.' }
      : garminResult === 'erro' ? { ok: false, text: 'Não foi possível conectar a conta Garmin.' } : null,
  );
  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [garminBusy, setGarminBusy] = useState(false);

  async function chooseTheme(t: ThemePref) {
    setPref(t);
    if (supabase && session && profile) {
      await supabase.from('profiles').update({ theme: t }).eq('id', profile.id);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const e164 = normalizePhone(phone);
    const hr = maxHr ? Number(maxHr) : null;
    if (name.trim().length < 2) return setMsg({ ok: false, text: 'Informe seu nome.' });
    if (!e164) return setMsg({ ok: false, text: 'Celular inválido.' });
    if (hr != null && (!Number.isInteger(hr) || hr < 120 || hr > 230)) return setMsg({ ok: false, text: 'FC máxima deve estar entre 120 e 230 bpm.' });
    if (demo || !supabase || !profile) return setMsg({ ok: false, text: 'Indisponível no modo demonstração.' });
    const { data, error } = await supabase.from('profiles').update({ full_name: name.trim(), phone_whatsapp: e164, max_hr: hr }).eq('id', profile.id).select('id,full_name,phone_whatsapp,theme,max_hr,created_at').single();
    if (error) return setMsg({ ok: false, text: 'Não foi possível salvar.' });
    setProfile(data);
    setEditing(false);
    setMsg({ ok: true, text: 'Dados atualizados.' });
  }

  async function logout() {
    await signOut();
    nav('/entrar', { replace: true });
  }

  async function deleteAccount() {
    if (confirmDelete.trim().toUpperCase() !== 'EXCLUIR') return;
    if (demo || !supabase) { await logout(); return; }
    setDeleting(true);
    const { error } = await supabase.rpc('delete_my_account');
    if (error) { setDeleting(false); setMsg({ ok: false, text: 'Não foi possível excluir a conta agora. Tente novamente.' }); return; }
    await signOut();
    try { localStorage.removeItem('pacerest-theme'); } catch { /* */ }
    nav('/entrar?excluida=1', { replace: true });
  }

  async function connectGarmin() {
    if (!supabase) return;
    setGarminBusy(true);
    const { data, error } = await supabase.functions.invoke<{ url: string }>('garmin-auth', { body: { action: 'start' } });
    setGarminBusy(false);
    if (error || !data?.url) return setMsg({ ok: false, text: 'Integração Garmin indisponível no momento.' });
    location.assign(data.url);
  }

  return (
    <>
      <PageHead title="Perfil" />
      {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text}</div>}

      <Card title="Informações da conta" right={!editing && !demo ? <button className="btn ghost" style={{ padding: '6px 12px' }} onClick={() => setEditing(true)}>Editar</button> : undefined}>
        {editing ? (
          <form onSubmit={save}>
            <div className="field"><label htmlFor="pn">Nome</label><input id="pn" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></div>
            <div className="field"><label htmlFor="pp">Celular (WhatsApp)</label><input id="pp" className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="field">
              <label htmlFor="ph">FC máxima (opcional)</label>
              <input id="ph" className="input" inputMode="numeric" placeholder={`Estimada: ${analysis.maxHr} bpm`} value={maxHr} onChange={(e) => setMaxHr(e.target.value.replace(/\D/g, ''))} />
              <span className="tiny">Usada para calcular as zonas de FC. Deixe em branco para estimar pelos seus treinos.</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn">Salvar</button>
              <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancelar</button>
            </div>
          </form>
        ) : (
          <>
            <div className="row"><span className="k">Nome</span><span className="v">{profile?.full_name ?? '—'}</span></div>
            <div className="row"><span className="k">E-mail</span><span className="v">{demo ? 'demo@pacerest.app' : session?.user.email ?? '—'}</span></div>
            <div className="row"><span className="k">Celular (WhatsApp)</span><span className="v">{profile ? formatPhone(profile.phone_whatsapp) : '—'}</span></div>
            <div className="row"><span className="k">FC máxima</span><span className="v">{profile?.max_hr ? `${profile.max_hr} bpm` : `${analysis.maxHr} bpm (estimada)`}</span></div>
            <div className="row"><span className="k">Membro desde</span><span className="v">{profile ? new Date(profile.created_at).toLocaleDateString('pt-BR') : '—'}</span></div>
          </>
        )}
      </Card>

      <Card title="Tema">
        <div className="segment" role="group" aria-label="Tema do aplicativo">
          {THEMES.map((t) => <button key={t.v} aria-pressed={pref === t.v} onClick={() => chooseTheme(t.v)}>{t.label}</button>)}
        </div>
      </Card>

      <Card title="Dados do Garmin">
        <div className="row"><Link to="/importar"><span>Importar arquivos (CSV/JSON)</span><span aria-hidden>›</span></Link></div>
        <div className="row">
          {garminApiEnabled
            ? <button className="btn" disabled={garminBusy || demo} onClick={connectGarmin}>{garminBusy ? 'Abrindo Garmin…' : 'Conectar conta Garmin'}</button>
            : <span className="small muted">Conexão automática via API Garmin: em breve. Por enquanto use a importação de arquivos.</span>}
        </div>
      </Card>

      <Card title="Privacidade">
        <div className="row"><Link to="/termos"><span>Termos de Uso</span><span aria-hidden>›</span></Link></div>
        <div className="row"><Link to="/privacidade"><span>Política de Privacidade (LGPD)</span><span aria-hidden>›</span></Link></div>
        <p className="tiny" style={{ marginTop: 8 }}>Sem feed, sem ranking e sem perfil público. Coletamos apenas nome, e-mail e celular para sua conta — não pedimos CPF.</p>
      </Card>

      <Card>
        <button className="btn ghost block" onClick={logout}>Sair</button>
      </Card>

      <Card title="Excluir conta" subtitle="Apaga definitivamente seu cadastro, atividades e métricas. Não pode ser desfeito.">
        <div className="field">
          <label htmlFor="del">Digite <strong>EXCLUIR</strong> para confirmar</label>
          <input id="del" className="input" value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} autoComplete="off" />
        </div>
        <button className="btn danger block" disabled={confirmDelete.trim().toUpperCase() !== 'EXCLUIR' || deleting} onClick={deleteAccount}>
          {deleting ? 'Excluindo…' : 'Excluir minha conta'}
        </button>
      </Card>
    </>
  );
}
