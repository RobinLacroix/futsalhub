/** Zones de tir : demi-terrain vu par le tireur, but visé en haut, pour nous comme pour l'adversaire. */
'use client';

import { useMemo, useState } from 'react';
import {
  PITCH_WIDTH_M, SPOT_KEYS, SPOT_LABELS, VIEW_DEPTH_M, locationToView, shotMarks, type LocatedEvent, type ShotMark,
} from '@/lib/shotLocation';
import { useTheme } from '../../contexts/ThemeContext';
import { useSides } from './AnalyticsDashboard';
import { Segmented } from './DetailShell';
import { AXIS_M, FAR_M, computeShotZones, type ShotZone, type ZoneStat, type ZoneStats } from './shotZones';
import { Card, Text } from './ui';

const HALF_M = 20;
const AREA_PATH = 'M 2.5 0 A 6 6 0 0 0 8.5 6 L 11.5 6 A 6 6 0 0 0 17.5 0 Z';

const LABELS: { zone: ShotZone; name: string; x: number; y: number }[] = [
  { zone: 'area', name: 'Surface', x: 10, y: 3 },
  { zone: 'left', name: 'Gauche', x: 3.3, y: 9 },
  { zone: 'axis', name: 'Axe', x: 10, y: 9 },
  { zone: 'right', name: 'Droite', x: 16.7, y: 9 },
  { zone: 'far', name: 'De loin', x: 10, y: 14.2 },
];

/** Sous ce nombre de tirs, un pourcentage ne dit rien : seul le décompte est affiché. */
const MIN_SHOTS_FOR_PCT = 5;

const pct = (z: ZoneStat) => `${Math.round((z.goals / z.shots) * 100)} %`;
const ratio = (z: ZoneStat) => (z.shots > 0 ? `${z.goals}/${z.shots}` : '—');

function PitchLines({ depth }: { depth: number }) {
  const c = useTheme().theme.colors;
  return (
    <>
      <g stroke={c.border.strong} strokeWidth={0.14} fill="none">
        <rect x={0.07} y={0.07} width={PITCH_WIDTH_M - 0.14} height={depth - 0.14} />
        <path d={AREA_PATH} />
        {depth > HALF_M && <path d={`M 0 ${HALF_M} H ${PITCH_WIDTH_M}`} />}
        <circle cx={10} cy={HALF_M} r={3} />
      </g>
      <line x1={8.5} y1={0.2} x2={11.5} y2={0.2} stroke={c.text.primary} strokeWidth={0.45} />
    </>
  );
}

/** Teinte d'autant plus soutenue que la zone concentre de tirs ; le texte donne buts / tirs. */
export function ZonePitch({ stats, color, detailed = false, label }: {
  stats: ZoneStats; color: string; detailed?: boolean; label: string;
}) {
  const c = useTheme().theme.colors;
  const busiest = Math.max(1, ...LABELS.map(({ zone }) => stats.zones[zone].shots));
  const shade = (zone: ShotZone) => ({ fill: color, fillOpacity: (stats.zones[zone].shots / busiest) * 0.45 });
  const size = detailed ? 1.15 : 2.1;
  return (
    <svg viewBox={`0 0 ${PITCH_WIDTH_M} ${HALF_M}`} className="block w-full rounded" role="img" aria-label={`${label}, buts sur tirs : ${LABELS.map(({ zone, name }) => `${name} ${ratio(stats.zones[zone])}`).join(', ')}`}>
      <rect width={PITCH_WIDTH_M} height={HALF_M} fill={c.bg.sunken} />
      <rect width={AXIS_M[0]} height={FAR_M} {...shade('left')} />
      <rect x={AXIS_M[0]} width={AXIS_M[1] - AXIS_M[0]} height={FAR_M} {...shade('axis')} />
      <rect x={AXIS_M[1]} width={PITCH_WIDTH_M - AXIS_M[1]} height={FAR_M} {...shade('right')} />
      <rect y={FAR_M} width={PITCH_WIDTH_M} height={HALF_M - FAR_M} {...shade('far')} />
      <path d={AREA_PATH} fill={c.bg.sunken} />
      <path d={AREA_PATH} {...shade('area')} />
      <PitchLines depth={HALF_M} />
      {LABELS.map(({ zone, name, x, y }) => {
        const z = stats.zones[zone];
        if (z.shots === 0) return null;
        return (
          <text key={zone} x={x} y={y} textAnchor="middle" fill={c.text.primary} fontSize={size} fontWeight={700}>
            {detailed ? (
              <>
                <tspan x={x} fontSize={0.8} fontWeight={500}>{name}</tspan>
                <tspan x={x} dy={1.3}>{z.shots >= MIN_SHOTS_FOR_PCT ? pct(z) : ratio(z)}</tspan>
                {z.shots >= MIN_SHOTS_FOR_PCT && <tspan x={x} dy={1.1} fontSize={0.8} fontWeight={500}>{ratio(z)}</tspan>}
              </>
            ) : <tspan dy={0.7}>{ratio(z)}</tspan>}
          </text>
        );
      })}
    </svg>
  );
}

