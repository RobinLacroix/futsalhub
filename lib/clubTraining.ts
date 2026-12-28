/**
 * Suivi de la formation du club : joueurs « formés au club » sur les feuilles
 * de match. Calcul pur, miroir exact entre `lib/clubTraining.ts` (web) et
 * `mobile/lib/clubTraining.ts`.
 *
 * Un match compte s'il est joué (date passée) et que sa feuille n'est pas vide.
 * Le temps de jeu suit la règle de `aggregate.ts` : seuls les matchs suivis en
 * direct en ont un, la feuille prime, sinon on reconstruit depuis les événements.
 */

import type { Match, MatchEvent } from '@/types';
import { computePlayingTime, parseMatchPlayers } from '@/app/webapp/manager/analytics/aggregate';

export const CLUB_TRAINED_HINT = 'Repère conseillé : au moins 3 saisons au club avant 21 ans.';

/** La catégorie est un texte libre sur mobile (« Senior », « Séniors R1 »…). */
export function isSeniorTeam(team: { category?: string | null } | null | undefined): boolean {
  return (team?.category ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .includes('senior');
}

export interface ClubTrainingPoint {
  matchId: string;
  title: string;
  /** Date courte, ex. « 12/9 ». */
  label: string;
  trained: number;
  total: number;
}

export interface ClubTrainingSummary {
  /** Un point par match retenu, du plus ancien au plus récent. */
  points: ClubTrainingPoint[];
  /** Moyenne de formés au club par feuille, `null` sans feuille. */
  average: number | null;
  /** Matchs avec au moins `target` formés au club, `null` sans objectif. */
  matchesAtTarget: number | null;
  /** Part du temps de jeu donnée aux formés au club (0 à 1), `null` si non mesurable. */
  timeShare: number | null;
  /** Matchs suivis en direct sur lesquels `timeShare` est calculée. */
  timedMatches: number;
}

export function summarizeClubTraining(input: {
  matches: Match[];
  eventsByMatch: Record<string, MatchEvent[]>;
  trainedIds: Set<string>;
  target: number | null;
  now?: number;
}): ClubTrainingSummary {
  const { matches, eventsByMatch, trainedIds, target, now = Date.now() } = input;
  const time = (m: Match) => new Date(m.date as string).getTime();

  const points: ClubTrainingPoint[] = [];
  let trainedSeconds = 0;
  let totalSeconds = 0;
  let timedMatches = 0;

  matches
    .filter((m) => time(m) <= now)
    .sort((a, b) => time(a) - time(b))
    .forEach((m) => {
      const sheet = parseMatchPlayers(m).filter((p) => p.id);
      const ids = new Set(sheet.map((p) => p.id));
      if (ids.size === 0) return;

      points.push({
        matchId: m.id,
        title: m.title || m.opponent_team || 'Match',
        label: new Date(time(m)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' }),
        trained: countClubTrained(ids, trainedIds),
        total: ids.size,
      });

      const events = eventsByMatch[m.id] ?? [];
      if (events.length === 0) return;
      const fromSheet = new Map(
        sheet.filter((p) => (p.time_played ?? 0) > 0).map((p) => [p.id, p.time_played as number])
      );
      let matchSeconds = 0;
      (fromSheet.size > 0 ? fromSheet : computePlayingTime(events)).forEach((sec, id) => {
        matchSeconds += sec;
        if (trainedIds.has(id)) trainedSeconds += sec;
      });
      if (matchSeconds > 0) {
        totalSeconds += matchSeconds;
        timedMatches += 1;
      }
    });

  return {
    points,
    average: points.length ? points.reduce((s, p) => s + p.trained, 0) / points.length : null,
    matchesAtTarget: target ? points.filter((p) => p.trained >= target).length : null,
    timeShare: totalSeconds > 0 ? trainedSeconds / totalSeconds : null,
    timedMatches,
  };
}

export function countClubTrained(ids: Iterable<string>, trainedIds: Set<string>): number {
  let n = 0;
  for (const id of ids) if (trainedIds.has(id)) n += 1;
  return n;
}

/** Ex. « 4 formés au club sur 12, objectif 5 ». */
export function clubTrainedLabel(trained: number, total: number, target: number | null): string {
  const base = `${trained} formé${trained > 1 ? 's' : ''} au club sur ${total}`;
  return target ? `${base}, objectif ${target}` : base;
}
