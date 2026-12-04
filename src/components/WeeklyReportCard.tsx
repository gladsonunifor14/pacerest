import { useState } from 'react';
import { Card } from './ui';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { supabase } from '../lib/supabase';

const ERR: Record<string, string> = {
  rate_limited: 'Limite de 3 testes por hora atingido. Tente mais tarde.',
  no_data: 'Não há treinos nem métricas na última semana para montar o relatório.',
  send_failed: 'Não foi possível enviar o e-mail agora. Tente novamente em alguns minutos.',
};

/** Opt-in do relatório semanal por e-mail (segunda, 7h) e envio de teste. */
export default function WeeklyReportCard({ demo }: { demo: boolean }) {
  const { session } = useAuth();
  const { profile, setProfile } = useData();
  const [busy, setBusy] = useState<null | 'toggle' | 'test'>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const on = Boolean(profile?.report_email);

  async function toggle() {
    if (demo || !supabase || !profile) return setMsg({ ok: false, text: 'Indisponível no modo demonstração.' });
    setBusy('toggle'); setMsg(null);
    const { error } = await supabase.from('profiles').update({ report_email: !on }).eq('id', profile.id);
    setBusy(null);
    if (error) return setMsg({ ok: false, text: 'Não foi possível salvar a preferência.' });
    setProfile({ ...profile, report_email: !on });
    setMsg({ ok: true, text: !on ? 'Ativado: você receberá o resumo toda segunda às 7h.' : 'Desativado: você não receberá mais o resumo semanal.' });
  }

  async function test() {
    if (demo || !supabase) return setMsg({ ok: false, text: 'Indisponível no modo demonstração.' });
    setBusy('test'); setMsg(null);
    const { data, error } = await supabase.functions.invoke<{ ok: true; to: string }>('weekly-report', { body: { action: 'test' } });
    setBusy(null);
    if (error) {
      let code = '';
      try { code = (await (error as { context?: Response }).context?.json())?.error ?? ''; } catch { /* */ }
      return setMsg({ ok: false, text: ERR[code] ?? 'Não foi possível enviar o teste.' });
    }
    setMsg({ ok: true, text: `Enviamos o relatório da última semana para ${data?.to ?? session?.user.email}. Confira também a caixa de spam.` });
  }

  return (
    <Card title="Relatório semanal" subtitle="Resumo da semana (segunda a domingo) por e-mail, toda segunda às 7h">
      {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text}</div>}
      <label className="check" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={on} disabled={busy !== null || demo} onChange={toggle} />
        <span>
          <strong style={{ color: 'var(--text)' }}>Receber por e-mail</strong> em {demo ? 'seu e-mail' : session?.user.email}<br />
          Treinos por esporte, carga e relação aguda:crônica, sono, VFC, FC de repouso, VO2máx, previsões e recomendações.
        </span>
      </label>
      <button className="btn ghost" onClick={test} disabled={busy !== null || demo}>{busy === 'test' ? 'Enviando…' : 'Enviar teste agora'}</button>
      <p className="tiny" style={{ marginTop: 8 }}>WhatsApp: em breve. O envio é feito pelo Resend; você pode desativar a qualquer momento.</p>
    </Card>
  );
}
