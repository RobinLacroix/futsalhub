/** Filtres de l'Analyse et calculs d'équipe sur la sélection. Espaces coach et joueur. */

import { useMemo, useState } from 'react';
import type { Match, MatchEvent, Player } from '../../types';
import { GOAL_TYPES } from './goalTypes';
import { buildTeamDashboard, type GoalTypeRow } from './teamDashboard';

export const LOCATION_FILTERS = ['all', 'Domicile', 'Extérieur'] as const;
export const COMPETITION_FILTERS = ['all', 'Championnat', 'Coupe', 'Amical'] as const;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const TYPE_TITLES: Record<GoalTypeRow['key'], string> = {
  offensive: 'Phase offensive', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité',
};

/** `players` sert à reconnaître les gardiens ; vide côté joueur, qui ne lit pas l'effectif. */
export function useTeamSelection(matches: Match[], eventsByMatch: Record<string, MatchEvent[]>, players: Player[]) {
  const [filterLoc, setFilterLoc] = useState('all');
  const [filterComp, setFilterComp] = useState('all');

  const filteredMatches = useMemo(
    () => matches.filter((m) =>
      (filterLoc === 'all' || norm(m.location ?? '') === norm(filterLoc))
      && (filterComp === 'all' || norm(m.competition ?? '') === norm(filterComp))),
    [matches, filterLoc, filterComp],
  );
  const filteredMatchIds = useMemo(() => new Set(filteredMatches.map((m) => m.id)), [filteredMatches]);
  const matchEvents = useMemo(() => filteredMatches.map((m) => eventsByMatch[m.id] ?? []), [filteredMatches, eventsByMatch]);

  const dashboard = useMemo(() => buildTeamDashboard(filteredMatches, eventsByMatch, players), [filteredMatches, eventsByMatch, players]);

  const teamStats = useMemo(() => {
    const rows = dashboard.matches;
    const count = (result: 'W' | 'D' | 'L') => rows.filter((m) => m.result === result).length;
    return {
      played: rows.length,
      wins: count('W'), draws: count('D'), losses: count('L'),
      goalsFor: rows.reduce((s, m) => s + m.scored, 0),
      goalsAgainst: rows.reduce((s, m) => s + m.conceded, 0),
      cleanSheets: rows.filter((m) => m.conceded === 0).length,
      /** Du plus récent au plus ancien. */
      form: rows.slice(-5).reverse().map((m) => m.result),
    };
  }, [dashboard]);

  const goalsByType = useMemo((): GoalTypeRow[] => {
    const events = matchEvents.flat();
    const count = (event: string, type: string) => events.filter((e) => e.event_type === event && e.goal_type === type).length;
    return GOAL_TYPES.map((key) => ({ key, label: TYPE_TITLES[key], scored: count('goal', key), conceded: count('opponent_goal', key) }));
  }, [matchEvents]);

  return { filterLoc, setFilterLoc, filterComp, setFilterComp, filteredMatches, filteredMatchIds, matchEvents, dashboard, teamStats, goalsByType };
}

export type TeamSelection = ReturnType<typeof useTeamSelection>;
