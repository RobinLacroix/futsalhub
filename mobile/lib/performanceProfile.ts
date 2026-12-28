/**
 * Profil de performance d'un joueur : agrégation, percentiles, paliers et
 * géométrie du graphique en secteurs.
 *
 * Fichier dupliqué à l'identique web / mobile (`lib/` et `mobile/lib/`), sans
 * import, comme `BodyMap`. Toute modification se reporte dans les deux.
 */

type CountKey =
  | 'goals' | 'shotsOnTarget' | 'shots' | 'assists' | 'recoveries' | 'ballLosses'
  | 'plusMinus' | 'saves' | 'goalsConceded';
export type StatKey = CountKey | 'playtimeSec' | 'savePercentage';
export type StatValues = Record<StatKey, number>;

/** Deux lectures : le cumul, ou ramené à 20 min de jeu, comme dans Analytics. */
export type ProfileView = 'total' | 'per20';
export const PROFILE_VIEWS: readonly { key: ProfileView; label: string }[] = [
  { key: 'total', label: 'Total' },
  { key: 'per20', label: 'Par 20 min' },
];

const REFERENCE_SEC = 20 * 60;
/** Sous un match entier de jeu, un ratio ne tient qu'à une ou deux actions. */
const MIN_RANKED_SEC = 40 * 60;

export interface ProfileAxis {
  key: StatKey;
  label: string;
  group: 'Finition' | 'Création' | 'Ballon' | 'Impact' | 'But';
  /** Moins il y en a, mieux c'est : le percentile est inversé. */
  lowerIsBetter?: boolean;
}

// Les axes d'un même groupe doivent se suivre : l'arc extérieur les relie.
const FIELD_AXES: readonly ProfileAxis[] = [
  { key: 'goals', label: 'Buts', group: 'Finition' },
  { key: 'shotsOnTarget', label: 'Tirs cadrés', group: 'Finition' },
  { key: 'shots', label: 'Tirs', group: 'Finition' },
  { key: 'assists', label: 'Passes déc.', group: 'Création' },
  { key: 'recoveries', label: 'Récup.', group: 'Ballon' },
  { key: 'ballLosses', label: 'Pertes', group: 'Ballon', lowerIsBetter: true },
  { key: 'plusMinus', label: '+/-', group: 'Impact' },
  { key: 'playtimeSec', label: 'Temps', group: 'Impact' },
];

const GK_AXES: readonly ProfileAxis[] = [
  { key: 'saves', label: 'Arrêts', group: 'But' },
  { key: 'savePercentage', label: '% arrêts', group: 'But' },
  { key: 'goalsConceded', label: 'Buts enc.', group: 'But' },
  { key: 'recoveries', label: 'Récup.', group: 'Ballon' },
  { key: 'playtimeSec', label: 'Temps', group: 'Impact' },
];

// ─── Agrégation ───────────────────────────────────────────────────────────────

export interface ProfileMatchRow {
  id: string;
  /** Feuille de match, JSON ou déjà décodée. */
  players: unknown;
}

export interface ProfileEventRow {
  match_id: string;
  half: number | null;
  match_time_seconds: number | null;
  player_id: string | null;
  event_type: string;
  players_on_field: string[] | null;
}

export interface ProfileViewData {
  player: StatValues;
  /** Meilleure valeur de l'effectif, gardiens compris. */
  best: StatValues;
  /** Joueurs de champ classables, sans identité ; vide si les gardiens sont inconnus. */
  field: StatValues[];
}

export interface PerformanceData {
  matchCount: number;
  /** Temps de jeu des matchs à la fois suivis et chronométrés, base de `per20`. */
  timedSec: number;
  views: Record<ProfileView, ProfileViewData>;
}

// Un but n'ajoute pas de tir : la base porte déjà son tir cadré apparié
// (`insert_match_event`, reprise 20260812100000 pour l'historique).
const EVENT_COUNTS: Record<string, readonly CountKey[]> = {
  goal: ['goals'],
  shot_on_target: ['shotsOnTarget', 'shots'],
  shot: ['shots'],
  assist: ['assists'],
  recovery: ['recoveries'],
  ball_recovery: ['recoveries'],
  ball_loss: ['ballLosses'],
};

