import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../components/ui';

const UPDATED = '23/12/2026';

function LegalShell({ title, children }: { title: string; children: React.ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="shell" style={{ paddingBottom: 40 }}>
      <div className="topbar">
        <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}><Brand /></Link>
        <button className="btn ghost" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}>Voltar</button>
      </div>
      <article className="card legal" style={{ maxWidth: 720, margin: '0 auto' }}>
        <h1>{title}</h1>
        <p className="tiny" style={{ marginTop: 4 }}>Última atualização: {UPDATED}</p>
        {children}
      </article>
    </div>
  );
}

export function TermsContent() {
  return (
    <>
      <h2>1. O que é o PaceRest</h2>
      <p>O PaceRest é uma ferramenta pessoal de análise das suas métricas de corrida e recuperação (vindas do Garmin), que identifica tendências e sugere ajustes de treino, descanso e sono.</p>
      <p className="callout">O PaceRest é privado por design: não há feed, não há ranking e não há perfil público. Seus dados são visíveis apenas para você.</p>
      <h2>2. Conta e acesso</h2>
      <ul>
        <li>Para usar o app você cria uma conta com nome, e-mail e celular (WhatsApp).</li>
        <li>O acesso é feito por código de uso único ou link enviado ao seu e-mail (ou WhatsApp, quando disponível). Não usamos senha.</li>
        <li>Você permanece conectado no aparelho por meio de cookies de sessão até sair da conta.</li>
        <li>Você é responsável por manter seguro o acesso ao seu e-mail e ao seu celular.</li>
      </ul>
      <h2>3. Não é aconselhamento médico</h2>
      <p>As análises, previsões (VO2máx, tempos de prova) e recomendações são estimativas estatísticas e educativas. Elas não substituem avaliação de médico, nutricionista ou treinador. Interrompa o exercício e procure atendimento se sentir dor no peito, falta de ar incomum, tontura ou qualquer sintoma preocupante.</p>
      <h2>4. Seus dados</h2>
      <p>Os dados que você importa ou conecta continuam sendo seus. Você pode excluí-los a qualquer momento excluindo a conta no menu Perfil. Veja a <Link to="/privacidade">Política de Privacidade</Link>.</p>
      <h2>5. Uso adequado</h2>
      <p>É proibido tentar acessar dados de outros usuários, burlar mecanismos de segurança ou usar o serviço de forma automatizada abusiva.</p>
      <h2>6. Integrações de terceiros</h2>
      <p>Garmin e Garmin Connect são marcas da Garmin Ltd. O PaceRest não é afiliado à Garmin. A disponibilidade da integração depende das regras e da API da Garmin.</p>
      <h2>7. Alterações e encerramento</h2>
      <p>Podemos atualizar estes termos; mudanças relevantes serão comunicadas no app. Você pode encerrar o uso a qualquer momento excluindo sua conta.</p>
    </>
  );
}

export function PrivacyContent() {
  return (
    <>
      <p className="callout" style={{ marginTop: 16 }}>Para criar sua conta e enviar o código de acesso coletamos apenas nome, e-mail e celular (WhatsApp). Não solicitamos CPF. Você pode excluir sua conta a qualquer momento.</p>
      <h2>1. Dados de cadastro</h2>
      <ul>
        <li><strong>Nome</strong> — para identificar você no app.</li>
        <li><strong>E-mail</strong> — para enviar o código e o link de acesso.</li>
        <li><strong>Celular (WhatsApp)</strong> — para contato e envio de código de acesso, quando esse canal estiver disponível.</li>
      </ul>
      <p>Não solicitamos CPF, endereço, data de nascimento, documentos ou dados de pagamento.</p>
      <h2>2. Dados de treino e saúde que você nos fornece</h2>
      <p>Para gerar as análises, o app processa as atividades e métricas que <em>você</em> importa ou autoriza via integração Garmin (ex.: distância, ritmo, frequência cardíaca, VO2máx, VFC, sono, SpO2, respiração, estresse, Body Battery). Por serem dados referentes à saúde (dados sensíveis, art. 11 da LGPD), eles são tratados com base no seu consentimento, apenas para gerar as suas análises, e nunca são vendidos, compartilhados para publicidade ou exibidos a outras pessoas.</p>
      <h2>2.1 Relatório semanal (opcional)</h2>
      <p>Se você ativar em Perfil → Relatório semanal, enviamos toda segunda-feira um resumo da sua semana (treinos, carga, sono, VFC, FC de repouso, VO2máx e recomendações) para o seu e-mail. O envio é desligado por padrão e pode ser desativado a qualquer momento no mesmo lugar.</p>
      <h2>2.2 Widget do iPhone (opcional)</h2>
      <p>Se você gerar um código em Perfil → Widget do iPhone, o aplicativo Scriptable, instalado por você, passa a ler o resumo do dia (recuperação, VFC, FC de repouso, sono, carga e tempos de prova previstos) e guarda a última leitura no seu aparelho. O código só permite leitura, fica guardado de forma irreversível (hash) nos nossos servidores e pode ser cancelado no mesmo lugar. Na tela bloqueada, esses dados podem ficar visíveis a quem estiver com o aparelho.</p>
      <h2>3. Finalidade e base legal</h2>
      <ul>
        <li>Execução do serviço que você contratou (art. 7º, V) — criar e manter sua conta.</li>
        <li>Consentimento (art. 7º, I e art. 11, I) — processamento das métricas de treino e saúde.</li>
      </ul>
      <h2>4. Cookies</h2>
      <p>Usamos apenas cookies essenciais de sessão, para manter você conectado com segurança. Não usamos cookies de publicidade nem rastreadores de terceiros. A preferência de tema fica salva no seu aparelho.</p>
      <h2>5. Armazenamento e segurança</h2>
      <p>Os dados ficam no Supabase (PostgreSQL) com criptografia em trânsito (TLS) e em repouso, e regras de acesso por linha (RLS) que garantem que cada usuário só acessa os próprios registros. Tokens de integração com a Garmin nunca são expostos ao aplicativo.</p>
      <h2>6. Compartilhamento</h2>
      <p>Não compartilhamos seus dados com terceiros, exceto os operadores necessários para o funcionamento do serviço (hospedagem/banco de dados no Supabase, publicação do site no Netlify e envio de e-mail pelo Resend, inclusive do relatório semanal quando você o ativa), sob contrato e apenas para essa finalidade.</p>
      <h2>7. Seus direitos (art. 18 da LGPD)</h2>
      <ul>
        <li>Confirmar e acessar seus dados — tudo o que guardamos aparece no app.</li>
        <li>Corrigir dados — edite nome e celular no menu Perfil.</li>
        <li>Revogar o consentimento e eliminar os dados — use <strong>Perfil → Excluir conta</strong>. A exclusão é imediata e definitiva e apaga cadastro, atividades e métricas.</li>
      </ul>
      <h2>8. Retenção</h2>
      <p>Mantemos os dados enquanto sua conta existir. Ao excluir a conta, todos os registros são apagados do banco de dados; cópias de backup são sobrescritas no ciclo de retenção do provedor (até 7 dias).</p>
      <h2>9. Contato do encarregado (DPO)</h2>
      <p>Dúvidas ou solicitações sobre privacidade: entre em contato pelo e-mail de suporte informado no app.</p>
    </>
  );
}

export const TermsPage = () => <LegalShell title="Termos de Uso"><TermsContent /></LegalShell>;
export const PrivacyPage = () => <LegalShell title="Política de Privacidade (LGPD)"><PrivacyContent /></LegalShell>;
