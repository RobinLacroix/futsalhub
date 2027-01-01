'use client';

/** Données du menu Séances : bibliothèque du club, entraînements et matchs de l'équipe active. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { matchesService, sessionsService, teamsService, trainingsService } from '@/lib/services';
import type { TrainingSessionRecord } from '@/lib/services/sessionsService';
import { isTrainingOver } from '@/lib/sessionPlan';
import type { Match, Training } from '@/types';
import type { Team } from '../../contexts/ActiveTeamContext';

export interface SessionUse { count: number; last: Date | null; next: Date | null }

export function useSessionsBoard(team: Team) {
  const [sessions, setSessions] = useState<TrainingSessionRecord[]>([]);
  const [clubTrainings, setClubTrainings] = useState<Training[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const teams = await teamsService.getTeamsByClub(team.club_id);
      const [s, t, m] = await Promise.all([
        sessionsService.getSessionsByClub(team.club_id),
        trainingsService.getTrainingsByTeamIds(teams.map((x) => x.id)),
        matchesService.getMatchesByTeam(team.id),
      ]);
      setSessions(s);
      setClubTrainings(t);
      setMatches(m);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement des séances impossible');
    } finally {
      setLoading(false);
    }
  }, [team.club_id, team.id]);
  useEffect(() => { void reload(); }, [reload]);

  const sessionById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const trainings = useMemo(() => clubTrainings.filter((t) => t.team_id === team.id), [clubTrainings, team.id]);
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
