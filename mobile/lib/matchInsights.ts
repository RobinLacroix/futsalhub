/**
 * Calculs du jeu à 5, partagés par la saisie, le rapport de match et l'Analyse.
 *
 * Les fonctions prennent une LISTE DE MATCHS (les actions de chacun) : le
 * rapport en passe un, l'Analyse en passe une saison. Règles pures, sans réseau.
 */

import type { LineupEvent } from './matchRotations';
import type { LocatedEvent } from './shotLocation';

export type InsightEvent = LineupEvent & LocatedEvent & { goal_type?: string | null };
export type MatchEvents = InsightEvent[];

const HALVES = [1, 2] as const;

const byTime = (a: InsightEvent, b: InsightEvent) =>
  a.half - b.half ||
  a.match_time_seconds - b.match_time_seconds ||
  (a.created_at ?? '').localeCompare(b.created_at ?? '');

// ─── Jeu à 5 (gardien volant) ────────────────────────────────────────────────

export const POWER_PLAY = {
  us: { start: 'power_play_start', end: 'power_play_end' },
  opponent: { start: 'opponent_power_play_start', end: 'opponent_power_play_end' },
} as const;
export type PowerPlaySide = keyof typeof POWER_PLAY;
export const POWER_PLAY_SIDES: PowerPlaySide[] = ['us', 'opponent'];

export interface PowerPlayStats {
  periods: number;
  seconds: number;
  goalsFor: number;
  goalsAgainst: number;
}

/**
 * `side` = l'équipe qui joue avec un gardien volant. Une période jamais
 * arrêtée se termine à la dernière action de la mi-temps.
 */
export function computePowerPlay(matches: MatchEvents[], side: PowerPlaySide): PowerPlayStats {
  const { start, end } = POWER_PLAY[side];
  const out: PowerPlayStats = { periods: 0, seconds: 0, goalsFor: 0, goalsAgainst: 0 };
  matches.forEach((events) =>
    HALVES.forEach((half) => {
      const list = events.filter((e) => e.half === half).sort(byTime);
      let since: number | null = null;
      list.forEach((e) => {
        if (e.event_type === start && since === null) {
          since = e.match_time_seconds;
          out.periods++;
        } else if (since === null) {
          return;
        } else if (e.event_type === end) {
          out.seconds += e.match_time_seconds - since;
          since = null;
        } else if (e.event_type === 'goal') out.goalsFor++;
        else if (e.event_type === 'opponent_goal') out.goalsAgainst++;
      });
      if (since !== null) out.seconds += list[list.length - 1].match_time_seconds - since;
    })
  );
  return out;
}

/** Jeu à 5 en cours, d'après les actions déjà saisies dans la mi-temps. */
export function activePowerPlay(
  events: { event_type: string; half: number; match_time_seconds: number }[],
  half: number
): { side: PowerPlaySide; since: number } | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.half !== half) continue;
    for (const side of POWER_PLAY_SIDES) {
      if (e.event_type === POWER_PLAY[side].end) return null;
      if (e.event_type === POWER_PLAY[side].start) return { side, since: e.match_time_seconds };
    }
  }
  return null;
}
