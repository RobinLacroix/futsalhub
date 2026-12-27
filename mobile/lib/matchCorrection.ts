/**
 * Correction des actions d'un match terminé : règles pures, sans réseau.
 */

import type { MatchEvent, MatchEventType, MatchPlayer } from '../types';

const PAIR: Partial<Record<MatchEventType, MatchEventType>> = {
  goal: 'shot_on_target',
  opponent_goal: 'opponent_shot_on_target',
};

/**
 * Relie chaque but à son tir cadré automatique (même instant, même joueur).
 * Un tir placé sur le terrain a été saisi à part : ce n'est jamais un apparié.
 */
export function pairedShots(events: MatchEvent[]): Map<string, MatchEvent> {
  const taken = new Set<string>();
  const out = new Map<string, MatchEvent>();
  events.forEach((g) => {
    const type = PAIR[g.event_type];
    if (!type) return;
    const shot = events.find(
      (e) =>
        e.event_type === type &&
        !taken.has(e.id) &&
        e.half === g.half &&
        e.match_time_seconds === g.match_time_seconds &&
        (e.player_id ?? null) === (g.player_id ?? null) &&
        e.location_x == null
    );
    if (!shot) return;
    taken.add(shot.id);
    out.set(g.id, shot);
  });
  return out;
}

/**
 * Actions à montrer au coach. Les tirs appariés suivent leur but, et les
 * changements ne se corrigent pas ici : ils fixent les temps de jeu.
 */
export function editableEvents(events: MatchEvent[]): MatchEvent[] {
  const hidden = new Set([...pairedShots(events).values()].map((e) => e.id));
  return events
    .filter((e) => e.event_type !== 'substitution' && !hidden.has(e.id))
    .sort((a, b) => a.half - b.half || a.match_time_seconds - b.match_time_seconds);
}

/** Joueurs présents à un instant, d'après l'action précédente la plus proche. */
export function lineupAt(events: MatchEvent[], half: 1 | 2, seconds: number): string[] {
  const inHalf = events
    .filter((e) => e.half === half && (e.players_on_field?.length ?? 0) > 0)
    .sort((a, b) => a.match_time_seconds - b.match_time_seconds);
  const before = inHalf.filter((e) => e.match_time_seconds <= seconds);
  return (before[before.length - 1] ?? inHalf[0])?.players_on_field ?? [];
}

export type EventDraft = Pick<MatchEvent, 'event_type' | 'match_time_seconds' | 'half'> & {
  player_id: string | null;
  goal_type: MatchEvent['goal_type'];
  location_x: number | null;
  location_y: number | null;
};

/** Joueurs présents à enregistrer avec l'action corrigée. */
export function lineupForDraft(
  events: MatchEvent[],
  draft: EventDraft,
  previous: MatchEvent | null
): string[] {
  const sameMoment =
    !!previous &&
    previous.half === draft.half &&
    previous.match_time_seconds === draft.match_time_seconds;
  let field = sameMoment
    ? previous.players_on_field ?? []
    : lineupAt(events.filter((e) => e.id !== previous?.id), draft.half, draft.match_time_seconds);

  // Un carton rouge s'enregistre sans l'exclu (voir `recordEvent`). Si le
  // carton change de joueur ou de type, l'ancien exclu était bien sur le terrain.
  if (sameMoment && previous.event_type === 'red_card' && previous.player_id) {
    if (!field.includes(previous.player_id)) field = [...field, previous.player_id];
  }
  if (draft.event_type === 'red_card') field = field.filter((id) => id !== draft.player_id);
  return field;
}

type Counted = { event_type: MatchEventType; player_id?: string | null };

/**
 * Score et feuille de match après correction.
 *
 * On applique la DIFFÉRENCE, on ne recompte pas : un score corrigé à la main ou
 * un but jamais saisi en direct doivent survivre à la correction d'une perte
 * de balle. Le temps de jeu n'est pas touché.
 */
export function applyCorrection(
  match: { score_team: number; score_opponent: number; players: MatchPlayer[] },
  removed: Counted | null,
  added: Counted | null
): { score_team: number; score_opponent: number; players: MatchPlayer[] } {
  let { score_team, score_opponent } = match;
  const players = match.players.map((p) => ({ ...p }));

  const count = (e: Counted | null, sign: 1 | -1) => {
    if (!e) return;
    if (e.event_type === 'goal') score_team += sign;
    if (e.event_type === 'opponent_goal') score_opponent += sign;
    const p = players.find((x) => x.id === e.player_id);
    if (!p) return;
    const add = (n: number | undefined) => Math.max(0, (n ?? 0) + sign);
    if (e.event_type === 'goal') p.goals = add(p.goals);
    if (e.event_type === 'assist') p.assists = add(p.assists);
    if (e.event_type === 'yellow_card') p.yellow_cards = add(p.yellow_cards);
    if (e.event_type === 'red_card') p.red_cards = add(p.red_cards);
  };
  count(removed, -1);
  count(added, 1);

  return {
    score_team: Math.max(0, score_team),
    score_opponent: Math.max(0, score_opponent),
    players,
  };
}

/** « 12:30 », « 12.30 » ou « 12 » vers des secondes. `null` si illisible. */
export function parseClock(text: string): number | null {
  const m = /^\s*(\d{1,3})(?:\s*[:.,h' ]\s*([0-5]?\d))?\s*$/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
}
