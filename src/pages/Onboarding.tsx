import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Brand, Card, Pill } from '../components/ui';
import { IconBolt, IconCheck, IconFlag, IconLungs, IconMoon, IconUpload } from '../components/Icons';
import GarminPersonalCard from '../components/GarminPersonalCard';
import WeeklyReportCard from '../components/WeeklyReportCard';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';
import { firstInsights } from '../lib/firstValue';
import { METRICS } from '../lib/metrics-info';
import { supabase } from '../lib/supabase';

export const ONB_SHOWN = 'pacerest-onboarding-shown';
const STEPS = ['Boas-vindas', 'Conectar o relógio', 'Ajuste rápido', 'Seu primeiro resultado'] as const;
const LEVEL_LABEL = { alert: 'Atenção', warn: 'Cuidado', info: 'Info', good: 'Bom' } as const;

function Feature({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="onb-feat">
      <div className="reco-icon">{icon}</div>
      <div><h3>{title}</h3><p>{children}</p></div>
    </div>
  );
}

function Welcome() {
  const { profile } = useData();
  const first = profile?.full_name.split(' ')[0];
  return (
    <>
      <h1>{first ? `Bem-vindo, ${first}!` : 'Bem-vindo ao PaceRest!'}</h1>
      <p className="lead">Em 3 minutos você conecta seus dados e vê o que eles dizem sobre seu treino. Sem feed, sem ranking: só você e seus números.</p>
      <Card>
        <Feature icon={<IconFlag />} title="Provas">Seu tempo provável hoje em 5 km, 10 km, meia e maratona, e para onde ele vai em 30 dias.</Feature>
        <Feature icon={<IconBolt />} title="Treino">Carga de todos os esportes, zonas e picos de distância, para progredir sem exagerar.</Feature>
        <Feature icon={<IconMoon />} title="Recovery">Sono, VFC e FC de repouso comparados com a sua própria linha de base.</Feature>
        <Feature icon={<IconLungs />} title="Explicações">Cada métrica tem um botão (i) que explica o que é, como calculamos e como ler.</Feature>
      </Card>
      <p className="tiny" style={{ marginTop: 10 }}>Seus dados ficam protegidos e só você os vê. Veja a <Link to="/privacidade">Política de Privacidade</Link>.</p>
    </>
  );
}

