import { Area, ComposedChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState, InfoButton, InfoPanel, Legend, PageHead, Pill, Skeleton, Tip, axisProps, fmt } from '../components/ui';
import { useMetricTip } from '../lib/onboarding';

function RacesHead() {
  const tip = useMetricTip('races');
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <h2>Previsão de provas</h2>
        <InfoButton tip={tip} title="previsões de prova" />
      </div>
      <InfoPanel id="races" tip={tip} />
    </>
  );
}
import { useData } from '../lib/data';
import { formatDuration, formatPace } from '../lib/analytics/race';
import { shortDay } from '../lib/analytics/util';

function corrText(r: number | null, what: string, goodSign: 1 | -1) {
  if (r == null) return `${what}: dados insuficientes`;
  const a = Math.abs(r);
  const strength = a >= 0.7 ? 'forte' : a >= 0.4 ? 'moderada' : 'fraca';
  const favorable = Math.sign(r) === goodSign;
  return `${what}: correlação ${strength} (r = ${r.toLocaleString('pt-BR')})${a >= 0.4 ? (favorable ? ' — evolução coerente' : ' — sinal contrário, observe') : ''}`;
}

export default function Races() {
  const { analysis, loading, isEmpty, asOf } = useData();
  if (loading) return <Skeleton h={300} />;
  if (isEmpty) return <><PageHead title="Provas" /><EmptyState /></>;
  const { vo2, races, raceInfo } = analysis;

  return (
    <>
      <PageHead title="Provas" subtitle="Previsão de VO2máx e tempos de prova para os próximos 30 dias" />

      <Card info="vo2Forecast" title="VO2máx — previsão 30 dias" subtitle="Tendência estatística + correlação com ritmo e FC" right={<Pill level={vo2.confidence === 'alta' ? 'good' : vo2.confidence === 'média' ? 'info' : 'warn'}>Confiança {vo2.confidence}</Pill>}>
        {vo2.note ? <p className="muted">{vo2.note}</p> : (
          <>
            <div className="hero">
              <div><div className="big">{fmt(vo2.in30)}</div><div className="sub">previsto em 30 dias</div></div>
              <div><div style={{ fontSize: '1.3rem', fontWeight: 800 }}>{vo2.delta30 != null && vo2.delta30 > 0 ? '+' : ''}{fmt(vo2.delta30)}</div><div className="sub">vs atual ({fmt(vo2.current)})</div></div>
              <div><div style={{ fontSize: '1.3rem', fontWeight: 800 }}>{vo2.slopePerWeek != null && vo2.slopePerWeek > 0 ? '+' : ''}{fmt(vo2.slopePerWeek, 2)}</div><div className="sub">por semana</div></div>
            </div>
            <div className="chart lg">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={vo2.points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={28} {...axisProps} />
                  <YAxis domain={['dataMin - 1', 'dataMax + 1']} tickFormatter={(v) => Number(v).toFixed(0)} {...axisProps} />
                  <Tooltip
                    cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as (typeof vo2.points)[number];
                      const rows = [];
                      if (p.actual != null) rows.push({ color: 'var(--accent)', name: 'VO2máx medido', value: fmt(p.actual) });
                      if (p.forecast != null && p.day > asOf) rows.push({ color: 'var(--accent)', name: 'Previsão', value: fmt(p.forecast) });
                      if (p.band && p.day > asOf) rows.push({ color: 'var(--band)', name: 'Intervalo 95%', value: `${fmt(p.band[0])}–${fmt(p.band[1])}` });
                      return <Tip title={shortDay(String(label))} rows={rows} />;
                    }}
                  />
                  <Area dataKey="band" stroke="none" fill="var(--band)" isAnimationActive={false} connectNulls />
                  <ReferenceLine x={asOf} stroke="var(--text-3)" strokeDasharray="2 4" label={{ value: 'hoje', position: 'insideTopLeft', fill: 'var(--text-3)', fontSize: 11 }} />
                  <Line dataKey="actual" stroke="var(--accent)" strokeWidth={2} dot={{ r: 2.5, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 1 }} connectNulls isAnimationActive={false} />
                  <Line dataKey="forecast" stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <Legend items={[{ color: 'var(--accent)', label: 'Medido', kind: 'line' }, { color: 'var(--accent)', label: 'Previsão', kind: 'dash' }, { color: 'var(--band)', label: 'Intervalo de 95%' }]} />
            <ul className="list" style={{ marginTop: 12 }}>
              <li>{corrText(vo2.corr.pace, 'VO2máx × ritmo semanal', -1)}</li>
              <li>{corrText(vo2.corr.hr, 'VO2máx × FC média', -1)}</li>
              <li>{corrText(vo2.corr.efficiency, 'VO2máx × eficiência (velocidade/FC)', 1)}</li>
              {vo2.efficiencyTrendPct != null && <li>Eficiência aeróbia {vo2.efficiencyTrendPct >= 0 ? 'subiu' : 'caiu'} {fmt(Math.abs(vo2.efficiencyTrendPct))}% em 60 dias — {vo2.efficiencyTrendPct >= 0 ? 'você corre mais rápido com a mesma FC.' : 'mesma FC rendendo menos velocidade; cheque fadiga e calor.'}</li>}
            </ul>
            <p className="tiny" style={{ marginTop: 10 }}>Modelo: regressão linear do VO2máx (60 dias, R² = {fmt(vo2.r2Trend, 2)}) combinada com a regressão VO2máx × eficiência aeróbia semanal, ponderadas pelo R², com variação limitada a ±1,5 ml/kg/min por mês.</p>
          </>
        )}
      </Card>

      <div className="section">
        <RacesHead />
        <p className="tiny" style={{ margin: '-6px 0 10px' }}>
          VDOT de Jack Daniels {raceInfo.effort
            ? `combinando o VO2máx do relógio (${fmt(raceInfo.vo2)}) com seu melhor esforço forte dos últimos 90 dias (${fmt(raceInfo.effort.km)} km em ${formatDuration(raceInfo.effort.seconds)} em ${shortDay(raceInfo.effort.day)}, VDOT ${fmt(raceInfo.effort.vdot)})`
            : `a partir do VO2máx do relógio${raceInfo.vo2 != null ? ` (${fmt(raceInfo.vo2)})` : ''}; registre treinos fortes (tempo run, provas) para calibrar com seu desempenho real`}.
          {raceInfo.weeklyKm != null ? ` Meia e maratona corrigidas pelo seu volume (${fmt(raceInfo.weeklyKm)} km/semana nas últimas 8 semanas).` : ''} Evolução comparada a 30 dias atrás.
        </p>
        <div className="grid grid-3">
          {races.map((r) => {
            const improved = r.deltaS != null && r.deltaS < 0;
            return (
              <div key={r.key} className="card race-card">
                <div className="card-head" style={{ marginBottom: 4 }}>
                  <h3>{r.label}</h3>
                  {r.deltaS != null && (
                    <span className={`delta ${r.deltaS === 0 ? 'flat' : improved ? 'up' : 'down'}`}>
                      {r.deltaS === 0 ? '→' : improved ? '▼' : '▲'} {improved ? '−' : r.deltaS === 0 ? '' : '+'}{formatDuration(Math.abs(r.deltaS))} ({r.deltaPct! > 0 ? '+' : ''}{fmt(r.deltaPct)}%)
                    </span>
                  )}
                </div>
                <div className="time">{r.now ? formatDuration(r.now) : '—'}</div>
                <div className="pace">{r.now ? `${formatPace(r.now / (r.meters / 1000))} /km` : ''}{r.in30 ? ` · em 30 dias: ${formatDuration(r.in30)}` : ''}</div>
                {r.lo != null && r.hi != null && <div className="tiny">Faixa provável: {formatDuration(r.lo)} – {formatDuration(r.hi)}{r.volumeAdjPct > 0 ? ` · +${fmt(r.volumeAdjPct)}% pelo volume` : ''}</div>}
                <div className="chart sm" style={{ marginTop: 6 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={r.series} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
                      <YAxis hide reversed domain={['dataMin - 10', 'dataMax + 10']} />
                      <XAxis dataKey="day" hide />
                      <ReferenceLine x={asOf} stroke="var(--grid)" />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (!active || !payload?.length) return null;
                          const p = payload[0].payload as (typeof r.series)[number];
                          const v = p.t ?? p.f;
                          return v ? <Tip title={shortDay(String(label))} rows={[{ color: 'var(--accent)', name: p.t ? 'Previsto no dia' : 'Projeção', value: formatDuration(v) }]} /> : null;
                        }}
                      />
                      <Line dataKey="t" stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                      <Line dataKey="f" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="tiny">{r.deltaS == null ? 'Sem dado de 30 dias atrás para comparar.' : improved ? `Melhorou ${formatDuration(Math.abs(r.deltaS))} em 30 dias.` : r.deltaS === 0 ? 'Estável nos últimos 30 dias.' : `Piorou ${formatDuration(r.deltaS)} em 30 dias.`} Linha tracejada = projeção.</p>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
