import { supabase } from '../supabaseClient';
import type { Training, TrainingFormData, TrainingStats, PlayerAttendanceStats, PlayerStatus } from '@/types';
import { format } from 'date-fns';

export const trainingsService = {
  /**
   * Récupère les entraînements d'une équipe.
   * @param season si fourni, ne renvoie que les entraînements de cette saison ("YYYY-YYYY").
   */
  async getTrainingsByTeam(teamId: string, season?: string): Promise<Training[]> {
    let query = supabase
      .from('trainings')
      .select('*')
      .eq('team_id', teamId);

    if (season) query = query.eq('season', season);

    const { data, error } = await query.order('date', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  /**
   * Calendrier de présence d'un joueur : séances de ses équipes + séances d'autres équipes
   * où il est convoqué (RPC self/staff-scopée, la RLS bloque la lecture directe).
   */
  async getPlayerTrainingCalendar(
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
  },

  /**
   * Récupère un entraînement par son ID
   */
  async getTrainingById(trainingId: string): Promise<Training | null> {
    const { data, error } = await supabase
      .from('trainings')
      .select('*')
      .eq('id', trainingId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Crée un nouvel entraînement (convoked_players = joueurs avec un statut = ceux qui voient la séance)
   */
  async createTraining(trainingData: TrainingFormData, teamId: string): Promise<Training> {
    const attendance: Record<string, PlayerStatus> = {};
    const convoked_players: { id: string }[] = [];
    Object.values(trainingData.players).forEach(player => {
      if (player?.status) {
        attendance[player.id] = player.status;
        convoked_players.push({ id: player.id });
      }
    });

    const { data, error } = await supabase
      .from('trainings')
      .insert({
        date: trainingData.date.toISOString(),
        location: trainingData.location,
        theme: trainingData.theme,
        key_principle: trainingData.key_principle,
        attendance,
        convoked_players: convoked_players.length ? convoked_players : [],
        team_id: teamId
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Met à jour un entraînement
   */
  async updateTraining(trainingId: string, trainingData: Partial<TrainingFormData>): Promise<Training> {
    const updateData: any = {};

    if (trainingData.date) updateData.date = trainingData.date.toISOString();
    if (trainingData.location) updateData.location = trainingData.location;
    if (trainingData.theme) updateData.theme = trainingData.theme;
    if (trainingData.key_principle) updateData.key_principle = trainingData.key_principle;

    if (trainingData.players) {
      const attendance: Record<string, PlayerStatus> = {};
      Object.values(trainingData.players).forEach(player => {
        if (player.status) {
          attendance[player.id] = player.status;
        }
      });
      updateData.attendance = attendance;
    }

    const { data, error } = await supabase
      .from('trainings')
      .update(updateData)
      .eq('id', trainingId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Supprime un entraînement
   */
  async deleteTraining(trainingId: string): Promise<void> {
    const { error } = await supabase
      .from('trainings')
      .delete()
      .eq('id', trainingId);

    if (error) throw error;
  },

  /**
   * Récupère le nombre total d'entraînements d'une équipe
   */
  async getTotalTrainingsCount(teamId: string, season?: string): Promise<number> {
    let query = supabase
      .from('trainings')
      .select('*', { count: 'exact', head: true })
      .eq('team_id', teamId);

    if (season) query = query.eq('season', season);

    const { count, error } = await query;

    if (error) throw error;
    return count || 0;
  },

  /**
   * Récupère les statistiques d'entraînement formatées
   */
  async getTrainingStats(teamId: string, season?: string): Promise<TrainingStats[]> {
    const trainings = await this.getTrainingsByTeam(teamId, season);

    return trainings.map(training => {
      const attendance = training.attendance || {};
      const presentCount = Object.values(attendance).filter(status => status === 'present' || status === 'late').length;
      const absentCount = Object.values(attendance).filter(status => status === 'absent').length;
      const injuredCount = Object.values(attendance).filter(status => status === 'injured').length;

      return {
        date: format(new Date(training.date), 'dd/MM/yyyy'),
        attendance: Object.keys(attendance).length,
        present: presentCount,
        absent: absentCount,
        injured: injuredCount,
        theme: training.theme || 'Non spécifié'
      };
    });
  },

  /**
   * Calcule les statistiques détaillées de présence aux entraînements
   */
  calculateAttendanceStats(trainingsData: Training[]): PlayerAttendanceStats[] {
    if (!trainingsData || trainingsData.length === 0) return [];

    const playerStats: Record<string, PlayerAttendanceStats> = {};

    trainingsData.forEach(training => {
      if (training.attendance && typeof training.attendance === 'object') {
        Object.entries(training.attendance).forEach(([playerId, status]) => {
          if (!playerStats[playerId]) {
            playerStats[playerId] = {
              player_id: playerId,
              total_sessions: 0,
              present_count: 0,
              late_count: 0,
              absent_count: 0,
              injured_count: 0,
              attendance_rate: 0,
              present_percentage: 0,
              absent_percentage: 0,
              injured_percentage: 0,
              absent_cumulative: 0,
              injured_cumulative: 0
            };
          }
          
          playerStats[playerId].total_sessions++;
          
          switch (status as PlayerStatus) {
            case 'present':
              playerStats[playerId].present_count++;
              break;
            case 'late':
              playerStats[playerId].late_count++;
              break;
            case 'absent':
              playerStats[playerId].absent_count++;
              break;
            case 'injured':
              playerStats[playerId].injured_count++;
              break;
          }
        });
      }
    });

    // Calculer les pourcentages pour chaque joueur
    Object.values(playerStats).forEach(stats => {
      if (stats.total_sessions > 0) {
        const presentOrLate = stats.present_count + stats.late_count;
        stats.attendance_rate = Math.round((presentOrLate / stats.total_sessions) * 100);
        stats.present_percentage = Math.round((presentOrLate / stats.total_sessions) * 100);
        stats.absent_percentage = Math.round((stats.absent_count / stats.total_sessions) * 100);
        stats.injured_percentage = Math.round((stats.injured_count / stats.total_sessions) * 100);
        
        stats.absent_cumulative = stats.present_percentage + stats.absent_percentage;
        stats.injured_cumulative = stats.present_percentage + stats.absent_percentage + stats.injured_percentage;
      } else {
        stats.attendance_rate = 0;
        stats.present_percentage = 0;
        stats.absent_percentage = 0;
        stats.injured_percentage = 0;
        stats.absent_cumulative = 0;
        stats.injured_cumulative = 0;
      }
    });

    return Object.values(playerStats);
  },

  /**
   * Compte le nombre de fois qu'un procédé est utilisé dans les séances
   * (training_sessions.blocks, cf. Phase 2 — remplace le comptage historique
   * sur trainings.session_parts, qui ne reçoit plus d'écriture depuis la
   * bascule vers l'assembleur de séance réutilisable).
   */
  async getProcedureUsageCount(procedureId: string): Promise<number> {
    const { data, error } = await supabase
      .from('training_sessions')
      .select('blocks');

    if (error) throw error;

    if (!data || data.length === 0) return 0;

    let count = 0;
    data.forEach(session => {
      if (session.blocks && Array.isArray(session.blocks)) {
        session.blocks.forEach((block: any) => {
          if (block.procedureId === procedureId) {
            count++;
          }
        });
      }
    });

    return count;
  },

  /** Saisons distinctes présentes pour un ensemble d'équipes (ne throw pas, miroir inline). */
  async getSeasonsForTeams(teamIds: string[]): Promise<string[]> {
    if (teamIds.length === 0) return [];
    const { data } = await supabase.from('trainings').select('season').in('team_id', teamIds);
    return (data ?? [])
      .map((r: { season: string | null }) => r.season)
      .filter((s): s is string => !!s);
  },

  /**
   * Entraînements pour un ensemble d'équipes (club entier, via teamsService.getTeamsByClub)
   * — utilisé par l'assembleur de séance pour retrouver à quel(s) entraînement(s) une
   * séance de la bibliothèque club est rattachée (trainings.session_id), toutes équipes
   * confondues, même pattern que getSeasonsForTeams.
   */
  async getTrainingsByTeamIds(teamIds: string[]): Promise<Training[]> {
    if (teamIds.length === 0) return [];
    const { data, error } = await supabase
      .from('trainings')
      .select('*')
      .in('team_id', teamIds)
      .order('date', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  /**
   * Rattache (ou détache, sessionId = null) un entraînement à une séance de la bibliothèque.
   * `duration` : durée de la séance, sans laquelle la charge ne se calcule pas.
   */
  async setTrainingSession(trainingId: string, sessionId: string | null, duration?: number | null): Promise<void> {
    const { data, error } = await supabase
      .from('trainings')
      .update({ session_id: sessionId, ...(duration ? { session_duration: duration } : {}) })
      .eq('id', trainingId)
      .select('id');

    if (error) throw error;
    // Sans droit d'écriture sur l'équipe, la base ne modifie rien et ne signale aucune erreur.
    if (!data?.length) throw new Error("Cet entraînement n'a pas pu être modifié : vérifie tes droits sur cette équipe.");
  },

  /** Reporte sur l'entraînement la séance préparée : contenu, thème, intensité visée, durée. */
  async updateTrainingPlan(trainingId: string, plan: {
    sessionId: string; theme: string | null; rpeMin: number | null; rpeMax: number | null; duration: number | null;
  }): Promise<void> {
    const { data, error } = await supabase
      .from('trainings')
      .update({
        session_id: plan.sessionId,
        target_rpe_min: plan.rpeMin,
        target_rpe_max: plan.rpeMax,
        ...(plan.theme ? { theme: plan.theme } : {}),
        ...(plan.duration ? { session_duration: plan.duration } : {}),
      })
      .eq('id', trainingId)
      .select('id');

    if (error) throw error;
    if (!data?.length) throw new Error("L'entraînement n'a pas pu être modifié : vérifie tes droits sur cette équipe.");
  },

  /** Crée un entraînement avec sa séance. Les joueurs de `convokedIds` sont convoqués, donc notifiés. */
  async createPlannedTraining(input: {
    teamId: string; date: Date; location: string; convokedIds: string[]; sessionId: string; keyPrinciple: string;
    theme: string | null; rpeMin: number | null; rpeMax: number | null; duration: number | null;
  }): Promise<Training> {
    const { data, error } = await supabase
      .from('trainings')
      .insert({
        team_id: input.teamId,
        date: input.date.toISOString(),
        location: input.location,
        theme: input.theme ?? 'Offensif',
        key_principle: input.keyPrinciple,
        attendance: Object.fromEntries(input.convokedIds.map((id) => [id, 'present'])),
        convoked_players: input.convokedIds.map((id) => ({ id })),
        session_id: input.sessionId,
        session_duration: input.duration,
        target_rpe_min: input.rpeMin,
        target_rpe_max: input.rpeMax,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },
};
