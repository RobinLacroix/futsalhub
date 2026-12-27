import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCoachCalendarData } from '../lib/services/calendar';
import { getMyDefaultTeamId } from '../lib/services/teams';
import { supabase } from '../lib/supabase';
import type { Team, Training, Match } from '../types';

const ACTIVE_TEAM_KEY = '@futsalhub_active_team_id';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Équipe de landing : défaut admin valide > équipe encadrée par le coach > première équipe. */
function pickLandingTeamId(teams: Team[], writableIds: string[], defaultTeamId: string | null): string {
  if (defaultTeamId && teams.some((t) => t.id === defaultTeamId)) return defaultTeamId;
  return (teams.find((t) => writableIds.includes(t.id)) ?? teams[0]).id;
}

interface ActiveTeamContextValue {
  activeTeamId: string;
  activeTeam: Team | undefined;
  teams: Team[];
  calendarTrainings: Training[];
  calendarMatches: Match[];
  loading: boolean;
  calendarLoading: boolean;
  setActiveTeamId: (teamId: string) => Promise<void>;
  refetchTeams: () => Promise<void>;
  refetchCalendar: () => Promise<void>;
  /** Équipes modifiables (admin => toutes ; coach => ses équipes). */
  writableTeamIds: string[];
  /** L'équipe active est-elle modifiable ? */
  canEditActiveTeam: boolean;
  /** Une équipe donnée est-elle modifiable ? */
  canEditTeam: (teamId: string) => boolean;
}

const ActiveTeamContext = createContext<ActiveTeamContextValue | null>(null);

