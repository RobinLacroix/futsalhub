/** Données de l'Effectif au-delà de la liste : séances de la saison et +/− des matchs. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getTeamFeedbackForLastSessions, type TeamFeedbackRow } from '../../lib/services/feedback';
import { getEventsByMatchId } from '../../lib/services/matchEvents';
import { getMatchesByTeam } from '../../lib/services/matches';
import { getTrainingsByTeam } from '../../lib/services/trainings';
import type { Match, MatchEvent, Training } from '../../types';
import { buildPlayerStats } from '../analytics/aggregate';
import { FORM_SESSIONS } from './sessionStats';

export type LoadState = 'loading' | 'ready' | 'error';

export function useSquadSessionData(teamId: string, season: string) {
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [feedback, setFeedback] = useState<TeamFeedbackRow[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    if (!teamId) return;
    try {
      const [t, f] = await Promise.all([
        getTrainingsByTeam(teamId, season),
        // La requête part de la séance la plus lointaine : on garde de la marge pour celles à venir.
        getTeamFeedbackForLastSessions(teamId, FORM_SESSIONS * 4),
      ]);
      if (id !== request.current) return;
      setTrainings(t);
      setFeedback(f);
      setState('ready');
    } catch {
      if (id === request.current) setState('error');
    }
  }, [teamId, season]);

  useEffect(() => {
    setTrainings([]);
    setFeedback([]);
    setState('loading');
    void refresh();
  }, [refresh]);

  return { trainings, feedback, state, refresh };
}

/** +/− par joueur. Lit tous les événements de la saison : chargé à la première ouverture des colonnes Matchs. */
export function usePlusMinus(teamId: string, season: string, competition: string, enabled: boolean): Map<string, number> | null {
  const [data, setData] = useState<{ key: string; matches: Match[]; events: Record<string, MatchEvent[]> } | null>(null);
  const key = `${teamId}|${season}`;
  const ready = data?.key === key;

  useEffect(() => {
    if (!enabled || !teamId || ready) return;
    let stale = false;
    (async () => {
      try {
        const matches = await getMatchesByTeam(teamId, season);
        const lists = await Promise.all(matches.map((m) => getEventsByMatchId(m.id)));
        if (!stale) setData({ key, matches, events: Object.fromEntries(matches.map((m, i) => [m.id, lists[i]])) });
      } catch { /* la colonne reste vide, le reste de la liste est exploitable */ }
    })();
    return () => { stale = true; };
  }, [enabled, teamId, season, key, ready]);

  return useMemo(() => {
    if (!data || data.key !== key) return null;
    const wanted = competition.toLowerCase();
    const ids = new Set(data.matches.filter((m) => competition === 'all' || (m.competition ?? '').trim().toLowerCase() === wanted).map((m) => m.id));
    const onField = new Set(Object.values(data.events).flat().flatMap((e) => (Array.isArray(e.players_on_field) ? e.players_on_field : [])));
    const stats = buildPlayerStats({ eventsByMatch: data.events, matches: data.matches, filteredMatchIds: ids, players: [], clubPlayerIds: onField });
    return new Map(stats.map((s) => [s.playerId, s.plusMinusGoals]));
  }, [data, key, competition]);
}
