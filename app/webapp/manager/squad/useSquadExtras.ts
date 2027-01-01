/** Données de l'Effectif au-delà de la liste : séances de la saison et +/− des matchs. */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { getTeamFeedbackForLastSessions, matchEventsService, matchesService, trainingsService, type TeamFeedbackRow } from '@/lib/services';
import type { Match, MatchEvent, Training } from '@/types';
import { buildPlayerStats } from '../analytics/aggregate';
import { FORM_SESSIONS } from './sessionStats';

export function useSquadSessionData(teamId: string | undefined, season: string) {
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [feedback, setFeedback] = useState<TeamFeedbackRow[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let stale = false;
    setTrainings([]);
    setFeedback([]);
    setState('loading');
    if (!teamId) return;
    Promise.all([
      trainingsService.getTrainingsByTeam(teamId, season),
      // La requête part de la séance la plus lointaine : on garde de la marge pour celles à venir.
      getTeamFeedbackForLastSessions(teamId, FORM_SESSIONS * 4),
    ]).then(([t, f]) => {
      if (stale) return;
      setTrainings(t);
      setFeedback(f);
      setState('ready');
    }).catch(() => { if (!stale) setState('error'); });
    return () => { stale = true; };
  }, [teamId, season]);

  return { trainings, feedback, state };
}

/** +/− par joueur. Lit tous les événements de la saison : chargé à la première ouverture des colonnes Matchs. */
export function usePlusMinus(teamId: string | undefined, season: string, competition: string, enabled: boolean): Map<string, number> | null {
  const [data, setData] = useState<{ key: string; matches: Match[]; events: Record<string, MatchEvent[]> } | null>(null);
  const key = `${teamId}|${season}`;
  const ready = data?.key === key;

  useEffect(() => {
    if (!enabled || !teamId || ready) return;
    let stale = false;
    (async () => {
      try {
        const matches = await matchesService.getMatchesByTeam(teamId, season);
        const lists = await Promise.all(matches.map((m) => matchEventsService.getEventsByMatch(m.id)));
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
