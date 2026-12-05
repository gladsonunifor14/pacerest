import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Skeleton } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import { DataProvider } from './lib/data';
import { TipsProvider } from './lib/onboarding';
import { ThemeProvider } from './lib/theme';
import { AuthCallbackPage, LoginPage, SignupPage, VerifyPage } from './pages/Auth';
import { PrivacyPage, TermsPage } from './pages/Legal';
import Home from './pages/Home';

const Races = lazy(() => import('./pages/Races'));
const Training = lazy(() => import('./pages/Training'));
const Recovery = lazy(() => import('./pages/Recovery'));
const Profile = lazy(() => import('./pages/Profile'));
const Import = lazy(() => import('./pages/Import'));
const Onboarding = lazy(() => import('./pages/Onboarding'));

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, demo, loading } = useAuth();
  if (loading) return <div className="shell" style={{ paddingTop: 24 }}><Skeleton h={200} /></div>;
  if (!session && !demo) return <Navigate to="/entrar" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/entrar" element={<LoginPage />} />
            <Route path="/cadastro" element={<SignupPage />} />
            <Route path="/verificar" element={<VerifyPage />} />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/termos" element={<TermsPage />} />
            <Route path="/privacidade" element={<PrivacyPage />} />
            <Route element={<RequireAuth><DataProvider><TipsProvider><Outlet /></TipsProvider></DataProvider></RequireAuth>}>
              <Route path="/boas-vindas" element={<Suspense fallback={<Skeleton h={300} />}><Onboarding /></Suspense>} />
              <Route element={<Layout />}>
              <Route path="/inicio" element={<Home />} />
              <Route path="/provas" element={<Suspense fallback={<Skeleton h={300} />}><Races /></Suspense>} />
              <Route path="/treino" element={<Suspense fallback={<Skeleton h={300} />}><Training /></Suspense>} />
              <Route path="/recovery" element={<Suspense fallback={<Skeleton h={300} />}><Recovery /></Suspense>} />
              <Route path="/perfil" element={<Suspense fallback={<Skeleton h={300} />}><Profile /></Suspense>} />
              <Route path="/importar" element={<Suspense fallback={<Skeleton h={300} />}><Import /></Suspense>} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/inicio" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
