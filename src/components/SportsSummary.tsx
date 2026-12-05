import { Card, fmt } from './ui';
import { SPORTS, type SportSummary } from '../lib/analytics/sport';
import { formatPace } from '../lib/analytics/race';

const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);

function paceText(s: SportSummary) {
  if (s.pace == null) return null;
  if (s.key === 'run') return `${formatPace(s.pace)} /km`;
  if (s.key === 'swim') return `${formatPace(s.pace)} /100 m`;
  if (s.key === 'bike') return `${fmt(s.pace)} km/h`;
  return null;
}

/** Cartão "Esportes · 30 dias": sessões, tempo, distância, ritmo, RPE e fatia da carga por esporte. */
export default function SportsSummary({ sports }: { sports: SportSummary[] }) {
  const shown = sports.filter((s) => s.sessions > 0);
  if (!shown.length) return null;
  return (
    <Card info="sports" title="Esportes" subtitle="Últimos 30 dias · carga = esforço percebido (RPE) × duração">
      <div className="sport-share" role="img" aria-label={shown.map((s) => `${s.label} ${s.loadShare}% da carga`).join(', ')}>
        {shown.map((s) => <div key={s.key} style={{ width: `${s.loadShare}%`, background: SPORTS.find((x) => x.key === s.key)!.color }} title={`${s.label}: ${s.loadShare}%`} />)}
      </div>
      <div className="sport-grid">
        {shown.map((s) => {
          const color = SPORTS.find((x) => x.key === s.key)!.color;
          const pace = paceText(s);
          const diff = s.sessions - s.prev.sessions;
          return (
            <div key={s.key} className="sport-tile">
              <div className="sport-name"><i style={{ background: color }} />{s.label}<span className="tiny">{s.loadShare}% da carga</span></div>
              <div className="sport-main">{s.sessions}<span className="unit">{s.sessions === 1 ? 'sessão' : 'sessões'}</span></div>
              <div className="tiny">{diff === 0 ? 'igual aos 30 dias anteriores' : `${diff > 0 ? '+' : ''}${diff} vs 30 dias anteriores`}</div>
              <dl>
                <div><dt>Tempo</dt><dd>{hm(s.minutes)}</dd></div>
                {s.km > 0 && <div><dt>Distância</dt><dd>{fmt(s.km, s.km < 10 ? 1 : 0)} km</dd></div>}
                {pace && <div><dt>{s.key === 'bike' ? 'Velocidade' : 'Ritmo'}</dt><dd>{pace}</dd></div>}
                <div><dt>RPE médio</dt><dd>{s.avgRpe != null ? `${fmt(s.avgRpe)} · ${s.rpeKnown}/${s.sessions}` : 'estimado'}</dd></div>
              </dl>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
