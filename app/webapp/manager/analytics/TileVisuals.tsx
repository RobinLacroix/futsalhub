/**
 * Visuels des briques Efficacité et Scénario du tableau de bord : on compare d'un
 * coup d'œil, le détail est derrière le clic. Miroir de
 * mobile/components/analytics/TileVisuals.tsx.
 */
'use client';

import type { ReactNode } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { conversion, winTone, type TeamDashboard, type WinRecord } from './teamDashboard';

/** Au-delà de dix, la décimale n'apprend rien ici. */
const short = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

/** Largeurs de l'entonnoir, en % de la plus grande étape. Chaque étape se resserre vers la suivante. */
const funnelPoints = (values: number[], max: number, side: 'us' | 'them') => values.map((v, i) => {
  const x = (value: number) => (side === 'us' ? 100 - (value / max) * 100 : (value / max) * 100);
  const base = side === 'us' ? 100 : 0;
  const [top, bottom] = [i * ROW, (i + 1) * ROW - GAP];
  return `${base},${top} ${x(v)},${top} ${x(values[i + 1] ?? v)},${bottom} ${base},${bottom}`;
});

const ROW = 20;
const GAP = 2;
/** De plus en plus soutenu à mesure qu'on approche du but. */
const STEP_OPACITY = [0.45, 0.7, 1];

/** Entonnoir en miroir, par match : tirs, cadrés, buts. Nous à gauche, l'adversaire à droite. */
export function EfficiencyFunnel({ efficiency: e, matchCount, us, them }: {
  efficiency: TeamDashboard['efficiency']; matchCount: number; us: string; them: string;
}) {
  const c = useTheme().theme.colors;
  const rates = [conversion(e.goals, e.shotsOnTarget), conversion(e.opponentGoals, e.opponentShotsOnTarget)];
  const steps = [
    { label: 'Tirs', ours: e.shots, theirs: e.opponentShots },
    { label: 'Cadrés', ours: e.shotsOnTarget, theirs: e.opponentShotsOnTarget },
    { label: 'Buts', ours: e.goals, theirs: e.opponentGoals },
  ];
  const max = Math.max(1, ...steps.flatMap((s) => [s.ours, s.theirs]));
  const half = (side: 'us' | 'them', color: string) => (
    <svg viewBox={`0 0 100 ${steps.length * ROW}`} preserveAspectRatio="none" className="min-w-0 flex-1" style={{ height: steps.length * ROW }} aria-hidden>
      {funnelPoints(steps.map((s) => (side === 'us' ? s.ours : s.theirs)), max, side).map((points, i) => (
        <polygon key={i} points={points} fill={color} opacity={STEP_OPACITY[i]} />
      ))}
    </svg>
  );
  const column = (cell: (s: (typeof steps)[number]) => ReactNode, className: string) => (
    <span className={`shrink-0 ${className}`}>
      {steps.map((s) => <span key={s.label} className="block" style={{ height: ROW, lineHeight: `${ROW - GAP}px` }}>{cell(s)}</span>)}
    </span>
  );
  const rate = (v: number | null, name: string, color: string, align: string) => (
    <span className={`flex shrink-0 flex-col whitespace-nowrap ${align}`} style={{ color }}>
      <span className="text-2xl font-extrabold leading-6">{v === null ? '—' : `${v} %`}</span>
      <span className="text-xs font-semibold leading-tight">{name}</span>
    </span>
  );
  return (
    <span className="flex w-full flex-1 flex-col justify-evenly gap-1.5 tabular-nums">
      <span className="flex w-full items-center justify-between gap-2">
        {rate(rates[0], 'Nous', us, 'items-start')}
        <span className="text-center text-xs leading-tight" style={{ color: c.text.secondary }}>cadrés convertis</span>
        {rate(rates[1], 'Adversaire', them, 'items-end')}
      </span>
      <span className="flex w-full items-start gap-1 text-xs">
        {column((s) => <span className="font-bold">{matchCount === 1 ? s.ours : short(s.ours / matchCount)}</span>, 'text-left')}
        {half('us', us)}
        {column((s) => <span style={{ color: c.text.secondary }}>{s.label}</span>, 'px-0.5 text-center')}
        {half('them', them)}
        {column((s) => <span className="font-bold">{matchCount === 1 ? s.theirs : short(s.theirs / matchCount)}</span>, 'text-right')}
      </span>
    </span>
  );
}

const RADIUS = 20;
const LENGTH = 2 * Math.PI * RADIUS;

/** Un anneau par situation : la part de victoires, et le compte au centre. */
export function WinRings({ title, rings }: { title: string; rings: { label: string; record: WinRecord }[] }) {
  const c = useTheme().theme.colors;
  const color = { good: c.positive.default, mid: c.warning.default, bad: c.negative.default };
  return (
    <span className="flex w-full flex-1 flex-col items-center justify-evenly gap-1 tabular-nums">
      <span className="text-xs" style={{ color: c.text.secondary }}>{title}</span>
      <span className="flex w-full justify-evenly gap-2">
        {rings.map(({ label, record: r }) => (
          <span key={label} className="flex min-w-0 max-w-16 flex-1 flex-col items-center gap-1">
            <svg viewBox="0 0 48 48" className="w-full" aria-hidden>
              <circle cx={24} cy={24} r={RADIUS} fill="none" stroke={c.bg.sunken} strokeWidth={6} />
              {r.wins > 0 && (
                <circle
                  cx={24} cy={24} r={RADIUS} fill="none" stroke={color[winTone(r)]} strokeWidth={6}
                  strokeDasharray={`${(r.wins / r.total) * LENGTH} ${LENGTH}`} transform="rotate(-90 24 24)"
                />
              )}
              <text x={24} y={28.5} textAnchor="middle" fontSize={13} fontWeight={800} fill={r.total === 0 ? c.text.tertiary : c.text.primary}>
                {r.total === 0 ? '—' : `${r.wins}/${r.total}`}
              </text>
            </svg>
            <span className="whitespace-nowrap text-xs font-semibold">{label}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
