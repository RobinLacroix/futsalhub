/** Données du rapport de match. Jumeau web : `app/webapp/tracker/match-report/[matchId]/useMatchReport.ts`. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { buildMatchReport, buildTakeaways, convokedIds, seasonAverage, type SeasonAverage } from '../lib/matchReport';
import { getEventsByMatchId } from '../lib/services/matchEvents';
import { getMatchById, getMatchesByTeam } from '../lib/services/matches';
import { getCoachNotes, getMatchPlayerRatings, setCoachNote, setMatchCoachEvaluation } from '../lib/services/matchRatings';
import { getPlayersByIds } from '../lib/services/players';
import type { CoachEvaluation, Match, MatchEvent, Player } from '../types';

interface Loaded { match: Match; events: MatchEvent[]; players: Player[]; ratings: Record<string, number> }

async function loadReport(matchId: string): Promise<Loaded> {
  const match = await getMatchById(matchId);
  if (!match) throw new Error('Match introuvable');
  const [events, ratings] = await Promise.all([
    getEventsByMatchId(matchId),
    // Un bloc secondaire en échec ne doit pas vider le rapport.
    getMatchPlayerRatings(matchId).catch(() => []),
  ]);
  const ids = new Set([...convokedIds(match), ...events.flatMap((e) => [...(e.player_id ? [e.player_id] : []), ...(e.players_on_field ?? [])])]);
  return { match, events, players: await getPlayersByIds([...ids]), ratings: Object.fromEntries(ratings.map((r) => [r.player_id, r.rating])) };
}

async function loadSeason(match: Match): Promise<SeasonAverage | null> {
  if (!match.team_id || !match.season) return null;
  const others = (await getMatchesByTeam(match.team_id, match.season)).filter((m) => m.id !== match.id);
  return seasonAverage(await Promise.all(others.map((m) => getEventsByMatchId(m.id))));
}

/** `matchId` ne change pas pendant la vie de l'écran : la route le passe en `key`. */
export function useMatchReport(matchId: string) {
  const [data, setData] = useState<Loaded | null>(null);
  const [season, setSeason] = useState<SeasonAverage | null>(null);
  const [evaluation, setEvaluation] = useState<CoachEvaluation | null>(null);
  const [notes, setNotes] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Au focus et pas au montage : au retour de la correction, les chiffres sont à jour.
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    loadReport(matchId).then((loaded) => {
      if (cancelled) return;
      setError(null);
      setData(loaded);
      setEvaluation(loaded.match.coach_evaluation ?? null);
    }).catch(() => { if (!cancelled) setError('Impossible de charger ce match.'); });
    getCoachNotes(matchId).then((n) => { if (!cancelled) setNotes(n); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [matchId]));

  // La moyenne lit toute la saison : une seule fois, après l'affichage.
  const loaded = data !== null;
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    loadSeason(data.match).then((s) => { if (!cancelled) setSeason(s); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = useMemo(() => (data ? buildMatchReport(data.match, data.events, data.players) : null), [data]);
  const takeaways = useMemo(() => (report ? buildTakeaways(report, season) : []), [report, season]);

  const chooseEvaluation = async (next: CoachEvaluation) => {
    const previous = evaluation;
    const value = previous === next ? null : next;
    setEvaluation(value); setSaveError(null);
    try { await setMatchCoachEvaluation(matchId, value); } catch { setEvaluation(previous); setSaveError('Ton avis n’a pas été enregistré.'); }
  };

  const setNote = async (playerId: string, note: number | null) => {
    const previous = notes[playerId] ?? null;
    const put = (value: number | null) => setNotes((all) => {
      const next = { ...all };
      if (value === null) delete next[playerId]; else next[playerId] = value;
      return next;
    });
    put(note); setSaveError(null);
    try { await setCoachNote(matchId, playerId, note); } catch { put(previous); setSaveError('La note n’a pas été enregistrée.'); }
  };

  return { data, report, season, takeaways, evaluation, chooseEvaluation, notes, setNote, error, saveError };
}

export type MatchReportState = ReturnType<typeof useMatchReport>;
