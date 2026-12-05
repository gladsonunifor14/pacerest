import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState, Legend, PageHead, Pill, Skeleton, Tip, axisProps, fmt } from '../components/ui';
import { useData } from '../lib/data';
import { SPORTS, RPE_SCALE, recentForRpe, sportLabel } from '../lib/analytics/sport';
import { ZONES, analyzePaceSeries, type PaceGranularity, type PacePoint, type ZoneRow } from '../lib/analytics/training';
import { formatPace } from '../lib/analytics/race';
import { shortDay } from '../lib/analytics/util';

const ZONE_COLORS = ['var(--z1)', 'var(--z2)', 'var(--z3)', 'var(--z4)', 'var(--z5)'];
const ZONE_NAMES = ['Z1 Regenerativo', 'Z2 Aeróbio leve', 'Z3 Tempo', 'Z4 Limiar', 'Z5 VO2máx'];
const RISK_LABEL = { high: 'Subindo muito rápido', caution: 'Subindo rápido', optimal: 'Estável', low: 'Abaixo do habitual', unknown: '—' } as const;

function ZoneBar({ row }: { row: ZoneRow }) {
  return (
    <div className="zone-row">
      <div className="zl">{row.label}<small>{row.hint ?? (row.minutes ? `${Math.round(row.minutes / 60)} h ${row.minutes % 60} min` : 'sem dados')}</small></div>
      <div className="zbar" role="img" aria-label={`${row.label}: ${row.pct.map((p, i) => `Z${i + 1} ${p}%`).join(', ')}`}>
        {row.pct.map((p, i) => p > 0 && (
          <div key={i} className={i >= 3 ? 'dk' : ''} style={{ width: `${p}%`, background: ZONE_COLORS[i] }} title={`${ZONE_NAMES[i]}: ${p}%`}>
            {p >= 9 && <span>{p}%</span>}
          </div>
        ))}
        {row.pct.every((p) => p === 0) && <div style={{ width: '100%', background: 'var(--surface-2)' }} />}
      </div>
    </div>
  );
}

const GRAN: { v: PaceGranularity; label: string; sub: string }[] = [
  { v: 'day', label: 'Diário', sub: 'Cada dia com corrida · todo o histórico importado' },
  { v: 'month', label: 'Mensal', sub: 'Média do mês · últimos 12 meses (meses com 3+ corridas)' },
  { v: 'year', label: 'Anual', sub: 'Média do ano · todo o histórico importado' },
];

/** Média móvel do ritmo nos últimos n pontos (suaviza a visão diária). */
function movingAvg(pts: PacePoint[], n: number) {
  return pts.map((_, i) => {
    const w = pts.slice(Math.max(0, i - n + 1), i + 1).filter((p) => p.pace != null);
    return w.length >= 3 ? Math.round(w.reduce((s, p) => s + p.pace!, 0) / w.length) : null;
  });
}

