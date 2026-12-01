import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState, Legend, PageHead, Pill, Skeleton, Tip, axisProps, fmt } from '../components/ui';
import { useData } from '../lib/data';
import { ZONES, type ZoneRow } from '../lib/analytics/training';
import { formatPace } from '../lib/analytics/race';
import { shortDay } from '../lib/analytics/util';

const ZONE_COLORS = ['var(--z1)', 'var(--z2)', 'var(--z3)', 'var(--z4)', 'var(--z5)'];
const ZONE_NAMES = ['Z1 Regenerativo', 'Z2 Aeróbio leve', 'Z3 Tempo', 'Z4 Limiar', 'Z5 VO2máx'];
const RISK_LABEL = { high: 'Risco alto', caution: 'Atenção', optimal: 'Ideal', low: 'Abaixo', unknown: '—' } as const;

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

export default function Training() {
  const { analysis, loading, isEmpty } = useData();
  const [range, setRange] = useState<30 | 60 | 120>(60);
  const { load, zones, te, pace } = analysis;
  const series = useMemo(() => load.series.slice(-range), [load.series, range]);
  const periods = load.periods.filter((p) => series.length && p.end >= series[0].day);

  if (loading) return <Skeleton h={300} />;
  if (isEmpty) return <><PageHead title="Treino" /><EmptyState /></>;
  const cur = load.current;

  return (
    <>
      <PageHead
        title="Treino"
        subtitle="Carga, intensidade, efeito de treino e ritmo"
        right={
          <div className="segment" role="group" aria-label="Período">
            {([30, 60, 120] as const).map((r) => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r} dias</button>)}
          </div>
        }
      />

      <Card title="Carga diária, aguda e crônica" subtitle="Aguda = média exponencial 7 dias · Crônica = 28 dias">
        {cur && (
          <div className="hero">
            <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(cur.acute, 0)}</div><div className="sub">carga aguda</div></div>
            <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(cur.chronic, 0)}</div><div className="sub">carga crônica</div></div>
            {load.monotony != null && <div><div className="big" style={{ fontSize: '1.8rem' }}>{fmt(load.monotony, 1)}</div><div className="sub">monotonia (7d)</div></div>}
          </div>
        )}
        <div className="chart lg">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barCategoryGap={1}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...axisProps} />
              <YAxis {...axisProps} />
              {periods.map((p) => (
                <ReferenceArea key={p.start} x1={p.start} x2={p.end} fill={p.level === 'high' ? 'var(--critical)' : 'var(--warn)'} fillOpacity={0.12} ifOverflow="hidden" />
              ))}
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof series)[number];
                  return <Tip title={shortDay(String(label))} rows={[
                    { color: 'var(--text-3)', name: 'Carga do dia', value: fmt(p.load, 0) },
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
        <Legend items={[{ color: 'var(--text-3)', label: 'Carga do dia' }, { color: 'var(--s2)', label: 'Aguda (7d)', kind: 'line' }, { color: 'var(--s1)', label: 'Crônica (28d)', kind: 'line' }, { color: 'var(--critical)', label: 'Período de risco' }]} />
      </Card>

      <Card title="Relação carga aguda : crônica (ACWR)" subtitle="Faixa ideal 0,8–1,3 · acima de 1,5 = risco elevado de fadiga/lesão"
        right={cur?.acwr != null ? <Pill level={cur.risk === 'high' ? 'alert' : cur.risk === 'caution' ? 'warn' : cur.risk === 'optimal' ? 'good' : 'info'}>{fmt(cur.acwr, 2)} · {RISK_LABEL[cur.risk]}</Pill> : undefined}>
        <div className="chart md">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <ReferenceArea y1={0.8} y2={1.3} fill="var(--good)" fillOpacity={0.1} />
              <ReferenceArea y1={1.3} y2={1.5} fill="var(--warn)" fillOpacity={0.12} />
              <ReferenceArea y1={1.5} y2={2.5} fill="var(--critical)" fillOpacity={0.1} />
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
                  return <circle key={payload.day} cx={cx} cy={cy} r={4} fill={payload.risk === 'high' ? 'var(--critical)' : 'var(--warn)'} stroke="var(--surface)" strokeWidth={2} />;
                }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: 'var(--good)', label: 'Ideal 0,8–1,3' }, { color: 'var(--warn)', label: 'Atenção 1,3–1,5' }, { color: 'var(--critical)', label: 'Risco > 1,5' }]} />
        <div style={{ marginTop: 12 }}>
          <h3 style={{ marginBottom: 6 }}>Períodos com risco elevado</h3>
          {periods.length === 0 ? <p className="muted small">Nenhum dia com ACWR acima de 1,3 no período. 👍</p> : (
            <ul className="list">
              {periods.map((p) => (
                <li key={p.start}>
                  <strong>{shortDay(p.start)}{p.days > 1 ? ` a ${shortDay(p.end)}` : ''}</strong> ({p.days} dia{p.days > 1 ? 's' : ''}) — {p.level === 'high' ? 'risco alto' : 'atenção'}, pico de ACWR {fmt(p.peakAcwr, 2)} em {shortDay(p.peakDay)}.
                </li>
              ))}
            </ul>
          )}
          {load.weeklyJumps.length > 0 && <p className="small muted" style={{ marginTop: 8 }}>Saltos de carga semanal acima de 30%: {load.weeklyJumps.map((w) => `semana de ${shortDay(w.weekStart)} (+${w.pct}%)`).join(', ')}.</p>}
        </div>
      </Card>

      <Card title="Distribuição por zonas de corrida" subtitle="Tempo em cada zona de FC">
        <h3 className="small muted" style={{ margin: '0 0 4px' }}>Por mês</h3>
        {zones.monthly.map((r) => <ZoneBar key={r.label} row={r} />)}
        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '10px 0' }} />
        <ZoneBar row={zones.last30} />
        <ZoneBar row={zones.easy} />
        <ZoneBar row={zones.long} />
        <ZoneBar row={zones.target} />
        <Legend items={ZONES.map((_z, i) => ({ color: ZONE_COLORS[i], label: ZONE_NAMES[i] }))} />
        <ul className="list" style={{ marginTop: 12 }}>{zones.insights.map((t) => <li key={t}>{t}</li>)}</ul>
      </Card>

      <Card title="Efeito de treino" subtitle="TE aeróbico e anaeróbico por atividade · últimos 60 dias">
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

      <Card title="Evolução de ritmo mensal" subtitle="Ritmo médio de todas as corridas e ritmo aeróbio (corridas em Z2)">
        <div className="chart md">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pace} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis reversed domain={['dataMin - 10', 'dataMax + 10']} tickFormatter={(v) => formatPace(Number(v))} {...axisProps} />
              <Tooltip
                cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof pace)[number];
                  return <Tip title={`${p.label} · ${p.km} km em ${p.runs} corridas`} rows={[
                    { color: 'var(--s1)', name: 'Ritmo médio', value: `${formatPace(p.pace ?? 0)} /km` },
                    { color: 'var(--s3)', name: 'Ritmo aeróbio (Z2)', value: p.aerobicPace ? `${formatPace(p.aerobicPace)} /km` : '—' },
                    { color: 'var(--text-3)', name: 'FC média', value: p.hr ? `${p.hr} bpm` : '—' },
                  ]} />;
                }}
              />
              <Line dataKey="pace" stroke="var(--s1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--s1)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
              <Line dataKey="aerobicPace" stroke="var(--s3)" strokeWidth={2} connectNulls dot={{ r: 4, fill: 'var(--s3)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: 'var(--s1)', label: 'Ritmo médio', kind: 'line' }, { color: 'var(--s3)', label: 'Ritmo aeróbio (Z2)', kind: 'line' }]} />
        {pace.length >= 2 && pace.at(-1)!.pace && pace[0].pace && (
          <p className="small muted" style={{ marginTop: 8 }}>
            {pace.at(-1)!.pace! < pace[0].pace! ? 'Ritmo médio melhorou' : 'Ritmo médio piorou'} {formatPace(Math.abs(pace[0].pace! - pace.at(-1)!.pace!))} /km desde {pace[0].label}
            {pace.at(-1)!.efficiency && pace[0].efficiency ? `; eficiência (m/min por bpm) ${pace.at(-1)!.efficiency! >= pace[0].efficiency! ? 'subiu' : 'caiu'} ${fmt(Math.abs((pace.at(-1)!.efficiency! / pace[0].efficiency! - 1) * 100))}%.` : '.'}
          </p>
        )}
        <details className="table-view">
          <summary>Ver tabela</summary>
          <div className="scroll-x">
            <table>
              <thead><tr><th>Mês</th><th>km</th><th>Corridas</th><th>Ritmo</th><th>Ritmo Z2</th><th>FC</th></tr></thead>
              <tbody>{pace.map((p) => <tr key={p.month}><td>{p.label}</td><td>{p.km}</td><td>{p.runs}</td><td>{formatPace(p.pace ?? 0)}</td><td>{p.aerobicPace ? formatPace(p.aerobicPace) : '—'}</td><td>{p.hr ?? '—'}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Card>
    </>
  );
}
