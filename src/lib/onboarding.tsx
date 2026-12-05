import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useData } from './data';
import { METRIC_IDS, type MetricId } from './metrics-info';

/**
 * Explicações de primeiro uso: cada card com `info` se registra aqui; só a primeira
 * explicação ainda não vista da tela abre sozinha. Ao tocar em "Entendi", abre a próxima.
 */
interface TipsState {
  seen: ReadonlySet<string>;
  active: MetricId | null;
  register: (id: MetricId) => () => void;
  markSeen: (id: MetricId) => void;
  skipAll: () => void;
}

const TipsCtx = createContext<TipsState | null>(null);

/** Primeira explicação registrada (na ordem da tela) que ainda não foi vista. */
export function firstUnseen(registered: readonly MetricId[], seen: ReadonlySet<string>): MetricId | null {
  return registered.find((id) => !seen.has(id)) ?? null;
}

export function TipsProvider({ children }: { children: ReactNode }) {
  const { profile, markTipsSeen } = useData();
  const [registered, setRegistered] = useState<MetricId[]>([]);
  const seen = useMemo(() => new Set(profile?.seen_tips ?? []), [profile?.seen_tips]);

  const register = useCallback((id: MetricId) => {
    setRegistered((r) => (r.includes(id) ? r : [...r, id]));
    return () => setRegistered((r) => r.filter((x) => x !== id));
  }, []);
  const markSeen = useCallback((id: MetricId) => markTipsSeen([id]), [markTipsSeen]);
  const skipAll = useCallback(() => markTipsSeen([...METRIC_IDS]), [markTipsSeen]);

  // Sem perfil carregado (ou tour ainda não concluído) nada abre sozinho.
  const ready = profile != null && profile.onboarding_completed_at != null;
  const active = ready ? firstUnseen(registered, seen) : null;
  const value = useMemo(() => ({ seen, active, register, markSeen, skipAll }), [seen, active, register, markSeen, skipAll]);
  return <TipsCtx.Provider value={value}>{children}</TipsCtx.Provider>;
}

/** Estado da explicação de uma métrica. Sem `id` (ou fora do provider) não faz nada. */
export function useMetricTip(id: MetricId | undefined) {
  const ctx = useContext(TipsCtx);
  const [open, setOpen] = useState(false);
  const register = ctx?.register;
  useEffect(() => (id && register ? register(id) : undefined), [id, register]);
  const firstUse = id != null && ctx?.active === id;
  return {
    enabled: id != null,
    firstUse,
    open: open || firstUse,
    toggle: () => {
      if (firstUse && id) ctx?.markSeen(id);
      else setOpen((o) => !o);
    },
    dismiss: () => {
      setOpen(false);
      if (id) ctx?.markSeen(id);
    },
    skipAll: () => {
      setOpen(false);
      ctx?.skipAll();
    },
  };
}
