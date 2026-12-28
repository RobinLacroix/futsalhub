/**
 * Nuage de points joueurs : axes, valeurs et placement. Logique pure, dupliquée
 * à l'identique entre `app/webapp/manager/analytics/` et
 * `mobile/components/analytics/`, comme `playerStats`.
 */
import { METRICS, abbrevName, fmtMetric, normalizedMetric, rawMetric, type MetricKey, type PlayerStats } from './playerStats';

export type AxisKey = MetricKey | 'conversion' | 'avgRating' | 'totalTimeSeconds' | 'matchesPlayed';

export interface AxisDef {
  key: AxisKey;
  label: string;
  /** Suit la bascule « Par 20 min ». Les autres axes gardent leur valeur propre. */
  scalable: boolean;
}

export const AXES: readonly AxisDef[] = [
  ...METRICS.map((m): AxisDef => ({ key: m.key, label: m.long, scalable: m.normalizable })),
  { key: 'conversion', label: 'Conversion des tirs', scalable: false },
  { key: 'avgRating', label: 'Note moyenne', scalable: false },
  { key: 'totalTimeSeconds', label: 'Temps de jeu', scalable: false },
  { key: 'matchesPlayed', label: 'Matchs joués', scalable: false },
];

export const PRESETS: readonly { label: string; x: AxisKey; y: AxisKey }[] = [
  { label: 'Finition', x: 'totalShots', y: 'goals' },
  { label: 'Buteur ou passeur', x: 'assist', y: 'goals' },
  { label: 'Ballon', x: 'recovery', y: 'ball_loss' },
  { label: 'Impact', x: 'totalTimeSeconds', y: 'plusMinusGoals' },
];

export function axisLabel(key: AxisKey, normalized: boolean): string {
  const def = AXES.find((a) => a.key === key)!;
  return normalized && def.scalable ? `${def.label} / 20 min` : def.label;
}

/** Même seuil que le classement « efficacité » de l'écran. */
const MIN_SHOTS_FOR_CONVERSION = 3;

/** `null` = pas de valeur fiable, le joueur n'est pas placé. */
export function axisValue(row: PlayerStats, key: AxisKey, normalized: boolean): number | null {
  switch (key) {
    case 'conversion': {
      const shots = rawMetric(row, 'totalShots');
      return shots >= MIN_SHOTS_FOR_CONVERSION ? (row.goals / shots) * 100 : null;
    }
    case 'avgRating': return row.avgRating;
    case 'totalTimeSeconds': return row.totalTimeSeconds / 60;
    case 'matchesPlayed': return row.matchesPlayed;
    default: {
      const def = AXES.find((a) => a.key === key)!;
      return normalized && def.scalable ? normalizedMetric(row, key) : rawMetric(row, key);
    }
  }
}

export function fmtAxis(value: number, key: AxisKey, normalized: boolean, isMean = false): string {
  if (key === 'conversion') return `${Math.round(value)} %`;
  if (key === 'totalTimeSeconds') return `${Math.round(value)} min`;
  if (key === 'avgRating') return value.toFixed(1);
  if (isMean) return value.toFixed(1);
  if (key === 'matchesPlayed') return String(value);
  return fmtMetric(value, normalized && AXES.find((a) => a.key === key)!.scalable, key);
}

