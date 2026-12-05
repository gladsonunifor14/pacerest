import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, Delta, EmptyState, InfoButton, InfoPanel, PageHead, Pill, Skeleton, Sparkline, fmt } from '../components/ui';
import { IconAlert, IconBed, IconBolt, IconCheck, IconHeart, IconInfo, IconLungs, IconPause, IconPulse, IconRoute } from '../components/Icons';
import { useData } from '../lib/data';
import SportsSummary from '../components/SportsSummary';
import type { RecoKind } from '../lib/analytics/home';
import { METRICS, type MetricId } from '../lib/metrics-info';
import { useMetricTip } from '../lib/onboarding';

function MetricTile({ info, icon, label, children }: { info: MetricId; icon: ReactNode; label: string; children: ReactNode }) {
  const tip = useMetricTip(info);
  return (
    <div className={`card metric ${tip.open ? 'open' : ''}`}>
      <span className="label"><span>{icon}{label}</span><InfoButton tip={tip} title={METRICS[info].title} /></span>
      <InfoPanel id={info} tip={tip} />
      {children}
    </div>
  );
}

/** Primeiros passos: some quando tudo estiver feito ou quando a pessoa dispensar. */
function FirstSteps() {
  const { isEmpty, profile, dataset, markTipsSeen } = useData();
  const seen = new Set(profile?.seen_tips ?? []);
  if (!profile || seen.has('first-steps')) return null;
  const steps: { done: boolean; text: ReactNode }[] = [
    { done: !isEmpty, text: <><Link to="/perfil">Conectar o relógio</Link> ou <Link to="/importar">importar arquivos</Link></> },
    { done: seen.has('races'), text: <>Ver suas <Link to="/provas">previsões de prova</Link></> },
    { done: seen.has('recovery'), text: <>Entender sua <Link to="/recovery">recuperação</Link></> },
    { done: dataset.activities.some((a) => a.rpe_source === 'manual'), text: <>Avaliar o esforço (RPE) de um treino em <Link to="/treino">Treino</Link></> },
    { done: profile.report_email === true, text: <>Ativar o <Link to="/perfil">relatório semanal</Link> por e-mail</> },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  return (
    <Card title="Primeiros passos" subtitle={`${done} de ${steps.length} concluídos`} right={<button className="btn link" onClick={() => markTipsSeen(['first-steps'])}>Dispensar</button>} className="section">
      <ul className="checklist">
        {steps.map((x, i) => (
          <li key={i} className={x.done ? 'done' : ''}>{x.done ? <IconCheck width={18} height={18} style={{ color: 'var(--good)' }} /> : <span className="dot" aria-hidden />}<span>{x.text}</span>{x.done && <span className="sr-only">(concluído)</span>}</li>
        ))}
      </ul>
    </Card>
  );
}

const KIND_LABEL: Record<RecoKind, string> = { treino: 'Treino', pausa: 'Pausa', descanso: 'Descanso', sono: 'Sono' };
const KIND_ICON: Record<RecoKind, typeof IconBolt> = { treino: IconBolt, pausa: IconPause, descanso: IconHeart, sono: IconBed };
const LEVEL_LABEL = { alert: 'Alerta', warn: 'Atenção', info: 'Dica', good: 'Ok' } as const;

export default function Home() {
  const { analysis, loading, isEmpty, profile } = useData();
  const [filter, setFilter] = useState<RecoKind | 'all'>('all');
  if (loading) return <div className="grid grid-4"><Skeleton /><Skeleton /><Skeleton /><Skeleton /></div>;

  const { cards, recos } = analysis;
  const first = profile?.full_name.split(' ')[0];
  const shown = recos.filter((r) => filter === 'all' || r.kind === filter);

  return (
    <>
      <PageHead title={first ? `Olá, ${first}` : 'Início'} subtitle="Seu resumo dos últimos 30 dias" />
      <FirstSteps />
      {isEmpty ? <EmptyState /> : (
        <>
          <div className="grid grid-4">
            <MetricTile info="vo2" icon={<IconLungs width={15} height={15} />} label="VO2 Máx">
              <span className="value">{fmt(cards.vo2.value)}<span className="unit">ml/kg/min</span></span>
              <Delta value={cards.vo2.delta} suffix="vs 30 dias" />
              <Sparkline data={cards.vo2.spark} />
            </MetricTile>
            <MetricTile info="hrv" icon={<IconPulse width={15} height={15} />} label="VFC Noturna">
              <span className="value">{fmt(cards.hrv.value, 0)}<span className="unit">ms</span></span>
              <Delta value={cards.hrv.delta} unit=" ms" digits={0} suffix="média 7d" />
              <Sparkline data={cards.hrv.spark} color="var(--s1)" />
            </MetricTile>
            <MetricTile info="rhr" icon={<IconHeart width={15} height={15} />} label="FC de Repouso">
              <span className="value">{fmt(cards.rhr.value, 0)}<span className="unit">bpm</span></span>
              <Delta value={cards.rhr.delta} unit=" bpm" goodWhenUp={false} digits={0} suffix="média 7d" />
              <Sparkline data={cards.rhr.spark} color="var(--s2)" />
            </MetricTile>
            <MetricTile info="volume" icon={<IconRoute width={15} height={15} />} label="Volume 30 dias">
              <span className="value">{fmt(cards.volume.value, 0)}<span className="unit">km</span></span>
              <Delta value={cards.volume.delta} unit=" km" digits={0} suffix={`${cards.volume.runs} corridas`} />
              <Sparkline data={cards.volume.spark} color="var(--s3)" />
            </MetricTile>
          </div>

          <div className="section"><SportsSummary sports={analysis.sports} /></div>

          <div className="section">
            <Card
              info="recos"
              title="Recomendações"
              subtitle="Treinos, pausas, descanso e sono — atualizadas a cada importação"
            >
              <div className="segment" role="group" aria-label="Filtrar recomendações" style={{ marginBottom: 14 }}>
                {(['all', 'treino', 'pausa', 'descanso', 'sono'] as const).map((k) => (
                  <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? 'Todas' : KIND_LABEL[k]}</button>
                ))}
              </div>
              {shown.length === 0 && <p className="muted small">Nada a destacar nesta categoria agora. <IconCheck width={14} height={14} /></p>}
              {shown.map((r, i) => {
                const Icon = KIND_ICON[r.kind];
                return (
                  <div key={i} className={`reco ${r.level}`}>
                    <div className="reco-icon"><Icon /></div>
                    <div>
                      <h3>{r.title} <Pill level={r.level}>{LEVEL_LABEL[r.level]}</Pill></h3>
                      <p>{r.text}</p>
                    </div>
                  </div>
                );
              })}
            </Card>
          </div>
          <p className="tiny" style={{ marginTop: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
            {recos.some((r) => r.level === 'alert') ? <IconAlert width={14} height={14} /> : <IconInfo width={14} height={14} />}
            Recomendações educativas, não substituem orientação médica ou de treinador.
          </p>
        </>
      )}
    </>
  );
}