function Connect({ demo }: { demo: boolean }) {
  const { isEmpty, dataset } = useData();
  return (
    <>
      <h1>Conecte seu relógio</h1>
      <p className="lead">O PaceRest lê os dados do Garmin: atividades, sono, VFC, FC de repouso e VO2máx. Quanto mais histórico, melhores as análises.</p>
      {!isEmpty && (
        <div className="form-ok" role="status" style={{ marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
          <IconCheck width={18} height={18} />
          {demo ? 'Modo demonstração: ' : 'Pronto! '}{dataset.activities.length} atividades e {dataset.daily.length} dias de métricas disponíveis.
        </div>
      )}
      {demo ? (
        <Card title="Garmin Connect"><p className="muted small">No modo demonstração usamos dados sintéticos. Na sua conta, você conecta a Garmin pelo Perfil ou importa arquivos.</p></Card>
      ) : <GarminPersonalCard demo={demo} />}
      <Card title="Sem a conexão direta? Importe arquivos" className="section">
        <ol className="list small">
          <li>No Garmin Connect (web), abra <strong>Atividades → Todas as atividades</strong> e toque em <strong>Exportar CSV</strong>.</li>
          <li>Para sono, VFC e VO2máx: <strong>Conta → Gerenciamento de dados → Exportar seus dados</strong>. A Garmin envia um .zip por e-mail; importe os arquivos .json.</li>
        </ol>
        <Link to="/importar" className="btn ghost" style={{ marginTop: 12 }}><IconUpload width={18} height={18} />Importar arquivos</Link>
      </Card>
    </>
  );
}

function Setup({ demo }: { demo: boolean }) {
  const { profile, setProfile, analysis, reload } = useData();
  const [hr, setHr] = useState(profile?.max_hr ? String(profile.max_hr) : '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = hr ? Number(hr) : null;
    if (n != null && (!Number.isInteger(n) || n < 120 || n > 230)) return setMsg({ ok: false, text: 'FC máxima deve estar entre 120 e 230 bpm.' });
    if (demo || !supabase || !profile) return setMsg({ ok: false, text: 'Indisponível no modo demonstração.' });
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ max_hr: n }).eq('id', profile.id);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: 'Não foi possível salvar.' });
    setProfile({ ...profile, max_hr: n });
    await reload();
    setMsg({ ok: true, text: n ? `FC máxima salva: ${n} bpm.` : 'Voltamos a estimar a FC máxima pelos seus treinos.' });
  }

  return (
    <>
      <h1>Ajuste rápido</h1>
      <p className="lead">Dois ajustes opcionais que deixam as análises mais suas. Dá para mudar depois no Perfil.</p>
      <Card title="FC máxima" subtitle="Define as zonas de FC e a intensidade de cada treino">
        <p className="small muted" style={{ marginBottom: 10 }}>
          Estimamos <strong>{analysis.maxHr} bpm</strong> pelos seus treinos (a FC mais alta típica do último ano). Se você fez um teste de esforço, informe o valor medido.
        </p>
        {msg && <div className={msg.ok ? 'form-ok' : 'form-error'} role="status">{msg.text}</div>}
        <form onSubmit={save} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field" style={{ marginBottom: 0, flex: '1 1 160px' }}>
            <label htmlFor="onb-hr">FC máxima medida (bpm)</label>
            <input id="onb-hr" className="input" inputMode="numeric" placeholder={`${analysis.maxHr} (estimada)`} value={hr} onChange={(e) => setHr(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </div>
          <button className="btn ghost" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </form>
      </Card>
      <div className="section"><WeeklyReportCard demo={demo} /></div>
    </>
  );
}

function FirstResult() {
  const { analysis, isEmpty } = useData();
  if (isEmpty) {
    return (
      <>
        <h1>Quase lá</h1>
        <p className="lead">Assim que seus dados chegarem, esta tela mostra como você está, seu potencial de prova e o que fazer a seguir.</p>
        <Card>
          <p className="muted small" style={{ marginBottom: 12 }}>Volte ao passo anterior para conectar a Garmin ou importar arquivos. Você também pode concluir agora e fazer isso depois pelo Perfil.</p>
          <Link to="/importar" className="btn ghost"><IconUpload width={18} height={18} />Importar arquivos</Link>
        </Card>
      </>
    );
  }
  const insights = firstInsights(analysis);
  return (
    <>
      <h1>Seu primeiro resultado</h1>
      <p className="lead">O que seus dados já dizem. Cada item tem uma explicação curta e o detalhe completo está nos menus.</p>
      <div className="value-grid">
        {insights.map((x) => (
          <Card key={x.key} className="value-card">
            <h3>{x.title}<Pill level={x.level}>{LEVEL_LABEL[x.level]}</Pill></h3>
            <div className="big">{x.value}</div>
            <p className="small muted">{x.detail}</p>
            <p className="why"><strong>{METRICS[x.metric].title}:</strong> {METRICS[x.metric].what}</p>
          </Card>
        ))}
        {insights.length === 0 && <Card><p className="muted small">Ainda há poucos dados para conclusões. Continue treinando com o relógio e volte em alguns dias.</p></Card>}
      </div>
    </>
  );
}

export default function Onboarding() {
  const { demo } = useAuth();
  const { completeOnboarding, loading } = useData();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => { try { sessionStorage.setItem(ONB_SHOWN, '1'); } catch { /* ignore */ } }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  async function finish(to = '/inicio') {
    setFinishing(true);
    await completeOnboarding();
    nav(to, { replace: true });
  }

  const last = step === STEPS.length - 1;
  return (
    <div className="onb">
      <div className="onb-top">
        <Brand />
        <button className="btn link" onClick={() => finish()} disabled={finishing}>Pular tour</button>
      </div>
      <div className="onb-progress" aria-hidden>{STEPS.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      <p className="onb-step">Passo {step + 1} de {STEPS.length} · {STEPS[step]}</p>

      {loading ? <div className="skeleton" style={{ height: 240 }} aria-hidden /> : (
        <>
          {step === 0 && <Welcome />}
          {step === 1 && <Connect demo={demo} />}
          {step === 2 && <Setup demo={demo} />}
          {step === 3 && <FirstResult />}
        </>
      )}

      <div className="onb-nav">
        {step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)}>Voltar</button> : <span />}
        {last
          ? <button className="btn" onClick={() => finish()} disabled={finishing}>{finishing ? 'Abrindo…' : 'Ir para o início'}</button>
          : <button className="btn" onClick={() => setStep(step + 1)}>{step === 0 ? 'Começar' : 'Continuar'}</button>}
      </div>
    </div>
  );
}
