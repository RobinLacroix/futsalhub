/**
 * Données de l'accueil staff. Chaque source échoue seule : une brique sans donnée
 * le dit (`null`), elle n'affiche jamais un faux « tout va bien ».
 *
 * Jumeau web : `app/webapp/components/home/useHomeBriefing.ts`.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { AvailabilityRow } from '../lib/availability';
import { getClubAvailability } from '../lib/services/availability';
import { getMatchesByTeam } from '../lib/services/matches';
import { getMatchPlayerRatings } from '../lib/services/matchRatings';
import { getMyNotifications, type NotificationItem } from '../lib/services/notifications';
import { getPlayersByTeam } from '../lib/services/players';
import { defaultLoadWindow, getTrainingLoad } from '../lib/services/trainingLoad';
import { getTrainingsByTeam } from '../lib/services/trainings';
import type { TrainingLoadRow } from '../lib/trainingLoad';
import type { Match, MatchPlayerRating, Player, Team } from '../types';

/** Un rendez-vous reste « le prochain » pendant qu'il se joue. */
const EVENT_LENGTH = 2 * 60 * 60 * 1000;

export type HomeMatch = Match & { mvp_player_ids?: string[] | null };

export interface HomeEvent {
  kind: 'match' | 'training';
  id: string;
  date: Date;
  title: string;
  competition: string | null;
  location: string | null;
  convokedIds: string[];
  /** Séance : joueurs qui se sont déclarés absents ou blessés. */
  declaredOut: number;
  /** Séance préparée dans l'assembleur, pour un entraînement. */
  sessionId?: string | null;
}

interface BriefingData {
  error: string | null;
  events: HomeEvent[];
  /** Matchs terminés de la saison, du plus récent au plus ancien. */
  played: HomeMatch[];
  players: Player[];
  availability: AvailabilityRow[] | null;
  loadRows: TrainingLoadRow[] | null;
  /** Notes du dernier match, de la meilleure à la moins bonne. */
  ratings: MatchPlayerRating[];
}

export interface HomeBriefing extends BriefingData {
  loading: boolean;
  notifications: NotificationItem[] | null;
  refresh: () => Promise<void>;
}

/** Notifications qui demandent quelque chose au staff, dans l'ordre d'affichage. */
export const STAFF_NOTIFICATIONS: Record<string, string> = {
  absence_report: 'Absences et retards',
  injury: 'Blessures signalées',
  pain_report: 'Douleurs déclarées',
  feedback_comment: 'Commentaires de joueurs',
  questionnaire_response: 'Questionnaires reçus',
};

export const isOver = (date: Date, now = Date.now()) => date.getTime() + EVENT_LENGTH < now;

/** Ancien format : `players` a été enregistré en chaîne JSON sur certains matchs. */
function matchPlayerIds(players: Match['players']): string[] {
  try {
    const list = typeof players === 'string' ? JSON.parse(players) : players;
    return Array.isArray(list) ? list.map((p) => p.id) : [];
  } catch {
    return [];
  }
}

const EMPTY: BriefingData = { error: null, events: [], played: [], players: [], availability: null, loadRows: null, ratings: [] };

async function loadBriefing(team: Team, season: string): Promise<BriefingData> {
  const clubId = team.club_id;
  const [matches, trainings, players, availability, loadRows] = await Promise.all([
    getMatchesByTeam(team.id, season) as Promise<HomeMatch[]>,
    getTrainingsByTeam(team.id, season),
    getPlayersByTeam(team.id),
    // Tout le club : un convoqué peut venir d'une autre équipe.
    clubId ? getClubAvailability(clubId).catch(() => null) : null,
    clubId ? getTrainingLoad(clubId, { teamId: team.id, ...defaultLoadWindow() }).catch(() => null) : null,
  ]);
  const played = matches.filter((m) => isOver(new Date(m.date)));
  const ratings = played[0] ? await getMatchPlayerRatings(played[0].id).catch(() => []) : [];
  const events: HomeEvent[] = [
    ...matches.map((m): HomeEvent => ({
      kind: 'match', id: m.id, date: new Date(m.date), title: m.title || m.opponent_team || 'Match',
      competition: m.competition || null, location: [m.location, m.venue_address].filter(Boolean).join(', ') || null,
      convokedIds: matchPlayerIds(m.players), declaredOut: 0,
    })),
    ...trainings.map((t): HomeEvent => {
      const statuses = Object.entries(t.attendance ?? {});
      return {
        kind: 'training', id: t.id, date: new Date(t.date),
        title: t.theme ? `Entraînement ${t.theme === 'CPA' ? t.theme : t.theme.toLowerCase()}` : 'Entraînement',
        competition: null, location: t.location || null,
        convokedIds: statuses.map(([id]) => id),
        declaredOut: statuses.filter(([, s]) => s === 'absent' || s === 'injured').length,
        sessionId: t.session_id ?? null,
      };
    }),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  // Les joueurs partis gardent leur historique mais quittent l'effectif.
  return { error: null, events, played, players: players.filter((p) => p.status !== 'left'), availability, loadRows, ratings };
}

/** Recharge à chaque retour sur l'écran : un match ou un statut a pu changer entre-temps. */
export function useHomeBriefing(team: Team | undefined, season: string | undefined): HomeBriefing {
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
  const request = useRef(0);
  const teamRef = useRef(team);
  teamRef.current = team;
  const key = `${team?.id}|${season}`;

  const refresh = useCallback(async () => {
    const current = teamRef.current;
    const id = ++request.current;
    const [next, items] = await Promise.all([
      current && season
        ? loadBriefing(current, season).catch((e) => ({ ...EMPTY, error: typeof e?.message === 'string' ? e.message as string : 'Chargement impossible' }))
        : null,
      getMyNotifications(200).catch(() => null),
    ]);
    if (id !== request.current || !next) return;
    setNotifications(items && items.filter((n) => !n.read_at && n.type in STAFF_NOTIFICATIONS));
    setData(next);
    setLoading(false);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setLoading(true); }, [key]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  return { ...data, loading, notifications, refresh };
}
