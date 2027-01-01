/** Données du rapport de match : le match, ses actions, les notes et la moyenne de la saison. */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { clubsService, matchEventsService, matchesService, matchRatingsService, playersService, teamsService } from '@/lib/services';
import { buildMatchReport, buildTakeaways, seasonAverage, type SeasonAverage } from '@/lib/matchReport';
import type { CoachEvaluation, Match, MatchEvent, Player } from '@/types';

interface Loaded {
  match: Match;
  events: MatchEvent[];
  players: Player[];
  team: { id: string; name: string; clubId: string | null } | null;
  club: { name: string; logo_url: string | null } | null;
  ratings: Record<string, number>;
}

/** Un bloc secondaire en échec ne doit pas vider le rapport. */
const optional = <T,>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback);

async function loadReport(matchId: string): Promise<Loaded> {
  const match = await matchesService.getMatchById(matchId);
  if (!match) throw new Error('Match introuvable');
  const team = match.team_id ? await optional(teamsService.getTeamById(match.team_id), null) : null;
  const clubId = team?.club_id ?? null;
  const [events, clubPlayers, club, ratings] = await Promise.all([
    matchEventsService.getEventsByMatch(matchId),
    clubId ? playersService.getPlayersByClubWithTeams(clubId) : Promise.resolve([]),
    clubId ? optional(clubsService.getClubIdentity(clubId), null) : Promise.resolve(null),
    optional(matchRatingsService.getPlayerRatings(matchId), []),
  ]);
  return {
    match, events, club,
    players: clubPlayers.map(({ player }) => player),
    team: team ? { id: team.id, name: team.name, clubId } : null,
    ratings: Object.fromEntries(ratings.map((r) => [r.player_id, r.rating])),
  };
}

async function loadSeason(match: Match): Promise<SeasonAverage | null> {
  if (!match.team_id || !match.season) return null;
  const others = (await matchesService.getMatchesByTeam(match.team_id, match.season)).filter((m) => m.id !== match.id);
  return seasonAverage(await Promise.all(others.map((m) => matchEventsService.getEventsByMatch(m.id))));
}

export function useMatchReport(matchId: string) {
  const [data, setData] = useState<Loaded | null>(null);
  const [season, setSeason] = useState<SeasonAverage | null>(null);
  const [evaluation, setEvaluation] = useState<CoachEvaluation | null>(null);
  const [notes, setNotes] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null); setSeason(null); setNotes({}); setError(null);
    loadReport(matchId).then((loaded) => {
      if (cancelled) return;
      setData(loaded);
      setEvaluation(loaded.match.coach_evaluation ?? null);
      void matchRatingsService.getCoachNotes(matchId).then((n) => { if (!cancelled) setNotes(n); }).catch(() => undefined);
      // La moyenne lit toute la saison : elle arrive après l'affichage.
      void loadSeason(loaded.match).then((s) => { if (!cancelled) setSeason(s); }).catch(() => undefined);
    }).catch(() => { if (!cancelled) setError('Impossible de charger ce match.'); });
    return () => { cancelled = true; };
  }, [matchId]);

  const report = useMemo(() => (data ? buildMatchReport(data.match, data.events, data.players) : null), [data]);
  const takeaways = useMemo(() => (report ? buildTakeaways(report, season) : []), [report, season]);

  const chooseEvaluation = useCallback(async (next: CoachEvaluation) => {
    const previous = evaluation;
    const value = previous === next ? null : next;
    setEvaluation(value); setSaveError(null);
    try { await matchRatingsService.setCoachEvaluation(matchId, value); } catch { setEvaluation(previous); setSaveError('Ton avis n’a pas été enregistré.'); }
  }, [evaluation, matchId]);

  const setNote = useCallback(async (playerId: string, note: number | null) => {
    const previous = notes[playerId] ?? null;
    const put = (value: number | null) => setNotes((all) => {
      const next = { ...all };
      if (value === null) delete next[playerId]; else next[playerId] = value;
      return next;
    });
    put(note); setSaveError(null);
    try { await matchRatingsService.setCoachNote(matchId, playerId, note); } catch { put(previous); setSaveError('La note n’a pas été enregistrée.'); }
  }, [matchId, notes]);

  return { data, report, season, takeaways, evaluation, chooseEvaluation, notes, setNote, error, saveError };
}
