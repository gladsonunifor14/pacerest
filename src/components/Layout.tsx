import { NavLink, Outlet, Link } from 'react-router-dom';
import { IconBolt, IconFlag, IconHome, IconMoon, IconUpload, IconUser } from './Icons';
import { Brand } from './ui';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/data';

const NAV = [
  { to: '/inicio', label: 'Início', Icon: IconHome },
  { to: '/provas', label: 'Provas', Icon: IconFlag },
  { to: '/treino', label: 'Treino', Icon: IconBolt },
  { to: '/recovery', label: 'Recovery', Icon: IconMoon },
  { to: '/perfil', label: 'Perfil', Icon: IconUser },
];

export default function Layout() {
  const { demo } = useAuth();
  const { error, reload } = useData();
  return (
    <>
      <div className="shell">
        <div className="topbar">
          <Link to="/inicio" style={{ color: 'inherit', textDecoration: 'none' }} aria-label="PaceRest — início"><Brand /></Link>
          <Link to="/importar" className="btn ghost" style={{ padding: '8px 12px', fontSize: '0.85rem' }}><IconUpload width={16} height={16} />Importar</Link>
        </div>
        {demo && <div className="banner"><span>Você está vendo <strong>dados de demonstração</strong>.</span><Link to="/cadastro" onClick={() => sessionStorage.removeItem('pacerest-demo')}>Criar conta</Link></div>}
        {error && <div className="form-error" role="alert">{error} <button className="btn link" onClick={() => reload()}>Tentar novamente</button></div>}
        <main><Outlet /></main>
      </div>
      <nav className="bottom-nav" aria-label="Menu principal">
        <ul>
          {NAV.map(({ to, label, Icon }) => (
            <li key={to}><NavLink to={to}><Icon />{label}</NavLink></li>
          ))}
        </ul>
      </nav>
    </>
  );
}
