import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts';
import { IconAlert, IconCheck, IconInfo, IconLogo, IconUpload } from './Icons';
import { METRICS, type MetricId } from '../lib/metrics-info';
import { useMetricTip } from '../lib/onboarding';

export function Brand() {
  return <span className="brand"><IconLogo className="brand-mark" /><span>Pace<em>Rest</em></span></span>;
}

export function PageHead({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="page-head">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h1>{title}</h1>
        {right}
      </div>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );
}

type Tip = ReturnType<typeof useMetricTip>;

/** Botão "i" que abre a explicação da métrica. */
export function InfoButton({ tip, title }: { tip: Tip; title: string }) {
  if (!tip.enabled) return null;
  return (
    <button type="button" className={`info-btn ${tip.open ? 'on' : ''}`} onClick={tip.toggle} aria-expanded={tip.open} aria-label={`O que é ${title}?`} title={`O que é ${title}?`}>
      <IconInfo width={16} height={16} />
    </button>
  );
}

/** Explicação da métrica: o que é, como calculamos e como ler. Na primeira vez aparece aberta. */
export function InfoPanel({ id, tip }: { id?: MetricId; tip: Tip }) {
  if (!id || !tip.open) return null;
  const m = METRICS[id];
  return (
    <div className="info-panel" role="note" aria-label={`Sobre ${m.title}`}>
      {tip.firstUse && <span className="info-new">Primeira vez aqui · {m.title}</span>}
      <p><strong>O que é.</strong> {m.what}</p>
      <p><strong>Como calculamos.</strong> {m.how}</p>
      <p><strong>Como ler.</strong> {m.read}</p>
      <div className="info-actions">
        <button type="button" className="btn" onClick={tip.dismiss}>Entendi</button>
        {tip.firstUse && <button type="button" className="btn link" onClick={tip.skipAll}>Pular todas as explicações</button>}
      </div>
    </div>
  );
}

export function Card({ title, subtitle, right, children, className = '', info }: { title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; className?: string; info?: MetricId }) {
  const tip = useMetricTip(info);
  return (
    <section className={`card ${className}`}>
      {(title || right || info) && (
        <div className="card-head">
          <div>{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}</div>
          {(right || info) && <div className="card-head-right">{right}<InfoButton tip={tip} title={info ? METRICS[info].title : ''} /></div>}
        </div>
      )}
      <InfoPanel id={info} tip={tip} />
      {children}
    </section>
  );
}

/** Variação com seta e cor semântica. `goodWhenUp=false` inverte (ex.: FC de repouso). */
export function Delta({ value, unit = '', goodWhenUp = true, suffix = '', digits = 1 }: { value: number | null; unit?: string; goodWhenUp?: boolean; suffix?: string; digits?: number }) {
  if (value == null) return <span className="delta flat">sem comparação</span>;
  const flat = Math.abs(value) < 10 ** -digits / 2;
  const good = value > 0 === goodWhenUp;
  const cls = flat ? 'flat' : good ? 'up' : 'down';
  const arrow = flat ? '→' : value > 0 ? '▲' : '▼';
  const txt = `${value > 0 ? '+' : ''}${value.toLocaleString('pt-BR', { maximumFractionDigits: digits })}${unit}`;
  return <span className={`delta ${cls}`}><span aria-hidden>{arrow}</span>{txt}{suffix && <span style={{ fontWeight: 500, color: 'var(--text-3)' }}>&nbsp;{suffix}</span>}</span>;
}

export function Sparkline({ data, color = 'var(--accent)' }: { data: { day: string; v: number | null }[]; color?: string }) {
  if (data.filter((d) => d.v != null).length < 2) return <div className="spark" />;
  return (
    <div className="spark" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Pill({ level, children }: { level: 'good' | 'warn' | 'alert' | 'info' | 'serious'; children: ReactNode }) {
  const Icon = level === 'good' ? IconCheck : level === 'info' ? IconInfo : IconAlert;
  return <span className={`pill ${level}`}><Icon width={13} height={13} />{children}</span>;
}

export function EmptyState({ text = 'Importe seus dados do Garmin para ver esta análise.' }: { text?: string }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 28 }}>
      <p className="muted" style={{ marginBottom: 14 }}>{text}</p>
      <Link to="/importar" className="btn"><IconUpload width={18} height={18} />Importar dados</Link>
    </div>
  );
}

export function Skeleton({ h = 120 }: { h?: number }) {
  return <div className="skeleton" style={{ height: h }} aria-hidden />;
}

export interface TipRow { color: string; name: string; value: string; dash?: boolean }
/** Tooltip padrão (texto nas cores de texto; a cor só no marcador). */
export function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="tt" role="status">
      <b>{title}</b>
      {rows.map((r) => (
        <div key={r.name}><i style={{ background: r.color }} />{r.name}<strong>{r.value}</strong></div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; kind?: 'box' | 'line' | 'dash' }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          <i className={i.kind === 'line' ? 'line' : i.kind === 'dash' ? 'dash' : ''} style={i.kind === 'dash' ? { borderColor: i.color } : { background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export const axisProps = {
  tick: { fill: 'var(--text-3)', fontSize: 11 },
  axisLine: false,
  tickLine: false,
} as const;

export const fmt = (v: number | null | undefined, digits = 1, unit = '') =>
  v == null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })}${unit}`;
