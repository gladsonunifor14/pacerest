import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ThemePref } from './types';

const KEY = 'pacerest-theme';
const read = (): ThemePref => {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
};
const resolve = (p: ThemePref) => (p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p);

const Ctx = createContext<{ pref: ThemePref; resolved: 'light' | 'dark'; setPref: (p: ThemePref) => void }>({ pref: 'system', resolved: 'light', setPref: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(read);
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolve(read()));
  useEffect(() => {
    const apply = () => { const r = resolve(pref); setResolved(r); document.documentElement.dataset.theme = r; };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
  const setPref = useCallback((p: ThemePref) => { try { localStorage.setItem(KEY, p); } catch { /* modo privado */ } setPrefState(p); }, []);
  return <Ctx.Provider value={{ pref, resolved, setPref }}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);
