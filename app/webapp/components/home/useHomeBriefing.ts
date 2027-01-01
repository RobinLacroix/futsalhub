'use client';

/**
 * Données de l'accueil staff. Chaque source échoue seule : une brique sans donnée
 * le dit (`null`), elle n'affiche jamais un faux « tout va bien ».
 *
 * Jumeau mobile : `mobile/hooks/useBriefing.ts`.
 */

import { useCallback, useEffect, useState } from 'react';
import { availabilityService, defaultLoadWindow, matchRatingsService, matchesService, notificationsService, playersService, trainingLoadService, trainingsService } from '@/lib/services';
import type { NotificationItem } from '@/lib/services/notificationsService';
import type { AvailabilityRow } from '@/lib/availability';
import type { TrainingLoadRow } from '@/lib/trainingLoad';
import type { Match, MatchPlayerRating, Player } from '@/types';
import { useActiveSeasonContext } from '../../contexts/ActiveSeasonContext';
import type { Team } from '../../contexts/ActiveTeamContext';

/** Un rendez-vous reste « le prochain » pendant qu'il se joue. */
const EVENT_LENGTH = 2 * 60 * 60 * 1000;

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
  /** Séance préparée pour cet entraînement. */
  sessionId?: string | null;
  match?: HomeMatch;
}

export type HomeMatch = Match & { venue_address?: string | null; mvp_player_ids?: string[] | null };

export interface HomeBriefing {
  loading: boolean;
  error: string | null;
  events: HomeEvent[];
  /** Matchs terminés de la saison, du plus récent au plus ancien. */
  played: HomeMatch[];
  players: Player[];
  availability: AvailabilityRow[] | null;
  loadRows: TrainingLoadRow[] | null;
  /** Notes du dernier match, de la meilleure à la moins bonne. */
  ratings: MatchPlayerRating[];
  notifications: NotificationItem[] | null;
  markNotificationsRead: () => Promise<void>;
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

const EMPTY = {
  error: null as string | null, events: [] as HomeEvent[], played: [] as HomeMatch[], players: [] as Player[],
  availability: null as AvailabilityRow[] | null, loadRows: null as TrainingLoadRow[] | null, ratings: [] as MatchPlayerRating[],
};

export function useHomeBriefing(team: Team): HomeBriefing {
  const { activeSeason, loading: seasonLoading } = useActiveSeasonContext();
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);

  useEffect(() => {
    if (seasonLoading) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [matches, trainings, players, availability, loadRows] = await Promise.all([
          matchesService.getMatchesByTeam(team.id, activeSeason) as Promise<HomeMatch[]>,
          trainingsService.getTrainingsByTeam(team.id, activeSeason),
          playersService.getPlayersByTeam(team.id),
          // Tout le club : un convoqué peut venir d'une autre équipe.
          availabilityService.getClubAvailability(team.club_id).catch(() => null),
          trainingLoadService.getTrainingLoad(team.club_id, { teamId: team.id, ...defaultLoadWindow() }).catch(() => null),
        ]);
        const played = matches.filter((m) => isOver(new Date(m.date))).reverse();
        const ratings = played[0] ? await matchRatingsService.getPlayerRatings(played[0].id).catch(() => []) : [];
        if (cancelled) return;
        const events: HomeEvent[] = [
          ...matches.map((m): HomeEvent => ({
            kind: 'match', id: m.id, date: new Date(m.date), title: m.title || m.opponent_team || 'Match',
            competition: m.competition || null, location: [m.location, m.venue_address].filter(Boolean).join(', ') || null,
            convokedIds: matchPlayerIds(m.players), declaredOut: 0, match: m,
          })),
          ...trainings.map((t): HomeEvent => ({
            kind: 'training', id: t.id, date: new Date(t.date), title: t.theme ? `Entraînement ${t.theme === 'CPA' ? t.theme : t.theme.toLowerCase()}` : 'Entraînement',
            competition: null, location: t.location || null,
            convokedIds: Object.keys(t.attendance ?? {}), sessionId: t.session_id ?? null,
            declaredOut: Object.values(t.attendance ?? {}).filter((s) => s === 'absent' || s === 'injured').length,
          })),
        ].sort((a, b) => a.date.getTime() - b.date.getTime());
        setData({ error: null, events, played, players, availability, loadRows, ratings });
      } catch (e) {
        if (!cancelled) setData({ ...EMPTY, error: e instanceof Error ? e.message : 'Chargement impossible' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [team.id, team.club_id, activeSeason, seasonLoading]);

  const loadNotifications = useCallback(async () => {
    const items = await notificationsService.getMyNotifications(200).catch(() => null);
    setNotifications(items && items.filter((n) => !n.read_at && n.type in STAFF_NOTIFICATIONS));
  }, []);
  useEffect(() => { void loadNotifications(); }, [loadNotifications]);

  const markNotificationsRead = useCallback(async () => {
    await notificationsService.markRead(Object.keys(STAFF_NOTIFICATIONS));
    await loadNotifications();
  }, [loadNotifications]);

  return { ...data, loading: loading || seasonLoading, notifications, markNotificationsRead };
}
