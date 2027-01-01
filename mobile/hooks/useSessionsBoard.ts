/** Données du menu Séances. Jumeau web : `app/webapp/library/sessions/useSessionsBoard.ts`. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isTrainingOver } from '../lib/sessionPlan';
import { getMatchesByTeam } from '../lib/services/matches';
import { getSessionsByClub, type TrainingSessionRecord } from '../lib/services/sessionsService';
import { getTeamsByClubId } from '../lib/services/teams';
import { getTrainingsByTeamIds } from '../lib/services/trainings';
import type { Match, Team, Training } from '../types';

export interface SessionUse { count: number; last: Date | null; next: Date | null }

export function useSessionsBoard(team: Team | undefined) {
  const [sessions, setSessions] = useState<TrainingSessionRecord[]>([]);
  const [clubTrainings, setClubTrainings] = useState<Training[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const teamId = team?.id;
  const clubId = team?.club_id;

  const reload = useCallback(async () => {
    if (!teamId || !clubId) return;
    const id = ++request.current;
    try {
      const teams = await getTeamsByClubId(clubId);
      const [s, t, m] = await Promise.all([getSessionsByClub(clubId), getTrainingsByTeamIds(teams.map((x) => x.id)), getMatchesByTeam(teamId)]);
      if (id !== request.current) return;
      setSessions(s);
      setClubTrainings(t);
      setMatches(m);
      setError(null);
    } catch (e) {
      if (id === request.current) setError(e instanceof Error ? e.message : 'Chargement des séances impossible');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [teamId, clubId]);
  useEffect(() => { setLoading(true); }, [teamId]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  const sessionById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const trainings = useMemo(() => clubTrainings.filter((t) => t.team_id === teamId), [clubTrainings, teamId]);
  /** Usage dans tout le club : une séance est partagée entre les équipes. */
  const usageBySession = useMemo(() => {
    const map = new Map<string, SessionUse>();
    for (const t of clubTrainings) {
      if (!t.session_id) continue;
      const use = map.get(t.session_id) ?? { count: 0, last: null, next: null };
      const date = new Date(t.date);
      use.count += 1;
      if (isTrainingOver(t)) { if (!use.last || use.last < date) use.last = date; }
      else if (!use.next || use.next > date) use.next = date;
      map.set(t.session_id, use);
    }
    return map;
  }, [clubTrainings]);
  /** Sans les traces de séances réalisées puis modifiées. */
  const library = useMemo(() => sessions.filter((s) => !s.meta?.figee), [sessions]);

  return { loading, error, reload, sessionById, library, trainings, matches, usageBySession };
}
