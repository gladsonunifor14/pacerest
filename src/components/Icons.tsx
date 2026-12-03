// Ícones SVG inline (stroke = currentColor), sem dependência externa.
import type { SVGProps } from 'react';
const base = (p: SVGProps<SVGSVGElement>) => ({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...p });

export const IconHome = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></svg>;
export const IconFlag = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></svg>;
export const IconBolt = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
export const IconMoon = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>;
export const IconUser = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>;
export const IconHeart = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 20s-7-4.5-9-9.5C1.7 7 4 4 7 4c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3 0 5.3 3 4 6.5-2 5-9 9.5-9 9.5z" /></svg>;
export const IconPulse = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M3 12h4l2-6 4 12 2-6h6" /></svg>;
export const IconLungs = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 4v8" /><path d="M12 12c-2 0-3-2-3-4-3 0-6 6-6 10 0 2 2 2 4 1s5-2 5-7z" /><path d="M12 12c2 0 3-2 3-4 3 0 6 6 6 10 0 2-2 2-4 1s-5-2-5-7z" /></svg>;
export const IconRoute = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></svg>;
export const IconAlert = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 3 2 20h20z" /><path d="M12 10v4" /><path d="M12 17h.01" /></svg>;
export const IconCheck = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>;
export const IconInfo = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>;
export const IconPause = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></svg>;
export const IconBed = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M3 18V7" /><path d="M3 14h18v4" /><path d="M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="2" /></svg>;
export const IconUpload = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 20h16" /></svg>;
/** Marca do PaceRest: o pulso do treino termina numa lua (esforço e descanso). Cores fixas da marca. */
export const IconLogo = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 120 120" aria-hidden {...p}>
    <rect width="120" height="120" rx="26" fill="#1b2160" />
    <circle cx="96" cy="30" r="1.6" fill="#fff" opacity=".7" /><circle cx="80" cy="20" r="1.1" fill="#fff" opacity=".5" /><circle cx="104" cy="52" r="1.1" fill="#fff" opacity=".5" />
    <path d="M14 68H36L44 46L55 88L64 58H72" fill="none" stroke="#ff6a2b" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="90" cy="64" r="17" fill="#f7ecd8" /><circle cx="97" cy="58" r="14.5" fill="#1b2160" />
  </svg>
);