function PaceCard() {
  const { dataset, analysis, asOf } = useData();
  const [gran, setGran] = useState<PaceGranularity>('month');
  const pts = useMemo(() => analyzePaceSeries(dataset.activities, analysis.maxHr, asOf, gran), [dataset.activities, analysis.maxHr, asOf, gran]);
  const data = useMemo(() => {
    const ma = gran === 'day' ? movingAvg(pts, 7) : [];
    return pts.map((p, i) => ({ ...p, ma: ma[i] ?? null }));
  }, [pts, gran]);
  const cfg = GRAN.find((g) => g.v === gran)!;
  const first = pts[0], last = pts.at(-1);
  // na visão diária compara a média móvel (o ritmo de um único dia varia muito)
  const firstMa = gran === 'day' ? data.find((d) => d.ma != null) : undefined;
  const lastPace = gran === 'day' ? data.at(-1)?.ma ?? last?.pace : last?.pace;
  const firstPace = gran === 'day' ? firstMa?.ma ?? first?.pace : first?.pace;
  const firstLabel = gran === 'day' ? firstMa?.label ?? first?.label : first?.label;
  const diff = lastPace != null && firstPace != null && pts.length >= 2 ? lastPace - firstPace : null;
  const lastAer = [...pts].reverse().find((p) => p.aerobicPace != null);
  const lead = gran === 'day' ? 'var(--accent)' : 'var(--s1)';

  return (
    <Card
      info="pace"
      title="Evolução do ritmo"
      subtitle={cfg.sub}
      right={
        <div className="segment" role="group" aria-label="Agrupar ritmo por">
          {GRAN.map((g) => <button key={g.v} aria-pressed={gran === g.v} onClick={() => setGran(g.v)}>{g.label}</button>)}
        </div>
      }
    >
      {pts.length < (gran === 'year' ? 1 : 2) ? (
        <p className="muted small">Corridas insuficientes para esta visão.</p>
      ) : (
        <>
          <div className="hero">
            <div>
              <div className="big" style={{ fontSize: '1.8rem' }}>{formatPace(lastPace ?? 0)}<span className="unit">/km</span></div>
              <div className="sub">{gran === 'day' ? 'média das últimas 7 corridas' : `ritmo médio · ${last!.label}`}</div>
            </div>
            {diff != null && (
              <div>
                <div className={`delta ${diff < 0 ? 'up' : diff > 0 ? 'down' : 'flat'}`} style={{ fontSize: '1.05rem' }}>
                  {diff < 0 ? '▼ ' : diff > 0 ? '▲ ' : ''}{formatPace(Math.abs(diff))} /km
                </div>
                <div className="sub">{diff < 0 ? 'mais rápido' : diff > 0 ? 'mais lento' : 'estável'} desde {firstLabel}</div>
              </div>
            )}
            {lastAer && (
              <div>
                <div className="big" style={{ fontSize: '1.8rem' }}>{formatPace(lastAer.aerobicPace!)}<span className="unit">/km</span></div>
                <div className="sub">ritmo aeróbio (Z2) · {lastAer.label}</div>
              </div>
            )}
          </div>
          {gran === 'year' && pts.length === 1 && (
            <p className="small muted" style={{ margin: '0 0 8px' }}>Por enquanto há corridas só de {last!.label}: {fmt(last!.km, 0)} km em {last!.runs} corridas. A comparação entre anos aparece quando houver o segundo ano.</p>
          )}
          <div className="chart lg">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="label" minTickGap={gran === 'day' ? 24 : 8} {...axisProps} />
                <YAxis reversed domain={['dataMin - 10', 'dataMax + 10']} tickFormatter={(v) => formatPace(Number(v))} {...axisProps} />
                <Tooltip
                  cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof data)[number];
                    const rows = [{ color: lead, name: gran === 'day' ? 'Ritmo do dia' : 'Ritmo médio', value: `${formatPace(p.pace ?? 0)} /km` }];
                    if (gran === 'day' && p.ma) rows.push({ color: 'var(--accent)', name: 'Média 7 corridas', value: `${formatPace(p.ma)} /km` });
                    rows.push({ color: 'var(--s3)', name: 'Ritmo aeróbio (Z2)', value: p.aerobicPace ? `${formatPace(p.aerobicPace)} /km` : '—' });
                    rows.push({ color: 'var(--text-3)', name: 'FC média', value: p.hr ? `${p.hr} bpm` : '—' });
                    return <Tip title={`${p.label} · ${fmt(p.km)} km em ${p.runs} corrida${p.runs > 1 ? 's' : ''}`} rows={rows} />;
                  }}
                />
                {gran === 'day' ? (
                  <>
                    <Line dataKey="pace" stroke="none" dot={{ r: 3, fill: 'var(--text-3)', fillOpacity: 0.55, stroke: 'none' }} activeDot={{ r: 5 }} isAnimationActive={false} />
                    <Line dataKey="aerobicPace" stroke="none" dot={{ r: 3.5, fill: 'var(--s3)', stroke: 'var(--surface)', strokeWidth: 1 }} isAnimationActive={false} />
                    <Line dataKey="ma" stroke="var(--accent)" strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
                  </>
                ) : (
                  <>
                    <Line dataKey="pace" stroke={lead} strokeWidth={2} dot={{ r: 4, fill: lead, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                    <Line dataKey="aerobicPace" stroke="var(--s3)" strokeWidth={2} connectNulls dot={{ r: 4, fill: 'var(--s3)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend items={gran === 'day'
            ? [{ color: 'var(--text-3)', label: 'Ritmo do dia' }, { color: 'var(--accent)', label: 'Média das últimas 7 corridas', kind: 'line' }, { color: 'var(--s3)', label: 'Ritmo aeróbio (Z2)' }]
            : [{ color: 'var(--s1)', label: 'Ritmo médio', kind: 'line' }, { color: 'var(--s3)', label: 'Ritmo aeróbio (Z2)', kind: 'line' }]} />
          {pts.length >= 2 && last!.efficiency && first!.efficiency && gran !== 'day' && (
            <p className="small muted" style={{ marginTop: 8 }}>
              Eficiência (m/min por bpm) {last!.efficiency >= first!.efficiency ? 'subiu' : 'caiu'} {fmt(Math.abs((last!.efficiency / first!.efficiency - 1) * 100))}% desde {first!.label}: {last!.efficiency >= first!.efficiency ? 'você corre mais rápido com a mesma FC.' : 'mesma FC rendendo menos velocidade; cheque fadiga e calor.'}
            </p>
          )}
          <details className="table-view">
            <summary>Ver tabela</summary>
            <div className="scroll-x">
              <table>
                <thead><tr><th>{gran === 'day' ? 'Dia' : gran === 'month' ? 'Mês' : 'Ano'}</th><th>km</th><th>Corridas</th><th>Ritmo</th><th>Ritmo Z2</th><th>FC</th></tr></thead>
                <tbody>{[...pts].reverse().map((p) => <tr key={p.key}><td>{p.label}</td><td>{fmt(p.km)}</td><td>{p.runs}</td><td>{formatPace(p.pace ?? 0)}</td><td>{p.aerobicPace ? formatPace(p.aerobicPace) : '—'}</td><td>{p.hr ?? '—'}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

const hmin = (s: number | null) => { const m = Math.round((s ?? 0) / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

/** Carga semanal empilhada por esporte (últimas 8 semanas). */
function SportLoadCard() {
  const { analysis } = useData();
  const weeks = analysis.weeklySport;
  const used = SPORTS.filter((sp) => weeks.some((w) => w[sp.key] > 0));
  if (!used.length) return null;
  const cur = weeks.at(-1)!, prev = weeks.at(-2);
  const change = prev && prev.total ? Math.round((cur.total / prev.total - 1) * 100) : null;
  return (
    <Card info="sportLoad" title="Carga semanal por esporte" subtitle="Segunda a domingo · carga = RPE × minutos (UA)">
      <div className="hero">
        <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(prev?.total ?? 0, 0)}<span className="unit">UA</span></div><div className="sub">semana passada</div></div>
        <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(cur.total, 0)}<span className="unit">UA</span></div><div className="sub">semana atual (em andamento)</div></div>
        {change != null && prev && <div><div className={`delta ${Math.abs(change) > 30 ? 'down' : 'flat'}`} style={{ fontSize: '1.05rem' }}>{change > 0 ? '+' : ''}{change}%</div><div className="sub">atual vs passada</div></div>}
      </div>
      <div className="chart md">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barCategoryGap="22%">
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const w = payload[0].payload as (typeof weeks)[number];
              return <Tip title={`Semana de ${w.label} · ${fmt(w.total, 0)} UA`} rows={used.filter((sp) => w[sp.key] > 0).map((sp) => ({ color: sp.color, name: sp.label, value: `${fmt(w[sp.key], 0)} UA` }))} />;
            }} />
            {used.map((sp, i) => <Bar key={sp.key} dataKey={sp.key} stackId="w" fill={sp.color} stroke="var(--surface)" strokeWidth={1} radius={i === used.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={used.map((sp) => ({ color: sp.color, label: sp.label }))} />
    </Card>
  );
}

/** Registrar ou corrigir o RPE dos treinos recentes. */
function RpeCard() {
  const { dataset, analysis, asOf, setRpe } = useData();
  const [saving, setSaving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rows = recentForRpe(dataset.activities, asOf, analysis.maxHr, analysis.restHr, 14, analysis.rpeCal);
  if (!rows.length) return null;
  const missing = rows.filter((r) => r.estimated).length;
  async function change(id: string, v: string) {
    setErr(null); setSaving(id);
    try { await setRpe(id, v ? Number(v) : null); } catch { setErr('Não foi possível salvar o RPE. Tente novamente.'); } finally { setSaving(null); }
  }
  return (
    <Card info="rpe" title="Esforço percebido (RPE)" subtitle="Treinos dos últimos 14 dias · mesma escala do relógio: 1 muito leve … 10 máximo"
      right={missing ? <Pill level="info">{missing} estimado{missing > 1 ? 's' : ''} pela FC</Pill> : <Pill level="good">Todos informados</Pill>}>
      {err && <div className="form-error" role="alert">{err}</div>}
      {rows.map(({ a, cat, rpe, estimated, load }) => {
        const color = SPORTS.find((x) => x.key === cat)!.color;
        return (
          <div className="rpe-row" key={a.external_id}>
            <div>
              <div className="what"><i style={{ background: color }} />{sportLabel(cat)} · {shortDay(a.start_time.slice(0, 10))}</div>
              <div className="tiny">{hmin(a.duration_s)}{a.distance_m ? ` · ${fmt(a.distance_m / 1000, 1)} km` : ''} · carga {load} UA{a.rpe_source === 'manual' ? ' · RPE seu' : !estimated ? ' · RPE do relógio' : ''}</div>
            </div>
            <select aria-label={`RPE do treino de ${sportLabel(cat)} em ${shortDay(a.start_time.slice(0, 10))}`} className={estimated ? 'est' : ''}
              value={estimated ? '' : String(a.rpe)} disabled={saving === a.external_id} onChange={(e) => change(a.external_id, e.target.value)}>
              <option value="">{`Estimado (${fmt(rpe)})`}</option>
              {RPE_SCALE.slice(1).map((label, i) => <option key={i + 1} value={i + 1}>{`${i + 1} · ${label}`}</option>)}
            </select>
          </div>
        );
      })}
      <p className="tiny" style={{ marginTop: 8 }}>O RPE que você informa no relógio ao salvar a atividade é importado da Garmin. Aqui você pode corrigir ou preencher; sem RPE, o app estima pela frequência cardíaca{analysis.rpeCal ? ` — estimativa calibrada com ${analysis.rpeCal.n} treinos seus que têm RPE` : ' pela tabela de intensidade do ACSM (com 10+ treinos com RPE, a estimativa passa a ser calibrada com os seus dados)'}. Em intervalados, a FC média subestima o esforço: prefira informar o RPE.</p>
    </Card>
  );
}

const SPIKE_BAND = { '10-30': '+10–30%', '30-100': '+30–100%', '>100': 'mais que o dobro' } as const;

function SpikeCard() {
  const { analysis } = useData();
  const { spikes, longRun } = analysis.load;
  const recent = spikes.slice(-6).reverse();
  return (
    <Card info="spikes" title="Picos de distância por corrida" subtitle="Corrida mais de 10% maior que a mais longa dos 30 dias anteriores · últimos 120 dias"
      right={longRun ? <Pill level="info">Próximo longão até {fmt(longRun.capKm)} km</Pill> : undefined}>
      {recent.length === 0 ? <p className="muted small">Nenhum pico nos últimos 120 dias.</p> : (
        <ul className="list">
          {recent.map((s) => (
            <li key={s.day}><strong>{shortDay(s.day)}</strong>: {fmt(s.km)} km vs {fmt(s.longestKm)} km da maior corrida anterior — {fmt(s.pct)}% acima (faixa {SPIKE_BAND[s.band]}).</li>
          ))}
        </ul>
      )}
      <p className="tiny" style={{ marginTop: 8 }}>
        Em 5.200 corredores (Frandsen et al., Br J Sports Med 2025), corridas 10–30% maiores que a mais longa do mês tiveram 64% mais lesões por sobrecarga, e acima do dobro, 128% mais. O aumento semanal de volume não mostrou essa associação.
        {longRun ? ` Sua maior corrida dos últimos 30 dias: ${fmt(longRun.longestKm)} km.` : ''}
      </p>
    </Card>
  );
}

export default function Training() {
  const { analysis, loading, isEmpty } = useData();
  const [range, setRange] = useState<30 | 60 | 120>(60);
  const { load, zones, te } = analysis;
  const series = useMemo(() => load.series.slice(-range), [load.series, range]);
  const periods = load.periods.filter((p) => series.length && p.end >= series[0].day);

  if (loading) return <Skeleton h={300} />;
  if (isEmpty) return <><PageHead title="Treino" /><EmptyState /></>;
  const cur = load.current;

  return (
    <>
      <PageHead title="Treino" subtitle="Ritmo, carga, intensidade e efeito de treino" />

      <PaceCard />
      <SportLoadCard />
      <RpeCard />

      <Card
        info="load"
        title="Carga diária, aguda e crônica"
        subtitle="Todos os esportes · carga = RPE × minutos (UA) · aguda = média exp. 7 dias · crônica = média exp. 28 dias"
        right={
          <div className="segment" role="group" aria-label="Período da carga">
            {([30, 60, 120] as const).map((r) => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r} dias</button>)}
          </div>
        }
      >
        {cur && (
          <div className="hero">
            <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(cur.acute, 0)}</div><div className="sub">carga aguda</div></div>
            <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(cur.chronic, 0)}</div><div className="sub">carga crônica</div></div>
            {load.monotony != null && <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(load.monotony, 1)}</div><div className="sub">monotonia (7d)</div></div>}
            {load.strain != null && <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(load.strain, 0)}</div><div className="sub">strain (7d)</div></div>}
          </div>
        )}
        <div className="chart lg">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barCategoryGap={1}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...axisProps} />
              <YAxis {...axisProps} />
              {periods.map((p) => (
                <ReferenceArea key={p.start} x1={p.start} x2={p.end} fill="var(--warn)" fillOpacity={p.level === 'high' ? 0.16 : 0.1} ifOverflow="hidden" />
              ))}
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof series)[number];
                  return <Tip title={shortDay(String(label))} rows={[
                    { color: 'var(--text-3)', name: 'Carga do dia', value: `${fmt(p.load, 0)} UA` },
                    { color: 'var(--s2)', name: 'Aguda (7d)', value: fmt(p.acute, 0) },
                    { color: 'var(--s1)', name: 'Crônica (28d)', value: fmt(p.chronic, 0) },
                  ]} />;
                }}
              />
              <Bar dataKey="load" fill="var(--text-3)" fillOpacity={0.45} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line dataKey="acute" stroke="var(--s2)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="chronic" stroke="var(--s1)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: 'var(--text-3)', label: 'Carga do dia' }, { color: 'var(--s2)', label: 'Aguda (7d)', kind: 'line' }, { color: 'var(--s1)', label: 'Crônica (28d)', kind: 'line' }, { color: 'var(--warn)', label: 'Carga subindo rápido' }]} />
      </Card>

      <SpikeCard />

      <Card info="acwr" title="Relação carga aguda : crônica (ACWR)" subtitle="Contexto da progressão de carga · crônica sem a semana atual (desacoplada)"
        right={cur?.acwr != null ? <Pill level={cur.risk === 'high' || cur.risk === 'caution' ? 'warn' : cur.risk === 'optimal' ? 'good' : 'info'}>{fmt(cur.acwr, 2)} · {RISK_LABEL[cur.risk]}</Pill> : undefined}>
        <div className="chart md">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <ReferenceArea y1={0.8} y2={1.3} fill="var(--good)" fillOpacity={0.1} />
              <ReferenceArea y1={1.3} y2={2.5} fill="var(--warn)" fillOpacity={0.1} />
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...axisProps} />
              <YAxis domain={[0.4, (max: number) => Math.max(1.8, Math.ceil(max * 10) / 10)]} allowDataOverflow tickFormatter={(v) => Number(v).toFixed(1)} {...axisProps} />
              <Tooltip
                cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof series)[number];
                  return <Tip title={shortDay(String(label))} rows={[{ color: 'var(--text)', name: `ACWR · ${RISK_LABEL[p.risk]}`, value: fmt(p.acwr, 2) }]} />;
                }}
              />
              <Line dataKey="acwr" stroke="var(--text)" strokeWidth={2} isAnimationActive={false} connectNulls
                dot={(props: { cx?: number; cy?: number; payload?: { risk: string; day: string } }) => {
                  const { cx, cy, payload } = props;
                  if (cx == null || cy == null || !payload || (payload.risk !== 'high' && payload.risk !== 'caution')) return <g key={payload?.day} />;
                  return <circle key={payload.day} cx={cx} cy={cy} r={payload.risk === 'high' ? 5 : 4} fill="var(--warn)" stroke="var(--surface)" strokeWidth={2} />;
                }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: 'var(--good)', label: 'Estável 0,8–1,3' }, { color: 'var(--warn)', label: 'Subindo rápido > 1,3' }]} />
        <div style={{ marginTop: 12 }}>
          <h3 style={{ marginBottom: 6 }}>Períodos de carga subindo rápido</h3>
          {periods.length === 0 ? <p className="muted small">Nenhum dia com ACWR acima de 1,3 no período.</p> : (
            <ul className="list">
              {periods.map((p) => (
                <li key={p.start}>
                  <strong>{shortDay(p.start)}{p.days > 1 ? ` a ${shortDay(p.end)}` : ''}</strong> ({p.days} dia{p.days > 1 ? 's' : ''}) — {p.level === 'high' ? 'subindo muito rápido' : 'subindo rápido'}, pico de ACWR {fmt(p.peakAcwr, 2)} em {shortDay(p.peakDay)}.
                </li>
              ))}
            </ul>
          )}
          {load.weeklyJumps.length > 0 && <p className="small muted" style={{ marginTop: 8 }}>Semanas com carga mais de 30% acima da anterior: {load.weeklyJumps.map((w) => `${shortDay(w.weekStart)} (+${w.pct}%)`).join(', ')}.</p>}
        </div>
        <p className="tiny" style={{ marginTop: 10 }}>Meta-análises recentes mostram associação pequena e inconsistente entre ACWR e lesão: use como contexto da progressão, junto com sono, VFC e dores — não como previsão de lesão.</p>
      </Card>

      <Card info="zones" title="Distribuição por zonas de corrida" subtitle="Tempo em cada zona de FC (% da FCmáx)"
        right={zones.distribution !== 'indefinida' ? <Pill level={zones.distribution === 'polarizada' || zones.distribution === 'piramidal' ? 'good' : 'warn'}>{`Distribuição ${zones.distribution}`}</Pill> : undefined}>
        <h3 className="small muted" style={{ margin: '0 0 4px' }}>Por mês</h3>
        {zones.monthly.map((r) => <ZoneBar key={r.label} row={r} />)}
        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '10px 0' }} />
        <ZoneBar row={zones.last30} />
        <ZoneBar row={zones.easy} />
        <ZoneBar row={zones.long} />
        {zones.targets.map((t) => <ZoneBar key={t.label} row={t} />)}
        <Legend items={ZONES.map((_z, i) => ({ color: ZONE_COLORS[i], label: ZONE_NAMES[i] }))} />
        <ul className="list" style={{ marginTop: 12 }}>{zones.insights.map((t) => <li key={t}>{t}</li>)}</ul>
      </Card>

      <Card info="te" title="Efeito de treino" subtitle="TE aeróbico e anaeróbico por atividade · últimos 60 dias">
        {!te.hasData ? <p className="muted small">{te.suggestions[0]}</p> : (
          <>
            <div className="chart md">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={te.points} margin={{ top: 8, right: 8, bottom: 0, left: -24 }} barGap={2} barCategoryGap="20%">
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...axisProps} />
                  <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} {...axisProps} />
                  <ReferenceLine y={3} stroke="var(--text-3)" strokeDasharray="3 3" />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as (typeof te.points)[number];
                      return <Tip title={`${shortDay(p.day)} · ${p.km} km`} rows={[
                        { color: 'var(--s1)', name: 'TE aeróbico', value: fmt(p.aerobic) },
                        { color: 'var(--s2)', name: 'TE anaeróbico', value: fmt(p.anaerobic) },
                      ]} />;
                    }}
                  />
                  <Bar dataKey="aerobic" fill="var(--s1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="anaerobic" fill="var(--s2)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Legend items={[{ color: 'var(--s1)', label: 'Aeróbico' }, { color: 'var(--s2)', label: 'Anaeróbico' }]} />
            <div className="chart md" style={{ marginTop: 14 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={te.buckets} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 8 }} barGap={2}>
                  <XAxis type="number" allowDecimals={false} {...axisProps} />
                  <YAxis type="category" dataKey="label" width={130} {...axisProps} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof te.buckets)[number];
                    return <Tip title={p.label} rows={[{ color: 'var(--s1)', name: 'Aeróbico', value: `${p.aerobic} treinos` }, { color: 'var(--s2)', name: 'Anaeróbico', value: `${p.anaerobic} treinos` }]} />;
                  }} />
                  <Bar dataKey="aerobic" fill="var(--s1)" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                  <Bar dataKey="anaerobic" fill="var(--s2)" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <h3 style={{ margin: '12px 0 6px' }}>Como aumentar seu VO2máx</h3>
            <ul className="list">{te.suggestions.map((s) => <li key={s}>{s}</li>)}</ul>
          </>
        )}
      </Card>

    </>
  );
}