const emptyCounts = (): Record<CountKey, number> => ({
  goals: 0, shotsOnTarget: 0, shots: 0, assists: 0, recoveries: 0, ballLosses: 0,
  plusMinus: 0, saves: 0, goalsConceded: 0,
});

export function computePerformance(
  matches: ProfileMatchRow[],
  events: ProfileEventRow[],
  playerId: string,
  goalkeeperIds: ReadonlySet<string> | null,
): PerformanceData {
  const init = () => ({
    matchCount: 0,
    totalSec: 0,
    timedSec: 0,
    timedMatches: new Set<string>(),
    all: emptyCounts(),
    timed: emptyCounts(),
  });
  type Acc = ReturnType<typeof init>;
  const per = new Map<string, Acc>();
  const ensure = (id: string) => {
    let acc = per.get(id);
    if (!acc) per.set(id, (acc = init()));
    return acc;
  };
  const trackedMatchIds = new Set(events.map((ev) => ev.match_id));

  for (const m of matches) {
    let sheet: { id: string; time_played?: number; assists?: number }[];
    try {
      const parsed = typeof m.players === 'string' ? JSON.parse(m.players) : m.players;
      if (!Array.isArray(parsed)) continue;
      sheet = parsed;
    } catch {
      continue;
    }
    const tracked = trackedMatchIds.has(m.id);
    for (const row of sheet) {
      const acc = ensure(row.id);
      const sec = Number(row.time_played) || 0;
      acc.matchCount++;
      acc.totalSec += sec;
      // Match jamais suivi en direct : ses passes déc. ne viennent que de la feuille.
      if (!tracked) acc.all.assists += Number(row.assists) || 0;
      // Un match sans événement ou sans chrono fausserait un ratio au temps de jeu.
      if (tracked && sec > 0) {
        acc.timedSec += sec;
        acc.timedMatches.add(m.id);
      }
    }
  }

  const add = (id: string, matchId: string, key: CountKey, n = 1) => {
    const acc = ensure(id);
    acc.all[key] += n;
    if (acc.timedMatches.has(matchId)) acc.timed[key] += n;
  };
  // Un but encaissé porte aussi, selon le match, un tir cadré adverse à la même
  // seconde. L'historique web ne l'a pas : on apparie au lieu de soustraire,
  // sinon ce tir passerait pour un arrêt.
  const at = (ev: ProfileEventRow) => `${ev.match_id}:${ev.half}:${ev.match_time_seconds}`;
  const goalShots = new Map<string, number>();
  for (const ev of events) {
    if (ev.event_type === 'opponent_goal') goalShots.set(at(ev), (goalShots.get(at(ev)) ?? 0) + 1);
  }

  for (const ev of events) {
    if (ev.event_type === 'opponent_shot_on_target') {
      const pending = goalShots.get(at(ev)) ?? 0;
      if (pending > 0) {
        goalShots.set(at(ev), pending - 1);
        continue;
      }
    }
    if (ev.player_id) {
      for (const key of EVENT_COUNTS[ev.event_type] ?? []) add(ev.player_id, ev.match_id, key);
    }
    for (const id of ev.players_on_field ?? []) {
      if (ev.event_type === 'goal') add(id, ev.match_id, 'plusMinus');
      else if (ev.event_type === 'opponent_goal') {
        add(id, ev.match_id, 'plusMinus', -1);
        add(id, ev.match_id, 'goalsConceded');
      } else if (ev.event_type === 'opponent_shot_on_target') add(id, ev.match_id, 'saves');
    }
  }

  const valuesOf = (acc: Acc, view: ProfileView): StatValues => {
    const counts = view === 'total' ? acc.all : acc.timed;
    const factor = view === 'total' ? 1 : acc.timedSec > 0 ? REFERENCE_SEC / acc.timedSec : 0;
    const scaled = Object.fromEntries(
      Object.entries(counts).map(([k, v]) => [k, v * factor]),
    ) as Record<CountKey, number>;
    const faced = counts.saves + counts.goalsConceded;
    return {
      ...scaled,
      playtimeSec: acc.totalSec,
      savePercentage: faced > 0 ? (counts.saves / faced) * 100 : 0,
    };
  };

  const target = per.get(playerId) ?? init();
  const viewData = (view: ProfileView): ProfileViewData => {
    const squad = [...per].filter(
      ([, a]) => a.matchCount > 0 && (view === 'total' || a.timedSec >= MIN_RANKED_SEC),
    );
    const player = valuesOf(target, view);
    const all = squad.map(([, a]) => valuesOf(a, view));
    const best = Object.fromEntries(
      (Object.keys(player) as StatKey[]).map((k) => [k, Math.max(0, ...all.map((v) => v[k]))]),
    ) as StatValues;
    return {
      player,
      best,
      field: goalkeeperIds
        ? squad.filter(([id]) => !goalkeeperIds.has(id)).map(([, a]) => valuesOf(a, view))
        : [],
    };
  };

  return {
    matchCount: target.matchCount,
    timedSec: target.timedSec,
    views: { total: viewData('total'), per20: viewData('per20') },
  };
}