export interface ScatterPlayer {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** Un point ; plusieurs joueurs aux valeurs identiques le partagent. */
export interface ScatterPoint {
  players: ScatterPlayer[];
  cx: number;
  cy: number;
  label: { x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string } | null;
}

interface Tick {
  at: number;
  text: string;
}

export interface ScatterLayout {
  points: ScatterPoint[];
  /** Joueurs sans valeur sur l'un des axes. */
  hidden: number;
  mean: { x: number; y: number; cx: number; cy: number };
  /** Valeurs extrêmes, écrites le long des axes. */
  ticks: { x: Tick[]; y: Tick[] };
  plot: { left: number; right: number; top: number; bottom: number };
}

export const LABEL_SIZE = 11;
/** Rayon d'un point, plus grand s'il porte plusieurs joueurs. */
export const dotRadius = (p: ScatterPoint) => (p.players.length > 1 ? 6.5 : 5);

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function layoutScatter(
  rows: PlayerStats[],
  x: AxisKey,
  y: AxisKey,
  normalized: boolean,
  width: number,
  height: number,
  selectedId: string | null,
): ScatterLayout | null {
  const players: ScatterPlayer[] = [];
  for (const row of rows) {
    const vx = axisValue(row, x, normalized);
    const vy = axisValue(row, y, normalized);
    if (vx != null && vy != null) players.push({ id: row.playerId, name: abbrevName(row.playerName), x: vx, y: vy });
  }
  if (players.length === 0) return null;

  const plot = { left: 44, right: width - 8, top: 14, bottom: height - 20 };
  const scale = (values: number[], from: number, to: number) => {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = (max - min) * 0.08 || 1;
    const lo = min - pad;
    const span = max + pad - lo;
    return { min, max, to: (v: number) => from + ((v - lo) / span) * (to - from) };
  };
  const sx = scale(players.map((p) => p.x), plot.left, plot.right);
  const sy = scale(players.map((p) => p.y), plot.bottom, plot.top);
  const ticks = (s: typeof sx, key: AxisKey): Tick[] =>
    [...new Set([s.min, s.max])].map((v) => ({ at: s.to(v), text: fmtAxis(v, key, normalized) }));
  const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const mx = avg(players.map((p) => p.x));
  const my = avg(players.map((p) => p.y));

  const groups = new Map<string, ScatterPoint>();
  for (const p of players) {
    const cx = sx.to(p.x);
    const cy = sy.to(p.y);
    // Au pixel près : deux points confondus à l'œil n'en font qu'un.
    const key = `${Math.round(cx)}:${Math.round(cy)}`;
    const point = groups.get(key);
    if (point) point.players.push(p);
    else groups.set(key, { players: [p], cx, cy, label: null });
  }
  const points = [...groups.values()];

  // Étiquettes : le joueur choisi d'abord et toujours, les autres s'il y a la
  // place. Mieux vaut un nom absent (le toucher l'affiche) que deux superposés.
  const isSelected = (p: ScatterPoint) => p.players.some((q) => q.id === selectedId);
  const taken: Box[] = points.map((p) => {
    const r = dotRadius(p) + 1;
    return { x0: p.cx - r, y0: p.cy - r, x1: p.cx + r, y1: p.cy + r };
  });
  for (const p of [...points].sort((a, b) => Number(isSelected(b)) - Number(isSelected(a)))) {
    const lead = p.players.find((q) => q.id === selectedId) ?? p.players[0];
    const text = p.players.length > 1 ? `${lead.name} +${p.players.length - 1}` : lead.name;
    const w = text.length * LABEL_SIZE * 0.58;
    const gap = dotRadius(p) + 4;
    const options = [
      { x: p.cx + gap, y: p.cy + 4, anchor: 'start' as const, x0: p.cx + gap },
      { x: p.cx - gap, y: p.cy + 4, anchor: 'end' as const, x0: p.cx - gap - w },
      { x: p.cx, y: p.cy - gap, anchor: 'middle' as const, x0: p.cx - w / 2 },
      { x: p.cx, y: p.cy + gap + 8, anchor: 'middle' as const, x0: p.cx - w / 2 },
    ].map((o) => ({ ...o, box: { x0: o.x0, x1: o.x0 + w, y0: o.y - 9, y1: o.y + 3 } }));
    const inside = options.filter((o) => o.box.x0 >= plot.left + 2 && o.box.x1 <= width && o.box.y0 >= 0 && o.box.y1 <= plot.bottom);
    const free = inside.find((o) => !taken.some((t) => overlaps(o.box, t)));
    const chosen = free ?? (isSelected(p) ? inside[0] : undefined);
    if (chosen) {
      p.label = { x: chosen.x, y: chosen.y, anchor: chosen.anchor, text };
      taken.push(chosen.box);
    }
  }

  return {
    points,
    hidden: rows.length - players.length,
    mean: { x: mx, y: my, cx: sx.to(mx), cy: sy.to(my) },
    ticks: { x: ticks(sx, x), y: ticks(sy, y) },
    plot,
  };
}

export function scatterSummary(points: ScatterPoint[], x: AxisKey, y: AxisKey, normalized: boolean): string {
  const list = points
    .flatMap((p) => p.players)
    .map((p) => `${p.name} : ${fmtAxis(p.x, x, normalized)}, ${fmtAxis(p.y, y, normalized)}`)
    .join('. ');
  return `Nuage de points, ${axisLabel(x, normalized)} en abscisse, ${axisLabel(y, normalized)} en ordonnée. ${list}`;
}
