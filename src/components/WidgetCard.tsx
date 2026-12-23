import { useEffect, useState } from 'react';
import { Card, Pill } from './ui';
import { createWidgetCode, revokeWidgetCode, widgetStatus, type WidgetCode } from '../lib/widget/client';

const SCRIPT_URL = '/widget/pacerest.js';
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Widget do iPhone pelo Scriptable: script para copiar + código de acesso só de leitura. */
export default function WidgetCard({ demo }: { demo: boolean }) {
  const [token, setToken] = useState<WidgetCode | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [script, setScript] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // O Safari só permite copiar logo após o toque: o script precisa já estar carregado.
  useEffect(() => { fetch(SCRIPT_URL).then((r) => (r.ok ? r.text() : null)).then(setScript).catch(() => {}); }, []);
  useEffect(() => { if (!demo) widgetStatus().then((r) => setToken(r.token)).catch(() => {}); }, [demo]);

  async function copy(text: string, ok: string) {
    try { await navigator.clipboard.writeText(text); setMsg({ ok: true, text: ok }); }
    catch { setMsg({ ok: false, text: 'Não foi possível copiar. Selecione o texto e copie manualmente.' }); }
  }

  async function create() {
    if (token && !confirm('Gerar um código novo? O atual deixa de funcionar e você precisará colar o novo no Scriptable.')) return;
    setBusy(true); setMsg(null);
    try {
      const r = await createWidgetCode();
      setCode(r.code);
      setToken({ created_at: new Date().toISOString(), last_used_at: null });
    } catch { setMsg({ ok: false, text: 'Não foi possível gerar o código. Tente novamente.' }); }
    finally { setBusy(false); }
  }

  async function revoke() {
    if (!confirm('Cancelar o código? O widget para de mostrar seus dados.')) return;
    setBusy(true); setMsg(null);
    try { await revokeWidgetCode(); setToken(null); setCode(null); setMsg({ ok: true, text: 'Código cancelado.' }); }
    catch { setMsg({ ok: false, text: 'Não foi possível cancelar. Tente novamente.' }); }
    finally { setBusy(false); }
  }

  return (
    <Card title="Widget do iPhone" subtitle="Recuperação e carga na tela de início e na tela bloqueada" right={token ? <Pill level="good">Código ativo</Pill> : undefined}>
      {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text}</div>}
      <ol className="list small" style={{ marginBottom: 12 }}>
        <li>Instale o <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noreferrer">Scriptable</a> (grátis) na App Store.</li>
        <li>Copie o script, abra o Scriptable, toque em <strong>+</strong> e cole. Dê o nome PaceRest.</li>
        <li>Gere e copie o código. No Scriptable, toque em <strong>▶</strong> e cole quando ele pedir.</li>
        <li>Adicione um widget do Scriptable à tela de início ou bloqueada. Toque nele em modo de edição e escolha o script PaceRest.</li>
        <li>Para outras telas, escreva <strong>provas</strong> ou <strong>carga</strong> no campo <em>Parameter</em> do widget (melhor no tamanho médio).</li>
      </ol>
      {code && (
        <div className="field">
          <label htmlFor="wcode">Seu código (aparece só agora)</label>
          <input id="wcode" className="input" readOnly value={code} onFocus={(e) => e.target.select()} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn ghost" disabled={!script} onClick={() => copy(script!, 'Script copiado. Cole no Scriptable.')}>Copiar script</button>
        {code
          ? <button className="btn" onClick={() => copy(code, 'Código copiado. Cole quando o Scriptable pedir.')}>Copiar código</button>
          : <button className="btn" onClick={create} disabled={busy || demo}>{token ? 'Gerar novo código' : 'Gerar código'}</button>}
        {token && <button className="btn ghost" onClick={revoke} disabled={busy}>Cancelar código</button>}
      </div>
      <p className="tiny" style={{ marginTop: 8 }}>
        {demo ? 'Indisponível no modo demonstração. ' : token ? `Último uso: ${token.last_used_at ? fmtDateTime(token.last_used_at) : 'ainda não usado'}. ` : ''}
        O código só lê o resumo do dia. Quem tiver o código vê esse resumo, então não o compartilhe.
      </p>
    </Card>
  );
}