// ─── Lecture ──────────────────────────────────────────────────────────────────

export type Tier = 'low' | 'mid' | 'good' | 'elite';

/** Seuils d'entrée des paliers, aussi tracés en anneaux pointillés. */
export const TIER_RINGS: readonly { tier: Tier; from: number }[] = [
  { tier: 'mid', from: 30 },
  { tier: 'good', from: 70 },
  { tier: 'elite', from: 90 },
];

const tierOf = (pct: number): Tier =>
  pct >= 90 ? 'elite' : pct >= 70 ? 'good' : pct >= 30 ? 'mid' : 'low';

/**
 * Couleur d'un secteur : palier si le joueur est classé, sinon famille de stats,
 * qui distingue sans juger (jamais de rouge).
 */
export type RowTone = Tier | ProfileAxis['group'];

/** En dessous, un rang entre joueurs de champ ne veut rien dire. */
const MIN_PLAYERS = 5;

export interface ProfileRow {
  axis: ProfileAxis;
  value: number;
  /** Longueur du secteur, 0-100. */
  score: number;
  /** null : pas de classement possible, `score` est alors un % du meilleur. */
  percentile: number | null;
  tone: RowTone;
  median: number | null;
  /** Positions 0-1 des joueurs de champ puis du joueur ; la droite est toujours le bon côté. */
  marks: number[];
  playerMark: number;
}

