import { supabase } from '../supabase';
import type { Training, PlayerStatus } from '../../types';

/** @param season si fourni, ne renvoie que les entraînements de cette saison ("YYYY-YYYY"). */
export async function getTrainingsByTeam(teamId: string, season?: string): Promise<Training[]> {
  let query = supabase
    .from('trainings')
    .select('*')
    .eq('team_id', teamId);
  if (season) query = query.eq('season', season);
  const { data, error } = await query.order('date', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Calendrier de présence d'un joueur : séances de ses équipes + séances d'autres équipes
 * où il est convoqué (RPC self/staff-scopée, la RLS bloque la lecture directe).
 */
export async function getPlayerTrainingCalendar(
  playerId: string,
  season?: string
): Promise<{ date: string; status: PlayerStatus | 'not_recorded'; excused?: boolean; teamName: string | null; isOtherTeam: boolean; isConvoked: boolean }[]> {
  const { data, error } = await supabase.rpc('get_player_training_calendar', {
    p_player_id: playerId,
    p_season: season ?? null,
  });
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    date: String(r.training_date),
    status: r.status,
    excused: r.excused ?? undefined,
    teamName: r.team_name ?? null,
    isOtherTeam: !!r.is_other_team,
    isConvoked: !!r.is_convoked,
  }));
}

/**
 * Liste légère pour le calendrier (sans attendance, convoked_players). Réduit le payload.
 * @param season si fourni, ne renvoie que les entraînements de cette saison ("YYYY-YYYY").
 */
export async function getTrainingsForCalendar(teamId: string, season?: string): Promise<Training[]> {
  let query = supabase
    .from('trainings')
    .select('id, date, theme, location, team_id')
    .eq('team_id', teamId);
  if (season) query = query.eq('season', season);
  const { data, error } = await query
    .order('date', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export interface CreateTrainingInput {
  date: Date;
  location?: string;
  /** Un des 4 thèmes : Offensif, Défensif, Transition, Supériorité */
  theme: 'Offensif' | 'Défensif' | 'Transition' | 'Supériorité';
  /** Principe clé (optionnel) */
  key_principle?: string;
  /** Ids des joueurs convoqués (seuls eux verront la séance dans leur calendrier). */
  convoked_player_ids: string[];
  /** Durée totale en minutes (45-150). Alimente get_training_load. */
  session_duration?: number;
  /** RPE cible, fourchette 1-10. Jamais un score exact : la cible est une zone d'intensité. */
  target_rpe_min?: number;
  target_rpe_max?: number;
}

export async function createTraining(teamId: string, input: CreateTrainingInput): Promise<Training> {
  const convoked_players = input.convoked_player_ids.map((id) => ({ id }));
  const { data, error } = await supabase
    .from('trainings')
    .insert({
      team_id: teamId,
      date: input.date.toISOString(),
      location: (input.location ?? '').trim() || null,
      theme: input.theme,
      key_principle: (input.key_principle ?? '').trim() || null,
      attendance: {},
      convoked_players,
      session_duration: input.session_duration ?? null,
      target_rpe_min: input.target_rpe_min ?? null,
      target_rpe_max: input.target_rpe_max ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getTrainingById(trainingId: string): Promise<Training | null> {
  const { data, error } = await supabase
    .from('trainings')
    .select('*')
    .eq('id', trainingId)
    .single();
  if (error) return null;
  return data;
}

export async function deleteTraining(trainingId: string): Promise<void> {
  const { error } = await supabase.from('trainings').delete().eq('id', trainingId);
  if (error) throw error;
}

export interface UpdateTrainingInput {
  date?: Date;
  location?: string;
  theme?: 'Offensif' | 'Défensif' | 'Transition' | 'Supériorité';
  key_principle?: string;
  /** Durée totale en minutes (45-150). `undefined` = ne pas toucher, `null` = effacer. */
  session_duration?: number | null;
  /** RPE cible, fourchette 1-10. `undefined` = ne pas toucher, `null` = effacer. */
  target_rpe_min?: number | null;
  target_rpe_max?: number | null;
}

export async function updateTraining(trainingId: string, input: UpdateTrainingInput): Promise<Training> {
  const updateData: Record<string, unknown> = {};
  if (input.date != null) updateData.date = input.date.toISOString();
  if (input.location !== undefined) updateData.location = (input.location ?? '').trim() || null;
  if (input.theme != null) updateData.theme = input.theme;
  if (input.key_principle !== undefined) updateData.key_principle = (input.key_principle ?? '').trim() || null;
  if (input.session_duration !== undefined) updateData.session_duration = input.session_duration;
  if (input.target_rpe_min !== undefined) updateData.target_rpe_min = input.target_rpe_min;
  if (input.target_rpe_max !== undefined) updateData.target_rpe_max = input.target_rpe_max;
  const { data, error } = await supabase
    .from('trainings')
    .update(updateData)
    .eq('id', trainingId)
    .select()
    .single();
  if (error) throw error;
  return data as Training;
}

export async function updateTrainingAttendance(
  trainingId: string,
  attendance: Record<string, PlayerStatus>,
  convokedPlayerIds?: string[],
  attendanceExcused?: Record<string, boolean>
): Promise<Training> {
  const updateData: {
    attendance: Record<string, PlayerStatus>;
    convoked_players?: { id: string }[];
    attendance_excused?: Record<string, boolean>;
  } = {
    attendance,
  };
  if (convokedPlayerIds !== undefined) {
    updateData.convoked_players = convokedPlayerIds.map((id) => ({ id }));
  }
  if (attendanceExcused !== undefined) {
    updateData.attendance_excused = attendanceExcused;
  }
  const { data, error } = await supabase
    .from('trainings')
    .update(updateData)
    .eq('id', trainingId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Crée les tokens questionnaire pour les joueurs présents/retard (en fin de séance). */
export async function sendQuestionnairesForTraining(trainingId: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  const { data, error } = await supabase.rpc('create_feedback_tokens_for_training', {
    p_training_id: trainingId,
  });
  if (error) return { ok: false, error: error.message };
  const r = data as { ok?: boolean; count?: number; error?: string } | null;
  if (r?.ok) return { ok: true, count: r.count };
  return { ok: false, error: (r?.error as string) || 'Erreur' };
}

/**
 * Entraînements pour un ensemble d'équipes (club entier, via getTeamsByClubId)
 * — utilisé par l'assembleur de séance pour retrouver à quel(s) entraînement(s)
 * une séance est rattachée, toutes équipes confondues.
 */
export async function getTrainingsByTeamIds(teamIds: string[]): Promise<Training[]> {
  if (teamIds.length === 0) return [];
  const { data, error } = await supabase
    .from('trainings')
    .select('*')
    .in('team_id', teamIds)
    .order('date', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Rattache (ou détache avec `null`) une séance de l'assembleur à un entraînement. */
export async function setTrainingSession(trainingId: string, sessionId: string | null): Promise<void> {
  const { error } = await supabase
    .from('trainings')
    .update({ session_id: sessionId })
    .eq('id', trainingId);
  if (error) throw error;
}
