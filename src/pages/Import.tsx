import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card, PageHead } from '../components/ui';
import { IconUpload } from '../components/Icons';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { DAILY_TEMPLATE, parseCsv } from '../lib/import/csv';
import { saveImport } from '../lib/import/save';
import { extractGarmin, type MappedActivity, type MappedDaily } from '../../supabase/functions/_shared/garmin-map';

const MAX_BYTES = 60 * 1024 * 1024;

interface Parsed {
  name: string;
  kind: string;
  activities: (MappedActivity & { source: 'garmin_csv' | 'garmin_json' })[];
  daily: MappedDaily[];
  skipped: number;
  error?: string;
}

async function parseFile(f: File): Promise<Parsed> {
  const base = { name: f.name, activities: [], daily: [], skipped: 0 };
  if (f.size > MAX_BYTES) return { ...base, kind: '—', error: 'Arquivo maior que 60 MB.' };
  const text = await f.text();
  if (/\.json$/i.test(f.name)) {
    try {
      const r = extractGarmin(JSON.parse(text));
      return { ...base, kind: 'Garmin JSON', activities: r.activities.map((a) => ({ ...a, source: 'garmin_json' as const })), daily: r.daily };
    } catch {
      return { ...base, kind: 'JSON', error: 'JSON inválido.' };
    }
  }
  const r = await parseCsv(text);
  if (r.kind === 'unknown') return { ...base, kind: 'CSV', error: 'Colunas não reconhecidas. Use o CSV de atividades do Garmin Connect ou o modelo de métricas diárias.' };
  return { ...base, kind: r.kind === 'activities' ? 'Atividades (CSV)' : 'Métricas diárias (CSV)', activities: r.activities.map((a) => ({ ...a, source: 'garmin_csv' as const })), daily: r.daily, skipped: r.skipped };
}

export default function Import() {
  const { session, demo } = useAuth();
  const { dataset, reload } = useData();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [parsed, setParsed] = useState<Parsed[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    setMsg(null);
    setBusy(true);
    const out: Parsed[] = [];
    for (const f of Array.from(files)) out.push(await parseFile(f));
    setParsed((p) => [...p, ...out]);
    setBusy(false);
  }

  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void handle(e.dataTransfer.files); };
  const totalActs = parsed.reduce((s, p) => s + p.activities.length, 0);
  const totalDays = new Set(parsed.flatMap((p) => p.daily.map((d) => d.day))).size;

  async function save() {
    if (demo || !session) return setMsg({ ok: false, text: 'Crie uma conta para salvar seus dados.' });
    setBusy(true);
    try {
      const r = await saveImport(
        session.user.id,
        parsed.flatMap((p) => p.activities),
        parsed.flatMap((p) => p.daily),
        dataset.daily,
        parsed.filter((p) => !p.error).map((p) => ({ name: p.name, kind: p.kind, ok: p.activities.length + p.daily.length, skipped: p.skipped })),
      );
      setParsed([]);
      await reload();
      setMsg({ ok: true, text: `Importação concluída: ${r.activities} atividades e ${r.days} dias de métricas. Duplicatas foram atualizadas, não repetidas.` });
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: 'Falha ao salvar. Nada foi perdido; tente novamente.' });
    } finally {
      setBusy(false);
    }
  }

  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(DAILY_TEMPLATE)}`;

  return (
    <>
      <PageHead title="Importar dados" subtitle="Enquanto a conexão direta com a API Garmin não está disponível, importe seus arquivos." />
      {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text} {msg.ok && <Link to="/inicio">Ver análise</Link>}</div>}

      <Card>
        <div
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <IconUpload width={32} height={32} />
          <p style={{ margin: '8px 0 12px' }}>Arraste arquivos <strong>.csv</strong> ou <strong>.json</strong> aqui</p>
          <button className="btn" onClick={() => input.current?.click()} disabled={busy}>Escolher arquivos</button>
          <input ref={input} type="file" accept=".csv,.json,text/csv,application/json" multiple hidden onChange={(e) => { void handle(e.target.files); e.target.value = ''; }} />
          <p className="tiny" style={{ marginTop: 10 }}>Os arquivos são lidos no seu aparelho; só os valores reconhecidos são enviados.</p>
        </div>

        {parsed.length > 0 && (
          <div style={{ marginTop: 14 }}>
            {parsed.map((p, i) => (
              <div className="row" key={i}>
                <span className="k" style={{ wordBreak: 'break-all' }}>{p.name}<br /><span className="tiny">{p.kind}</span></span>
                <span className="v small">{p.error ? <span style={{ color: 'var(--critical)' }}>{p.error}</span> : `${p.activities.length} atividades · ${p.daily.length} dias${p.skipped ? ` · ${p.skipped} ignoradas` : ''}`}</span>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button className="btn" disabled={busy || (!totalActs && !totalDays)} onClick={save}>{busy ? 'Salvando…' : `Salvar ${totalActs} atividades e ${totalDays} dias`}</button>
              <button className="btn ghost" disabled={busy} onClick={() => setParsed([])}>Limpar</button>
            </div>
          </div>
        )}
      </Card>

      <Card title="Como exportar do Garmin">
        <h3 style={{ margin: '4px 0 6px' }}>1. Atividades (CSV) — mais rápido</h3>
        <ol className="list">
          <li>Acesse <strong>connect.garmin.com</strong> → Atividades → Todas as atividades.</li>
          <li>Role a lista até carregar o período desejado (6 meses ou mais é ideal).</li>
          <li>Clique em <strong>Exportar CSV</strong> e envie o arquivo aqui.</li>
        </ol>
        <h3 style={{ margin: '14px 0 6px' }}>2. Exportação completa (JSON) — inclui sono, VFC, FC de repouso, estresse, Body Battery</h3>
        <ol className="list">
          <li>Acesse <strong>garmin.com/account</strong> → Dados → <strong>Exportar seus dados</strong>.</li>
          <li>A Garmin envia um link por e-mail (pode levar algumas horas). Extraia o .zip.</li>
          <li>Envie os arquivos <code>*_summarizedActivities.json</code> (pasta DI-Connect-Fitness), <code>*_sleepData.json</code> (DI-Connect-Wellness), <code>UDSFile_*.json</code> (DI-Connect-Aggregator) e, se houver, <code>*healthStatusData*.json</code> e <code>MetricsMaxMetData*.json</code>.</li>
        </ol>
        <h3 style={{ margin: '14px 0 6px' }}>3. Métricas diárias manuais (CSV)</h3>
        <p className="small muted">Preencha o <a href={template} download="pacerest-metricas-diarias.csv">modelo de métricas diárias</a> (data, VO2máx, VFC, FC de repouso, sono, SpO2, respiração, estresse, Body Battery).</p>
      </Card>
    </>
  );
}