export function ActiveTeamProvider({ children }: { children: React.ReactNode }) {
  const [activeTeamId, setActiveTeamIdState] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [calendarTrainings, setCalendarTrainings] = useState<Training[]>([]);
  const [calendarMatches, setCalendarMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [writableTeamIds, setWritableTeamIds] = useState<string[]>([]);

  const loadCalendarForTeam = useCallback(async (teamId: string | null) => {
    const data = await getCoachCalendarData(teamId);
    return data;
  }, []);

  const fetchWritableTeamIds = useCallback(async (): Promise<string[]> => {
    try {
      const { data } = await supabase.rpc('get_my_writable_team_ids');
      return (data as string[] | null) || [];
    } catch {
      return [];
    }
  }, []);

  // Équipe de landing choisie par l'admin dans les paramètres (null = pas réglée).
  const fetchDefaultTeamId = useCallback(async (): Promise<string | null> => {
    try {
      return await getMyDefaultTeamId();
    } catch {
      return null;
    }
  }, []);

  const refetchWritableTeams = useCallback(async () => {
    const ids = await fetchWritableTeamIds();
    setWritableTeamIds(ids);
  }, [fetchWritableTeamIds]);

  const setActiveTeamId = useCallback(async (teamId: string) => {
    setActiveTeamIdState(teamId);
    await AsyncStorage.setItem(ACTIVE_TEAM_KEY, teamId);
  }, []);

  // Un seul appel RPC pour équipes + calendrier (1 round-trip au lieu de 3).
  // activeTeamId défini dès AsyncStorage lu (optimiste) pour débloquer l'UI.
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const savedId = await AsyncStorage.getItem(ACTIVE_TEAM_KEY);
      const teamId = savedId && UUID_RE.test(savedId) ? savedId : null;
      if (teamId) setActiveTeamIdState(teamId); // optimiste, avant le RPC
      try {
        setLoading(true);
        setCalendarLoading(true);
        const [data, writableIds, defaultTeamId] = await Promise.all([
          loadCalendarForTeam(teamId),
          fetchWritableTeamIds(),
          fetchDefaultTeamId(),
        ]);
        if (!mounted) return;
        setTeams(data.teams);
        setCalendarTrainings(data.trainings);
        setCalendarMatches(data.matches);
        setWritableTeamIds(writableIds);
        const valid = data.teams.some((t) => t.id === teamId);
        if (teamId && valid) {
          setActiveTeamIdState(teamId);
        } else if (data.teams.length > 0) {
          // Rien de mémorisé (ou invalide) : équipe par défaut choisie par l'admin
          // dans les paramètres si réglée et valide, sinon un coach doit atterrir
          // sur une équipe qu'il encadre réellement, pas sur la première par ordre
          // alphabétique du club (cf. get_coach_calendar_data qui renvoie TOUTES les
          // équipes du club sans filtrer par assignation coach).
          const firstId = pickLandingTeamId(data.teams, writableIds, defaultTeamId);
          setActiveTeamIdState(firstId);
          AsyncStorage.setItem(ACTIVE_TEAM_KEY, firstId);
        }
      } catch (err) {
        console.error('ActiveTeamContext: erreur chargement', err);
        if (mounted) {
          setTeams([]);
          setCalendarTrainings([]);
          setCalendarMatches([]);
        }
      } finally {
        if (mounted) {
          setLoading(false);
          setCalendarLoading(false);
        }
      }
    };
    load();
    return () => { mounted = false; };
  }, [loadCalendarForTeam, fetchWritableTeamIds]);

  const refetchCalendar = useCallback(async () => {
    if (!activeTeamId) return;
    try {
      setCalendarLoading(true);
      const data = await loadCalendarForTeam(activeTeamId);
      setTeams(data.teams);
      setCalendarTrainings(data.trainings);
      setCalendarMatches(data.matches);
      const valid = data.teams.some((t) => t.id === activeTeamId);
      if (!valid && data.teams.length > 0) {
        const [writableIds, defaultTeamId] = await Promise.all([fetchWritableTeamIds(), fetchDefaultTeamId()]);
        const nextId = pickLandingTeamId(data.teams, writableIds, defaultTeamId);
        setActiveTeamIdState(nextId);
        await AsyncStorage.setItem(ACTIVE_TEAM_KEY, nextId);
      }
    } catch (err) {
      console.error('ActiveTeamContext refetchCalendar', err);
    } finally {
      setCalendarLoading(false);
    }
  }, [activeTeamId, loadCalendarForTeam, fetchWritableTeamIds, fetchDefaultTeamId]);

  const refetchTeams = useCallback(async () => {
    try {
      setLoading(true);
      const data = await loadCalendarForTeam(activeTeamId || null);
      setTeams(data.teams);
      setCalendarTrainings(data.trainings);
      setCalendarMatches(data.matches);
      const valid = data.teams.some((t) => t.id === activeTeamId);
      if (!valid && data.teams.length > 0) {
        const [writableIds, defaultTeamId] = await Promise.all([fetchWritableTeamIds(), fetchDefaultTeamId()]);
        setWritableTeamIds(writableIds);
        const nextId = pickLandingTeamId(data.teams, writableIds, defaultTeamId);
        setActiveTeamIdState(nextId);
        await AsyncStorage.setItem(ACTIVE_TEAM_KEY, nextId);
      } else {
        void refetchWritableTeams();
      }
    } catch (err) {
      console.error('ActiveTeamContext: erreur chargement', err);
      setTeams([]);
    } finally {
      setLoading(false);
    }
  }, [activeTeamId, loadCalendarForTeam, refetchWritableTeams, fetchWritableTeamIds, fetchDefaultTeamId]);

  // Recharger les équipes après connexion (au premier chargement on peut ne pas avoir de session)
  useEffect(() => {
    let subscription: { unsubscribe: () => void } | null = null;
    try {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        try {
          if (session) refetchTeams();
        } catch (err) {
          console.error('ActiveTeamContext onAuthStateChange', err);
        }
      });
      subscription = data.subscription;
    } catch (err) {
      console.error('ActiveTeamContext onAuthStateChange setup', err);
    }
    return () => subscription?.unsubscribe();
  }, [refetchTeams]);

  const activeTeam = teams.find((t) => t.id === activeTeamId);

  const canEditTeam = useCallback(
    (teamId: string) => writableTeamIds.includes(teamId),
    [writableTeamIds],
  );
  const canEditActiveTeam = !!activeTeamId && writableTeamIds.includes(activeTeamId);

  const value: ActiveTeamContextValue = {
    activeTeamId,
    activeTeam,
    teams,
    calendarTrainings,
    calendarMatches,
    loading,
    calendarLoading,
    setActiveTeamId,
    refetchTeams,
    refetchCalendar,
    writableTeamIds,
    canEditActiveTeam,
    canEditTeam,
  };

  return (
    <ActiveTeamContext.Provider value={value}>
      {children}
    </ActiveTeamContext.Provider>
  );
}

export function useActiveTeam(): ActiveTeamContextValue {
  const ctx = useContext(ActiveTeamContext);
  if (!ctx) throw new Error('useActiveTeam must be used within ActiveTeamProvider');
  return ctx;
}
