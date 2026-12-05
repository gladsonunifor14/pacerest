import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState, Legend, PageHead, Skeleton, Tip, axisProps, fmt } from '../components/ui';
import { IconAlert, IconCheck, IconInfo } from '../components/Icons';
import { useData } from '../lib/data';
import type { Baseline, RecoveryDay } from '../lib/analytics/recovery';
import type { MetricId } from '../lib/metrics-info';
import { shortDay } from '../lib/analytics/util';

const SLEEP = { deep: '#262f8a', rem: '#6c76e8', light: '#c3c7f7' }; // rampa sequencial índigo (Rest): profundo → leve

/** Média do período exibido (ignora dias sem dado). */
function periodMean<T>(data: T[], pick: (d: T) => number | null | undefined): number | null {
  const xs = data.map(pick).filter((x): x is number => x != null && isFinite(x));
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/** Rótulo da média: acima da linha tracejada, alinhado à direita (o Recharts injeta o viewBox). */
function MeanLabel({ viewBox, text }: { viewBox?: { x: number; y: number; width: number }; text: string }) {
  if (!viewBox) return null;
  return (
    <text x={viewBox.x + viewBox.width - 2} y={viewBox.y - 5} textAnchor="end" fontSize={11} fontWeight={700}
      fill="var(--text)" style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 4, strokeLinejoin: 'round' }}>
      {text}
    </text>
  );
}

/** Linha tracejada da média do período, com o valor por cima, do lado direito. */
function meanLine(value: number | null, color: string, text: string) {
  if (value == null) return null;
  return <ReferenceLine y={value} stroke={color} strokeWidth={1.5} strokeDasharray="6 4" ifOverflow="extendDomain" label={<MeanLabel text={text} />} />;
}

/** Referência fixa (meta/limite): linha fina contínua, para não confundir com a média tracejada.
 *  O texto da referência fica na legenda abaixo do gráfico (dentro dele colidia com os dados). */
function targetLine(y: number) {
  return <ReferenceLine y={y} stroke="var(--text-3)" strokeOpacity={0.7} />;
}

const unitSuffix = (unit: string) => (!unit ? '' : unit === '%' ? '%' : ` ${unit}`);

function BaselineNote({ b, unit, goodWhenUp = true }: { b: Baseline | null; unit: string; goodWhenUp?: boolean }) {
  if (!b) return <p className="tiny">Linha de base indisponível (mínimo de 7 dias).</p>;
  const diff = b.recent - b.mean;
  const good = Math.abs(b.z) < 0.5 ? null : diff > 0 === goodWhenUp;
  return (
    <p className="tiny">
      Média 7 dias <strong style={{ color: 'var(--text)' }}>{fmt(b.recent)} {unit}</strong> · linha de base {fmt(b.mean)} {unit}{' '}
      <span className={`delta ${good == null ? 'flat' : good ? 'up' : 'down'}`}>({diff > 0 ? '+' : ''}{fmt(b.deltaPct)}%)</span>
    </p>
  );
}

function Mini({ info, title, data, k, color, unit, digits = 0, domain, refY, b, goodWhenUp }: {
  info?: MetricId; title: string; data: RecoveryDay[]; k: keyof RecoveryDay; color: string; unit: string; digits?: number;
  domain?: [number | string, number | string]; refY?: number; b: Baseline | null; goodWhenUp?: boolean;
}) {
  const has = data.some((d) => d[k] != null);
  const avg = periodMean(data, (d) => d[k] as number | null);
  return (
    <Card info={info} title={title}>
      {!has ? <p className="muted small">Sem dados no período.</p> : (
        <>
          <div className="chart sm">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 16, right: 6, bottom: 0, left: -24 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={36} {...axisProps} />
                <YAxis domain={domain ?? ['dataMin - 2', 'dataMax + 2']} tickFormatter={(v) => Number(v).toFixed(digits)} {...axisProps} />
                {refY != null && targetLine(refY)}
                <Tooltip cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }} content={({ active, payload, label }) =>
                  active && payload?.length ? <Tip title={shortDay(String(label))} rows={[{ color, name: title, value: `${fmt(payload[0].value as number, digits)} ${unit}` }]} /> : null} />
                <Line dataKey={k as string} stroke={color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                {meanLine(avg, color, `média ${fmt(avg, digits)}${unitSuffix(unit)}`)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <BaselineNote b={b} unit={unit} goodWhenUp={goodWhenUp} />
          <p className="tiny">Tracejada: média dos 30 dias{refY != null ? ` · linha contínua: referência de ${refY}${unitSuffix(unit)}` : ''}.</p>
        </>
      )}
    </Card>
  );
}

