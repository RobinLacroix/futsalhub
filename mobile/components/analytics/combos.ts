/** Miroir de app/webapp/manager/analytics/combos.ts : toute règle modifiée ici doit l'être aussi là-bas. */
/** Associations de joueurs : +/- et temps partagé des duos, trios et lignes. */
import { buildLineupSegments } from '../../lib/matchRotations';
import type { MatchEvent, Player } from '../../types';

function getCombinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [
    ...getCombinations(rest, k - 1).map(c => [first, ...c]),
    ...getCombinations(rest, k),
  ];
}

export interface ComboStats {
  playerIds: string[];
  pmGoals: number;
  pmShots: number;
  sharedTimeSec: number;
  pmGoalsPerMin: number;
  pmShotsPerMin: number;
}

/** Sous dix minutes ensemble, un seul but suffit à classer une association première. */
export const MIN_COMBO_SEC = 600;

export function computeAllComboStats(
  eventsByMatch: Record<string, MatchEvent[]>,
  filteredMatchIds: Set<string>,
  playerById: Map<string, Player>,
): Map<string, ComboStats> {
  const map = new Map<string, ComboStats>();
  const isOutfield = (pid: string) => {
    const p = playerById.get(pid);
    return !!p && (p.position ?? '').toLowerCase() !== 'gardien';
  };
  const ensure = (sorted: string[]): ComboStats => {
    const key = sorted.join('|');
    if (!map.has(key)) map.set(key, { playerIds: sorted, pmGoals: 0, pmShots: 0, sharedTimeSec: 0, pmGoalsPerMin: 0, pmShotsPerMin: 0 });
    return map.get(key)!;
  };
  const SCORING = new Set(['goal', 'opponent_goal', 'shot', 'shot_on_target', 'opponent_shot', 'opponent_shot_on_target']);

  Object.entries(eventsByMatch).forEach(([matchId, events]) => {
    if (!filteredMatchIds.has(matchId)) return;
    for (const half of [1, 2]) {
      for (const seg of buildLineupSegments(events, half)) {
        const outfield = seg.players.filter(isOutfield);
        for (const k of [2, 3, 4] as const)
          for (const combo of getCombinations(outfield, k))
            ensure([...combo].sort()).sharedTimeSec += seg.end - seg.start;
      }
    }
    events.forEach(ev => {
      if (!SCORING.has(ev.event_type) || !Array.isArray(ev.players_on_field)) return;
      const outfield = (ev.players_on_field as string[]).filter(isOutfield);
      const pmG = ev.event_type === 'goal' ? 1 : ev.event_type === 'opponent_goal' ? -1 : 0;
      const pmS = (ev.event_type === 'shot' || ev.event_type === 'shot_on_target') ? 1
        : (ev.event_type === 'opponent_shot' || ev.event_type === 'opponent_shot_on_target') ? -1 : 0;
      for (const k of [2, 3, 4] as const)
        for (const combo of getCombinations(outfield, k)) {
          const acc = ensure([...combo].sort());
          acc.pmGoals += pmG; acc.pmShots += pmS;
        }
    });
  });

  map.forEach(acc => {
    if (acc.sharedTimeSec > 0) {
      acc.pmGoalsPerMin = acc.pmGoals / (acc.sharedTimeSec / 60);
      acc.pmShotsPerMin = acc.pmShots / (acc.sharedTimeSec / 60);
    }
  });
  return map;
}

/** Les associations à mettre en avant : les meilleures par taille, et le duo qui coûte le plus. */
export function comboPicks(combos: ReadonlyMap<string, ComboStats>) {
  const ranked = (size: number) =>
    [...combos.values()]
      .filter((x) => x.playerIds.length === size && x.sharedTimeSec >= MIN_COMBO_SEC)
      .sort((a, b) => b.pmGoalsPerMin - a.pmGoalsPerMin);
  const best = (size: number) => ranked(size).find((x) => x.pmGoals > 0);
  return { line: best(4), trio: best(3), duo: best(2), weakDuo: ranked(2).reverse().find((x) => x.pmGoals < 0) };
}
