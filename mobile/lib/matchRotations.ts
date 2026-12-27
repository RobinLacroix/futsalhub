/**
 * Compositions successives et passages des joueurs, reconstruits depuis
 * `players_on_field`.
 *
 * Fichier dupliqué verbatim web / mobile (`lib/matchRotations.ts` et
 * `mobile/lib/matchRotations.ts`) : toute modification se reporte dans le jumeau.
 *
 * - Un changement est daté de la première action qui porte la nouvelle
 *   composition. Il est exact si le changement a été enregistré, sinon il est
 *   placé un peu trop tard.
 * - Aucune action ne marque la fin d'une période : on retient la dernière
 *   action saisie, comme `halfDurationsMinutes` dans `matchMomentum.ts`.
 */

export interface LineupEvent {
  event_type: string;
  match_time_seconds: number;
  half: number;
  player_id?: string | null;
  players_on_field?: string[] | null;
  created_at?: string;
}

export interface LineupSegment {
  players: string[];
  start: number;
  end: number;
}

export interface Stint {
  start: number;
  end: number;
}

function lineupEvents(events: LineupEvent[], half: number) {
  return events
    .filter((e) => e.half === half && Array.isArray(e.players_on_field) && e.players_on_field.length > 0)
    .map((e) => ({ ...e, players: e.players_on_field as string[] }))
    .sort(
      (a, b) =>
        a.match_time_seconds - b.match_time_seconds ||
        // À la même seconde, l'ordre de saisie dit si le but précède le changement.
        (a.created_at ?? '').localeCompare(b.created_at ?? '')
    );
}

const lineupKey = (players: string[]) => [...players].sort().join('|');

/** Compositions successives d'une période, sans trou, jusqu'à la dernière action. */
export function buildLineupSegments(events: LineupEvent[], half: number): LineupSegment[] {
  const evs = lineupEvents(events, half);
  if (evs.length === 0) return [];

  let players = evs[0].players;
  let start = 0;

  // Un changement porte la composition APRÈS l'entrée du remplaçant. S'il ouvre
  // la période, les joueurs d'avant ne sont connus que par la période précédente.
  if (evs[0].event_type === 'substitution' && evs[0].match_time_seconds > 0) {
    const previous = half === 2 ? lineupEvents(events, 1).pop()?.players : undefined;
    const out = evs[0].player_id;
    const entered = previous ? players.filter((id) => !previous.includes(id)) : [];
    if (previous && out && previous.includes(out) && entered.length === 1) players = previous;
    else start = evs[0].match_time_seconds;
  }

  const segments: LineupSegment[] = [];
  const close = (end: number) => {
    if (end > start) segments.push({ players, start, end });
  };
  evs.forEach((e) => {
    if (lineupKey(e.players) === lineupKey(players)) return;
    close(e.match_time_seconds);
    players = e.players;
    start = e.match_time_seconds;
  });
  close(evs[evs.length - 1].match_time_seconds);
  return segments;
}

/** Passages de chaque joueur dans une période : début et fin, en secondes. */
export function buildStints(events: LineupEvent[], half: number): Map<string, Stint[]> {
  const out = new Map<string, Stint[]>();
  buildLineupSegments(events, half).forEach((seg) => {
    new Set(seg.players).forEach((id) => {
      const list = out.get(id) ?? [];
      const last = list[list.length - 1];
      if (last && last.end === seg.start) last.end = seg.end;
      else list.push({ start: seg.start, end: seg.end });
      out.set(id, list);
    });
  });
  return out;
}