export default function Recovery() {
  const { analysis, loading, isEmpty } = useData();
  if (loading) return <Skeleton h={300} />;
  if (isEmpty) return <><PageHead title="Recovery" /><EmptyState /></>;
  const r = analysis.recovery;
  const v = r.verdict;
  const VIcon = v.level === 'good' ? IconCheck : v.level === 'unknown' ? IconInfo : IconAlert;
  const bb = r.days.map((d) => ({ ...d, bbRange: d.bbLow != null && d.bbHigh != null ? [d.bbLow, d.bbHigh] : null }));

  return (
    <>
      <PageHead title="Recovery" subtitle="Seu descanso está acompanhando a carga de treino? · últimos 30 dias" />

      <div className={`verdict ${v.level}`} role="status">
        <VIcon />
        <div>
          <h2>{v.title}</h2>
          <ul className="list" style={{ marginTop: 6 }}>{v.reasons.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      </div>
      {r.actions.length + r.notes.length > 0 && (
        <Card title="O que fazer agora" className="section">
          <ul className="list">{[...r.actions, ...r.notes].map((t) => <li key={t}>{t}</li>)}</ul>
        </Card>
      )}

      <Card info="recovery" title="Recuperação × carga" subtitle="Índice de recuperação (VFC, FC de repouso, sono e estresse vs. sua base) e carga aguda — mesmos dias">
        <div className="chart sm">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={r.days} syncId="rl" margin={{ top: 16, right: 6, bottom: 0, left: -24 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" hide />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} {...axisProps} />
              {targetLine(50)}
              <Tooltip cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }} content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as RecoveryDay;
                return <Tip title={shortDay(String(label))} rows={[{ color: 'var(--s3)', name: 'Índice de recuperação', value: fmt(p.recoveryIndex, 0) }, { color: 'var(--s2)', name: 'Carga aguda', value: fmt(p.acute, 0) }]} />;
              }} />
              <Line dataKey="recoveryIndex" stroke="var(--s3)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              {meanLine(periodMean(r.days, (d) => d.recoveryIndex), 'var(--s3)', `média ${fmt(periodMean(r.days, (d) => d.recoveryIndex), 0)}`)}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="chart sm">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={r.days} syncId="rl" margin={{ top: 6, right: 6, bottom: 0, left: -24 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={36} {...axisProps} />
              <YAxis {...axisProps} />
              <Tooltip cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }} content={() => null} />
              <Area dataKey="acute" stroke="var(--s2)" strokeWidth={2} fill="var(--s2)" fillOpacity={0.15} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: 'var(--s3)', label: 'Índice de recuperação', kind: 'line' }, { color: 'var(--s3)', label: 'Média dos 30 dias', kind: 'dash' }, { color: 'var(--text-3)', label: '50 = sua média de 60 dias', kind: 'line' }, { color: 'var(--s2)', label: 'Carga aguda (7d)', kind: 'line' }]} />
        <p className="tiny" style={{ marginTop: 6 }}>Quando a carga sobe e o índice cai abaixo de 50 por vários dias, o descanso não está acompanhando o treino.</p>
      </Card>

      <Card info="sleep" title="Sono" subtitle={`Média 7 dias: ${fmt(r.sleep.avgH)} h · profundo ${fmt(r.sleep.deepPct, 0)}% · REM ${fmt(r.sleep.remPct, 0)}% (fases estimadas pelo relógio)${r.sleep.score != null ? ` · pontuação ${r.sleep.score}` : ''}`}>
        <div className="chart md">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={r.days} margin={{ top: 16, right: 6, bottom: 0, left: -24 }} barCategoryGap="18%">
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={36} {...axisProps} />
              <YAxis domain={[0, 10]} ticks={[0, 3, 6, 7, 9]} {...axisProps} />
              {targetLine(7)}
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as RecoveryDay;
                return <Tip title={`${shortDay(String(label))} · ${fmt(p.sleepH)} h${p.sleepScore != null ? ` · ${p.sleepScore} pts` : ''}`} rows={[
                  { color: SLEEP.deep, name: 'Profundo', value: `${fmt(p.deepH)} h` },
                  { color: SLEEP.rem, name: 'REM', value: `${fmt(p.remH)} h` },
                  { color: SLEEP.light, name: 'Leve', value: `${fmt(p.lightH ?? (p.sleepH != null ? p.sleepH - (p.deepH ?? 0) - (p.remH ?? 0) : null))} h` },
                ]} />;
              }} />
              <Bar dataKey="deepH" stackId="s" fill={SLEEP.deep} isAnimationActive={false} />
              <Bar dataKey="remH" stackId="s" fill={SLEEP.rem} isAnimationActive={false} />
              <Bar dataKey="lightH" stackId="s" fill={SLEEP.light} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              {meanLine(periodMean(r.days, (d) => d.sleepH), 'var(--text)', `média ${fmt(periodMean(r.days, (d) => d.sleepH))} h`)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <Legend items={[{ color: SLEEP.deep, label: 'Profundo' }, { color: SLEEP.rem, label: 'REM' }, { color: SLEEP.light, label: 'Leve' }, { color: 'var(--text)', label: 'Média dos 30 dias', kind: 'dash' }, { color: 'var(--text-3)', label: 'Meta de 7 h', kind: 'line' }]} />
      </Card>

      <div className="grid grid-3 section">
        <Card info="hrv" title="VFC noturna">
          {r.days.some((d) => d.hrv != null) ? (
            <>
              <div className="chart sm">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={r.days.map((d) => ({ ...d, band: d.hrvLo != null ? [d.hrvLo, d.hrvHi] : null }))} margin={{ top: 16, right: 6, bottom: 0, left: -24 }}>
                    <CartesianGrid stroke="var(--grid)" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={36} {...axisProps} />
                    <YAxis domain={['dataMin - 5', 'dataMax + 5']} {...axisProps} />
                    <Tooltip cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }} content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as RecoveryDay;
                      return <Tip title={shortDay(String(label))} rows={[{ color: 'var(--s1)', name: 'VFC', value: `${fmt(p.hrv, 0)} ms` }, { color: 'var(--band)', name: 'Faixa normal (21d)', value: p.hrvLo != null ? `${p.hrvLo}–${p.hrvHi}` : '—' }]} />;
                    }} />
                    <Area dataKey="band" stroke="none" fill="var(--s1)" fillOpacity={0.14} isAnimationActive={false} connectNulls />
                    <Line dataKey="hrv" stroke="var(--s1)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                    {meanLine(periodMean(r.days, (d) => d.hrv), 'var(--s1)', `média ${fmt(periodMean(r.days, (d) => d.hrv), 0)} ms`)}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <BaselineNote b={r.hrv} unit="ms" />
              <p className="tiny">Tracejada: média dos 30 dias · faixa: sua variação normal (21 dias).</p>
            </>
          ) : <p className="muted small">Sem dados no período.</p>}
        </Card>
        <Mini info="rhr" title="FC de repouso" data={r.days} k="rhr" color="var(--s2)" unit="bpm" b={r.rhr} goodWhenUp={false} />
        <Mini info="spo2" title="Oximetria (SpO2)" data={r.days} k="spo2" color="var(--s1)" unit="%" digits={0} domain={[88, 100]} refY={95} b={r.spo2} />
        <Mini info="resp" title="Respiração" data={r.days} k="resp" color="var(--s3)" unit="rpm" digits={0} b={r.resp} goodWhenUp={false} />
        <Mini info="stress" title="Estresse" data={r.days} k="stress" color="var(--s2)" unit="" domain={[0, 100]} refY={25} b={r.stress} goodWhenUp={false} />
        <Card info="bodyBattery" title="Body Battery">
          {bb.some((d) => d.bbRange) ? (
            <>
              <div className="chart sm">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bb} margin={{ top: 16, right: 6, bottom: 0, left: -24 }} barCategoryGap="25%">
                    <CartesianGrid stroke="var(--grid)" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={36} {...axisProps} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} {...axisProps} />
                    <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as RecoveryDay;
                      return <Tip title={shortDay(String(label))} rows={[{ color: 'var(--s3)', name: 'Máximo', value: fmt(p.bbHigh, 0) }, { color: 'var(--s3)', name: 'Mínimo', value: fmt(p.bbLow, 0) }]} />;
                    }} />
                    <Bar dataKey="bbRange" fill="var(--s3)" radius={[3, 3, 3, 3]} isAnimationActive={false} />
                    {meanLine(periodMean(r.days, (d) => d.bbHigh), 'var(--text)', `média do pico ${fmt(periodMean(r.days, (d) => d.bbHigh), 0)}`)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <BaselineNote b={r.bbHigh} unit="(pico)" />
              <p className="tiny">Barras: mínimo e máximo do dia · tracejada: média do pico nos 30 dias.</p>
            </>
          ) : <p className="muted small">Sem dados no período.</p>}
        </Card>
      </div>
    </>
  );
}
