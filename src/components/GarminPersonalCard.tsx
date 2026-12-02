import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card, Pill } from './ui';
import { useData } from '../lib/data';
import { garminConnect, garminDisconnect, garminErrorMessage, garminStatus, garminSync, type GarminPersonalStatus } from '../lib/garminPersonal';

const EXPIRY = [
  { days: 30, label: '30 dias' },
  { days: 90, label: '90 dias' },
  { days: 180, label: '180 dias' },
  { days: 365, label: '1 ano' },
];
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const fmtDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR');
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Integração Garmin Personal API (só aparece para a conta autorizada). Outros usuários veem a importação de arquivos. */
export default function GarminPersonalCard({ demo }: { demo: boolean }) {
  const { reload } = useData();
  const [st, setSt] = useState<GarminPersonalStatus | null>(null);
  const [key, setKey] = useState('');
  const [expDays, setExpDays] = useState(365);
  const [busy, setBusy] = useState<null | 'connect' | 'sync' | 'disconnect'>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (demo) { setSt({ eligible: false }); return; }
    garminStatus().then(setSt).catch(() => setSt({ eligible: false }));
  }, [demo]);

  const refresh = async () => setSt(await garminStatus());

  async function connect(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy('connect');
    try {
      const r = await garminConnect(key.trim(), plusDays(expDays));
      setKey('');
      await Promise.all([refresh(), reload()]);
      setMsg({ ok: true, text: `Conectado! Importamos ${r.summary?.activities ?? 0} atividades e ${r.summary?.days ?? 0} dias de métricas do último ano.` });
    } catch (err) {
      setMsg({ ok: false, text: garminErrorMessage((err as Error).message) });
    } finally { setBusy(null); }
  }

  async function syncNow() {
    setMsg(null);
    setBusy('sync');
    try {
      const r = await garminSync();
      await Promise.all([refresh(), reload()]);
      setMsg({ ok: true, text: `Sincronizado: ${r.summary?.activities ?? 0} atividades e ${r.summary?.days ?? 0} dias atualizados${r.summary?.loadsFound ? `; carga oficial de ${r.summary.loadsFound} atividades` : ''}.` });
    } catch (err) {
      await refresh().catch(() => {});
      setMsg({ ok: false, text: garminErrorMessage((err as Error).message) });
    } finally { setBusy(null); }
  }

  async function disconnect() {
    if (!confirm('Desconectar a Garmin? A chave será apagada do PaceRest. Os dados já importados continuam salvos.')) return;
    setBusy('disconnect');
    try { await garminDisconnect(); await refresh(); setMsg({ ok: true, text: 'Garmin desconectada e chave apagada.' }); }
    catch (err) { setMsg({ ok: false, text: garminErrorMessage((err as Error).message) }); }
    finally { setBusy(null); }
  }

  const fileImport = <div className="row"><Link to="/importar"><span>Importar arquivos (CSV/JSON)</span><span aria-hidden>›</span></Link></div>;
  if (!st) return <Card title="Dados do Garmin"><p className="muted small">Carregando…</p></Card>;
  if (!st.eligible) return <Card title="Dados do Garmin">{fileImport}</Card>;

  const c = st.connection;
  const daysToExpiry = c?.key_expires_on ? Math.ceil((Date.parse(`${c.key_expires_on}T12:00:00`) - Date.now()) / 86_400_000) : null;
  const statusPill = !c ? null
    : c.status === 'expired' ? <Pill level="alert">Chave inválida</Pill>
    : c.status === 'error' ? <Pill level="warn">Falha na última sincronização</Pill>
    : <Pill level="good">Conectado</Pill>;

  return (
    <Card title="Garmin Connect" subtitle="Personal API · sincroniza todo dia às 6h17" right={statusPill ?? undefined}>
      {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text}</div>}
      {c && (
        <>
          <div className="row"><span className="k">Última sincronização</span><span className="v">{c.last_sync_at ? fmtDateTime(c.last_sync_at) : '—'}</span></div>
          {c.last_sync_summary && <div className="row"><span className="k">Recebido</span><span className="v">{c.last_sync_summary.activities} atividades · {c.last_sync_summary.days} dias</span></div>}
          {c.last_sync_summary?.detailsPending != null && c.last_sync_summary.detailsPending > 0 && (
            <p className="tiny" style={{ marginTop: 6 }}>Carga de treino oficial: faltam {c.last_sync_summary.detailsPending} atividades antigas, buscadas aos poucos nas próximas sincronizações.</p>
          )}
          {c.key_expires_on && (
            <div className="row"><span className="k">Chave expira em</span>
              <span className="v">{fmtDate(c.key_expires_on)}{daysToExpiry != null && daysToExpiry <= 14 && <> <Pill level={daysToExpiry <= 0 ? 'alert' : 'warn'}>{daysToExpiry <= 0 ? 'expirada' : `${daysToExpiry} dias`}</Pill></>}</span>
            </div>
          )}
          {c.last_error && c.status !== 'connected' && <p className="small" style={{ color: 'var(--critical)', marginTop: 6 }}>{garminErrorMessage(c.last_error)}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {c.status !== 'expired' && <button className="btn" onClick={syncNow} disabled={busy !== null}>{busy === 'sync' ? 'Sincronizando…' : 'Sincronizar agora'}</button>}
            <button className="btn ghost" onClick={disconnect} disabled={busy !== null}>{busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}</button>
          </div>
        </>
      )}
      {(!c || c.status === 'expired') && (
        <form onSubmit={connect} style={{ marginTop: c ? 16 : 0 }}>
          <ol className="list small" style={{ marginBottom: 12 }}>
            <li>Abra a página <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">Personal API Key</a> no Garmin Connect (web), já logado na sua conta.</li>
            <li>Toque em <strong>Create Key</strong>, aceite os termos, escolha a validade e copie a chave (ela só aparece uma vez).</li>
            <li>Cole abaixo. A chave fica cifrada no servidor e nunca volta para o navegador.</li>
          </ol>
          <div className="field">
            <label htmlFor="gkey">{c ? 'Nova chave' : 'Chave da Personal API'}</label>
            <input id="gkey" className="input" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="gexp">Validade escolhida na Garmin</label>
            <select id="gexp" className="input" value={expDays} onChange={(e) => setExpDays(Number(e.target.value))}>
              {EXPIRY.map((x) => <option key={x.days} value={x.days}>{x.label}</option>)}
            </select>
          </div>
          <button className="btn block" disabled={busy !== null || key.trim().length < 16}>
            {busy === 'connect' ? 'Conectando e importando 1 ano… (até 2 min)' : 'Conectar Garmin'}
          </button>
        </form>
      )}
      <div style={{ marginTop: 8 }}>{fileImport}</div>
    </Card>
  );
}
