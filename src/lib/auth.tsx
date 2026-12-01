import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

const DEMO_KEY = 'pacerest-demo';

interface AuthState {
  session: Session | null;
  loading: boolean;
  demo: boolean;
  enterDemo: () => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ session: null, loading: true, demo: false, enterDemo: () => {}, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [demo, setDemo] = useState(() => { try { return sessionStorage.getItem(DEMO_KEY) === '1'; } catch { return false; } });

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const enterDemo = () => { try { sessionStorage.setItem(DEMO_KEY, '1'); } catch { /* */ } setDemo(true); };
  const signOut = async () => {
    try { sessionStorage.removeItem(DEMO_KEY); } catch { /* */ }
    setDemo(false);
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
    setSession(null);
  };
  return <Ctx.Provider value={{ session, loading, demo, enterDemo, signOut }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
