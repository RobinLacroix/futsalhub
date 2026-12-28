/**
 * Infériorité numérique après un carton rouge.
 *
 * Règle appliquée : le joueur exclu ne revient plus. L'équipe joue à un de
 * moins pendant deux minutes de chrono, ou jusqu'au premier but encaissé, puis
 * un remplaçant (jamais l'exclu) peut entrer.
 *
 * Le temps restant se CALCULE depuis l'instant du carton, il ne se décompte
 * pas : une pause du chrono, une mise en veille ou une relance de l'app ne
 * peuvent donc pas le décaler.
 *
 * Limite assumée : les expulsions adverses ne sont pas suivies. Si les deux
 * équipes sont réduites au même nombre, le règlement ne libère personne sur un
 * but, alors qu'ici le but encaissé autorise toujours à compléter.
 */

import type { MatchEvent } from '../../types';
import { FIELD_SIZE, HALF_DURATION_SEC } from './recorderModel';

export const PENALTY_SEC = 120;

export interface Penalty {
  playerId: string;
  half: 1 | 2;
  /** Chrono au moment du carton, ou 0 si la sanction a passé la mi-temps. */
  startedAt: number;
  /** Secondes déjà purgées dans la mi-temps précédente. */
  served: number;
  /** Levée par un but encaissé. */
  endedByGoal: boolean;
}

export function penaltyRemaining(p: Penalty, half: 1 | 2, seconds: number): number {
  if (p.endedByGoal) return 0;
  const inHalf = p.half === half ? Math.max(0, seconds - p.startedAt) : half > p.half ? seconds : 0;
  return Math.max(0, PENALTY_SEC - p.served - inHalf);
}

/** Reporte les sanctions en cours sur la seconde période, qui repart de zéro. */
export function carryPenalties(list: Penalty[], seconds: number): Penalty[] {
  return list.map((p) =>
    p.half === 1
      ? { ...p, half: 2, startedAt: 0, served: p.served + Math.max(0, seconds - p.startedAt) }
      : p
  );
}

/** But encaissé : lève la plus ancienne sanction encore en cours, une seule. */
export function liftOldest(list: Penalty[], half: 1 | 2, seconds: number): Penalty[] {
  const idx = list.findIndex((p) => penaltyRemaining(p, half, seconds) > 0);
  return idx === -1 ? list : list.map((p, i) => (i === idx ? { ...p, endedByGoal: true } : p));
}

/** Annulation d'un but encaissé : la dernière sanction levée reprend. */
export function restoreLastLifted(list: Penalty[]): Penalty[] {
  const idx = list.map((p) => p.endedByGoal).lastIndexOf(true);
  return idx === -1 ? list : list.map((p, i) => (i === idx ? { ...p, endedByGoal: false } : p));
}

type Moment = { half: number; match_time_seconds: number; created_at?: string };

const byTime = (a: Moment, b: Moment) =>
  a.half - b.half ||
  a.match_time_seconds - b.match_time_seconds ||
  // À la même seconde, l'ordre de saisie dit si le but précède le changement.
  (a.created_at ?? '').localeCompare(b.created_at ?? '');

/**
 * Joueurs sur le terrain à la reprise d'un match : la dernière composition
 * enregistrée, ou les premiers convoqués si rien n'a encore été saisi.
 */
export function resumeField(events: MatchEvent[], convokedIds: string[]): string[] {
  const last = events
    .filter((e) => (e.players_on_field?.length ?? 0) > 0)
    .sort(byTime)
    .pop();
  const field = [...new Set(last?.players_on_field ?? [])]
    .filter((id) => convokedIds.includes(id))
    .slice(0, FIELD_SIZE);
  // Une action ancienne ou venue du web peut porter une composition incomplète.
  for (const id of convokedIds) {
    if (field.length >= FIELD_SIZE) break;
    if (!field.includes(id)) field.push(id);
  }
  return field;
}

const SNAPSHOT_EVENTS = ['substitution', 'red_card', 'goal', 'opponent_goal'];

/**
 * La copie locale est écrite à chaque changement, expulsion et but : si la base
 * en contient un plus récent, il vient d'un autre appareil, et la composition
 * comme le score de la copie locale sont périmés.
 */
export function isSnapshotStale(
  saved: { half: number; seconds: number },
  events: Pick<MatchEvent, 'event_type' | 'half' | 'match_time_seconds'>[]
): boolean {
  return events.some(
    (e) =>
      SNAPSHOT_EVENTS.includes(e.event_type) &&
      (e.half > saved.half || (e.half === saved.half && e.match_time_seconds > saved.seconds))
  );
}

/**
 * Composition et sanctions à la reprise d'un match qui compte un carton rouge.
 *
 * `null` sans carton rouge : l'appelant passe alors par `resumeField`.
 */
export function resumeAfterRedCard(
  events: MatchEvent[],
  convokedIds: string[]
): { field: string[]; penalties: Penalty[] } | null {
  const reds = events.filter((e) => e.event_type === 'red_card' && e.player_id);
  if (reds.length === 0) return null;

  const expelled = new Set(reds.map((e) => e.player_id as string));
  const eligible = convokedIds.filter((id) => !expelled.has(id));
  const withField = events.filter((e) => (e.players_on_field?.length ?? 0) > 0);
  const lastField = withField[withField.length - 1]?.players_on_field ?? [];

  // Des événements anciens ou saisis sur le web gardent l'exclu parmi les
  // joueurs présents : la composition y reste complète, donc aucune sanction.
  const missing = Math.max(0, Math.min(FIELD_SIZE, convokedIds.length) - lastField.length);
  const last = events[events.length - 1];
  const penalties: Penalty[] = (missing > 0 ? reds.slice(-missing) : []).map((e) => {
    const crossed = e.half === 1 && last.half === 2;
    const base: Penalty = {
      playerId: e.player_id as string,
      half: crossed ? 2 : e.half,
      startedAt: crossed ? 0 : e.match_time_seconds,
      // La fin réelle de la première période n'est pas en base : 20 min.
      served: crossed ? Math.max(0, HALF_DURATION_SEC - e.match_time_seconds) : 0,
      endedByGoal: false,
    };
    return base;
  });

  // Rejoue les buts encaissés depuis chaque carton.
  let resolved = penalties;
  events.forEach((g, i) => {
    if (g.event_type !== 'opponent_goal') return;
    const idx = resolved.findIndex((p) => {
      const red = reds.find((e) => e.player_id === p.playerId)!;
      if (p.endedByGoal || events.indexOf(red) > i) return false;
      const elapsed =
        red.half === g.half
          ? g.match_time_seconds - red.match_time_seconds
          : HALF_DURATION_SEC - red.match_time_seconds + g.match_time_seconds;
      return elapsed < PENALTY_SEC;
    });
    if (idx !== -1) resolved = resolved.map((p, j) => (j === idx ? { ...p, endedByGoal: true } : p));
  });

  const field = lastField.filter((id) => eligible.includes(id));
  const target = Math.min(FIELD_SIZE - resolved.length, eligible.length);
  for (const id of eligible) {
    if (field.length >= target) break;
    if (!field.includes(id)) field.push(id);
  }
  return { field, penalties: resolved };
}