export interface Profile {
  rows: ProfileRow[];
  ranked: boolean;
  /** Légende sous le graphique : à qui on compare, ou pourquoi on ne classe pas. */
  note: string;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Rang médian : les ex aequo se partagent la place, personne n'est à 0 ni à 100. */
function percentileOf(value: number, all: number[], lowerIsBetter: boolean): number {
  const same = all.filter((v) => Math.abs(v - value) < 1e-9).length;
  const beaten = all.filter((v) => Math.abs(v - value) >= 1e-9 && (lowerIsBetter ? v > value : v < value)).length;
  return Math.round(((beaten + same / 2) / all.length) * 100);
}

export function buildProfile(data: PerformanceData, isGoalkeeper: boolean, view: ProfileView): Profile {
  const { player, best, field } = data.views[view];
  const enoughTime = view === 'total' || data.timedSec >= MIN_RANKED_SEC;
  const ranked = !isGoalkeeper && data.matchCount > 0 && enoughTime && field.length >= MIN_PLAYERS;
  // Ramené au temps de jeu, l'axe du temps de jeu n'a plus de sens.
  const axes = (isGoalkeeper ? GK_AXES : FIELD_AXES).filter((a) => view === 'total' || a.key !== 'playtimeSec');

  const rows = axes.map((axis): ProfileRow => {
    const value = player[axis.key];
    if (!ranked) {
      const max = axis.key === 'savePercentage' ? 100 : best[axis.key];
      const score = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
      return { axis, value, score, percentile: null, tone: axis.group, median: null, marks: [], playerMark: 0 };
    }
    const all = field.map((s) => s[axis.key]);
    const min = Math.min(...all);
    const range = Math.max(...all) - min;
    const pos = (v: number) => {
      const x = range > 0 ? (v - min) / range : 0.5;
      return axis.lowerIsBetter ? 1 - x : x;
    };
    const percentile = percentileOf(value, all, !!axis.lowerIsBetter);
    return {
      axis, value, score: percentile, percentile, tone: tierOf(percentile),
      median: median(all), marks: all.map(pos), playerMark: pos(value),
    };
  });

  const unranked = "Couleurs par famille de stats, longueur en % du meilleur de l'effectif.";
  const note = ranked
    ? `Couleur et longueur : percentile parmi les ${field.length} joueurs de champ ${view === 'total' ? 'ayant joué' : 'ayant au moins 40 min de jeu'}, gardiens exclus. Pour les pertes, moins il y en a, plus le percentile est haut.`
    : !enoughTime
      ? `Moins de 40 min de jeu chronométrées : pas de classement. ${unranked}`
      : isGoalkeeper
        ? unranked
        : `Classement indisponible. ${unranked}`;
  return { rows, ranked, note };
}

export function formatStat(v: number, key: StatKey, view: ProfileView): string {
  if (key === 'playtimeSec') return `${Math.round(v / 60)} min`;
  if (key === 'savePercentage') return `${Math.round(v)} %`;
  // Une médiane de cumuls peut tomber sur un demi.
  const digits = Number.isInteger(v) || Math.abs(v) >= 10 ? 0 : view === 'total' || Math.abs(v) >= 1 ? 1 : 2;
  const text = v.toFixed(digits).replace('.', ',');
  return key === 'plusMinus' && v > 0 ? `+${text}` : text;
}

export function profileSummary(rows: ProfileRow[], view: ProfileView): string {
  return rows
    .map((r) => `${r.axis.label} : ${formatStat(r.value, r.axis.key, view)}${r.percentile !== null ? `, percentile ${r.percentile}` : ''}`)
    .join('. ');
}

// ─── Géométrie ────────────────────────────────────────────────────────────────

const HOLE = 0.12;

/** Rayon d'un score 0-100, en laissant un trou central. */
export const radiusOf = (score: number, R: number) =>
  R * (HOLE + (1 - HOLE) * (Math.min(100, Math.max(0, score)) / 100));

/** Angle au milieu du secteur i, le premier démarrant à midi. */
export const midAngle = (i: number, n: number) => -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n;

const at = (cx: number, cy: number, r: number, a: number) =>
  `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;

/** Secteur d'anneau, du trou central au rayon du score. */
export function wedgePath(cx: number, cy: number, R: number, i: number, n: number, score: number): string {
  const half = Math.PI / n - 0.02;
  const a0 = midAngle(i, n) - half;
  const a1 = midAngle(i, n) + half;
  const r0 = R * HOLE;
  // Un score nul garde un liseré visible plutôt qu'un secteur absent.
  const r1 = radiusOf(Math.max(score, 3), R);
  return `M ${at(cx, cy, r0, a0)} L ${at(cx, cy, r1, a0)} A ${r1.toFixed(2)} ${r1.toFixed(2)} 0 0 1 ${at(cx, cy, r1, a1)} L ${at(cx, cy, r0, a1)} A ${r0.toFixed(2)} ${r0.toFixed(2)} 0 0 0 ${at(cx, cy, r0, a0)} Z`;
}

/** Arcs extérieurs, un par groupe d'axes consécutifs. */
export function groupArcs(cx: number, cy: number, r: number, axes: readonly ProfileAxis[]): string[] {
  const n = axes.length;
  const step = (2 * Math.PI) / n;
  const arcs: string[] = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && axes[j + 1].group === axes[i].group) j++;
    const a0 = midAngle(i, n) - step / 2 + 0.04;
    const a1 = midAngle(j, n) + step / 2 - 0.04;
    arcs.push(`M ${at(cx, cy, r, a0)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${at(cx, cy, r, a1)}`);
    i = j + 1;
  }
  return arcs;
}