const KIND_LABELS: Record<ShotMark['kind'], string> = { goal: 'But', on: 'Cadré', off: 'Non cadré' };

function MarkDot({ kind, cx, cy, color }: { kind: ShotMark['kind']; cx: number; cy: number; color: string }) {
  const c = useTheme().theme.colors;
  const style = {
    goal: { r: 0.5, fill: color, stroke: c.bg.sunken, strokeWidth: 0.08 },
    on: { r: 0.36, fill: color, fillOpacity: 0.45, stroke: color, strokeWidth: 0.1 },
    off: { r: 0.32, fill: 'none', stroke: color, strokeWidth: 0.12 },
  }[kind];
  return <circle cx={cx} cy={cy} {...style} />;
}

/** Un point par tir. Penalties et jets francs partent du même point : ils sont alignés côte à côte. */
function MarksPitch({ marks, opponent, color, label }: { marks: ShotMark[]; opponent: boolean; color: string; label: string }) {
  const c = useTheme().theme.colors;
  const drawn = marks.filter((m) => m.spot !== 'ownHalf').sort((a, b) => Number(a.kind === 'goal') - Number(b.kind === 'goal'));
  const placed = drawn.map((m, i) => {
    const { u, v } = locationToView(m, opponent);
    const rank = m.spot ? drawn.slice(0, i).filter((o) => o.spot === m.spot).length : 0;
    const shift = Math.ceil(rank / 2) * (rank % 2 ? 1.1 : -1.1);
    const inside = (value: number, max: number) => Math.min(max - 0.6, Math.max(0.6, value));
    return { kind: m.kind, cx: inside(u * PITCH_WIDTH_M + shift, PITCH_WIDTH_M), cy: inside(v * VIEW_DEPTH_M, VIEW_DEPTH_M) };
  });
  return (
    <svg viewBox={`0 0 ${PITCH_WIDTH_M} ${VIEW_DEPTH_M}`} className="block w-full rounded" role="img" aria-label={`${label} : ${drawn.length} tirs placés`}>
      <rect width={PITCH_WIDTH_M} height={VIEW_DEPTH_M} fill={c.bg.sunken} />
      <PitchLines depth={VIEW_DEPTH_M} />
      {placed.map((p, i) => <MarkDot key={i} {...p} color={color} />)}
    </svg>
  );
}

const VIEWS = [{ key: 'zones', label: 'Par zone' }, { key: 'marks', label: 'Tir par tir' }] as const;

export function ShotZonesDetail({ events }: { events: LocatedEvent[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const sides = useSides();
  const [view, setView] = useState<(typeof VIEWS)[number]['key']>('zones');
  const panels = useMemo(() => [
    { opponent: false, title: 'Nos tirs', color: sides.us },
    { opponent: true, title: 'Tirs concédés', color: sides.them },
  ].map((p) => ({ ...p, stats: computeShotZones(events, p.opponent), marks: shotMarks(events, p.opponent) })), [events, sides.us, sides.them]);

  if (panels.every((p) => p.stats.located === 0)) {
    return <Text tone="secondary">Aucun tir placé sur ces matchs. Le mode avancé de la saisie, dans l&apos;app, demande où part chaque tir.</Text>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Segmented label="Affichage des tirs" value={view} onChange={setView} options={[...VIEWS]} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {panels.map((p) => (
          <Card key={p.title} style={{ display: 'flex', flexDirection: 'column', gap: theme.space.sm }}>
            <div className="flex items-baseline justify-between gap-2">
              <Text variant="headline">{p.title}</Text>
              <Text variant="caption" tone="secondary">{p.stats.located} placés sur {p.stats.total}</Text>
            </div>
            <div className="mx-auto w-full max-w-sm">
            {view === 'zones'
              ? <ZonePitch stats={p.stats} color={p.color} label={p.title} detailed />
              : <MarksPitch marks={p.marks} opponent={p.opponent} color={p.color} label={p.title} />}
            </div>
            {view === 'marks' && (
              <div className="flex flex-wrap gap-4 text-xs" style={{ color: c.text.secondary }}>
                {(['goal', 'on', 'off'] as const).map((kind) => (
                  <span key={kind} className="inline-flex items-center gap-1.5">
                    <svg width={14} height={14} viewBox="0 0 1.2 1.2" aria-hidden><MarkDot kind={kind} cx={0.6} cy={0.6} color={p.color} /></svg>
                    {KIND_LABELS[kind]}
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {SPOT_KEYS.map((k) => <span key={k}>{SPOT_LABELS[k]} : <b>{ratio(p.stats.zones[k])}</b></span>)}
            </div>
          </Card>
        ))}
      </div>
      <Text variant="caption" tone="secondary">
        Buts sur tirs placés, but visé en haut, vu par le tireur. Seuls les tirs saisis avec une position depuis décembre 2026 comptent. En saisie normale, un penalty ou un jet franc raté n&apos;y figure pas.
      </Text>
    </div>
  );
}
