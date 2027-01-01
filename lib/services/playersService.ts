import { supabase } from '../supabaseClient';
import type { Player, PlayerFormData, PlayerStatus } from '@/types';
import { computePerformance, type PerformanceData, type ProfileEventRow } from '@/lib/performanceProfile';

/**
 * Stats de base d'un joueur affichées dans la liste Effectif.
 */
export interface PlayerBasicStats {
  matches_played: number;
  goals: number;
  assists: number;
  training_attendance: number;
  attendance_percentage: number;
  mvp_count: number;
}

/**
 * Agrège les stats de base d'un joueur à partir de matchs et entraînements
 * déjà chargés (aucune requête). Source unique de la logique d'agrégation,
 * autrefois copiée-collée dans l'écran Effectif.
 */
function computePlayerBasicStats(
  playerId: string,
  matchesData: Array<{ players: unknown; mvp_player_ids?: string[] | null }>,
  trainingsData: Array<{ attendance: unknown }>
): PlayerBasicStats {
  const matchesPlayed = matchesData.filter(match => {
    if (!match.players) return false;
    try {
      const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players as string);
      return arr.some((p: { id: string }) => p.id === playerId);
    } catch {
      return false;
    }
  }).length;

  const goals = matchesData.reduce((sum, match) => {
    if (!match.players) return sum;
    try {
      const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players as string);
      const pm = arr.find((p: { id: string; goals?: number }) => p.id === playerId);
      return sum + (pm && typeof pm.goals === 'number' ? pm.goals : 0);
    } catch {
      return sum;
    }
  }, 0);

  const assists = matchesData.reduce((sum, match) => {
    if (!match.players) return sum;
    try {
      const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players as string);
      const pm = arr.find((p: { id: string; assists?: number }) => p.id === playerId);
      return sum + (pm && typeof pm.assists === 'number' ? pm.assists : 0);
    } catch {
      return sum;
    }
  }, 0);

  const trainingAttendance = trainingsData.filter(training => {
    const att = training.attendance;
    if (!att || typeof att !== 'object') return false;
    const s = (att as Record<string, string>)[playerId];
    return s === 'present' || s === 'late';
  }).length;

  // Dénominateur = séances où le joueur a effectivement été convoqué (a un statut)
  const trainingConvoked = trainingsData.filter(training => {
    const att = training.attendance;
    if (!att || typeof att !== 'object') return false;
    const s = (att as Record<string, string>)[playerId];
    return s === 'present' || s === 'late' || s === 'absent' || s === 'injured';
  }).length;

  const mvpCount = matchesData.filter(match => (match.mvp_player_ids ?? []).includes(playerId)).length;

  return {
    matches_played: matchesPlayed,
    goals,
    assists,
    training_attendance: trainingAttendance,
    mvp_count: mvpCount,
    attendance_percentage: trainingConvoked > 0
      ? Math.round((trainingAttendance / trainingConvoked) * 100)
      : 0,
  };
}

export const playersService = {
  /**
   * Récupère tous les joueurs du club avec leurs équipes (pour convocations cross-équipes).
   * Retourne chaque joueur avec les ids et noms des équipes auxquelles il appartient.
   */
  async getPlayersByClubWithTeams(clubId: string): Promise<{ player: Player; teamIds: string[]; teamNames: string[] }[]> {
    const { data: teamsData, error: teamsError } = await supabase
      .from('teams')
      .select('id, name')
      .eq('club_id', clubId);
    if (teamsError) throw teamsError;
    const teamIds = (teamsData || []).map((t: { id: string }) => t.id);
    const teamNamesById = new Map((teamsData || []).map((t: { id: string; name: string }) => [t.id, t.name]));
    if (teamIds.length === 0) return [];

    const { data: ptData, error: ptError } = await supabase
      .from('player_teams')
      .select(`
        player_id,
        team_id,
        players (id, first_name, last_name, age, position, strong_foot, status, number)
      `)
      .in('team_id', teamIds);
    if (ptError) throw ptError;

    const byPlayer = new Map<string, { player: Player; teamIds: Set<string> }>();
    for (const row of ptData || []) {
      const p = (row as any).players;
      if (!p) continue;
      const playerId = (row as any).player_id;
      const teamId = (row as any).team_id;
      if (!byPlayer.has(playerId)) {
        byPlayer.set(playerId, { player: p as Player, teamIds: new Set() });
      }
      byPlayer.get(playerId)!.teamIds.add(teamId);
    }
    return Array.from(byPlayer.values()).map(({ player, teamIds: ids }) => ({
      player,
      teamIds: Array.from(ids),
      teamNames: Array.from(ids).map((id) => teamNamesById.get(id) || '').filter(Boolean)
    })).sort((a, b) => (a.player.last_name || '').localeCompare(b.player.last_name || ''));
  },

  /**
   * Récupère tous les joueurs d'une équipe
   */
  async getPlayersByTeam(teamId: string, opts?: { includeLeft?: boolean }): Promise<Player[]> {
    const { data: playerTeamsData, error } = await supabase
      .from('player_teams')
      .select(`
        player_id,
        players (*)
      `)
      .eq('team_id', teamId);

    if (error) throw error;

    let players = (playerTeamsData?.map((item: any) => item.players).filter(Boolean) || []) as Player[];
    if (!opts?.includeLeft) {
      players = players.filter((p: Player) => p.status !== 'left');
    }
    return players.sort((a: Player, b: Player) =>
      (a.last_name || '').localeCompare(b.last_name || '')
    );
  },

  /**
   * Récupère un joueur par son ID
   */
  async getPlayerById(playerId: string): Promise<Player | null> {
    const { data, error } = await supabase
      .from('players')
      .select('*')
      .eq('id', playerId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Récupère le joueur lié au compte utilisateur (pour l'espace joueur)
   */
  async getPlayerByUserId(userId: string): Promise<Player | null> {
    const { data, error } = await supabase
      .from('players')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  /**
   * Crée un nouveau joueur
   */
  async createPlayer(playerData: PlayerFormData): Promise<Player> {
    // Créer le joueur
    const primaryTeamId =
      playerData.selectedTeams.length > 0 ? playerData.selectedTeams[0] : null;
    const { data: player, error: playerError } = await supabase
      .from('players')
      .insert({
        first_name: playerData.first_name,
        last_name: playerData.last_name,
        birth_date: playerData.birth_date || null,
        position: playerData.position,
        strong_foot: playerData.strong_foot,
        status: playerData.status,
        number: playerData.number ? parseInt(playerData.number) : null,
        sequence_time_limit: playerData.sequence_time_limit
          ? parseInt(playerData.sequence_time_limit)
          : 180,
        team_id: primaryTeamId,
        phone: playerData.phone?.trim() || null,
        parent_name: playerData.parent_name?.trim() || null,
        parent_phone: playerData.parent_phone?.trim() || null,
        club_trained: playerData.club_trained, // undefined = colonne non envoyée
      })
      .select()
      .single();

    if (playerError) throw playerError;

    // Associer le joueur aux équipes sélectionnées
    if (playerData.selectedTeams.length > 0) {
      const playerTeamRelations = playerData.selectedTeams.map(teamId => ({
        player_id: player.id,
        team_id: teamId
      }));

      const { error: relationError } = await supabase
        .from('player_teams')
        .insert(playerTeamRelations);

      if (relationError) throw relationError;
    }

    return player;
  },

  /**
   * Crée plusieurs joueurs en une fois (import Excel) dans une équipe unique.
   * Un insert multi-lignes sur `players` puis un insert multi-lignes sur
   * `player_teams`, plutôt que boucler sur createPlayer() — même écriture,
   * une seule aller-retour réseau par table.
   */
  async createPlayersBulk(
    teamId: string,
    rows: Array<Pick<PlayerFormData, 'first_name' | 'last_name' | 'birth_date' | 'position' | 'strong_foot' | 'number'>>
  ): Promise<Player[]> {
    if (rows.length === 0) return [];

    const { data: players, error: playersError } = await supabase
      .from('players')
      .insert(
        rows.map((r) => ({
          first_name: r.first_name,
          last_name: r.last_name,
          birth_date: r.birth_date || null,
          position: r.position,
          strong_foot: r.strong_foot,
          status: 'Non-muté',
          number: r.number ? parseInt(r.number) : null,
          sequence_time_limit: 180,
          team_id: teamId,
        }))
      )
      .select();

    if (playersError) throw playersError;
    const created = (players || []) as Player[];

    const { error: relationError } = await supabase
      .from('player_teams')
      .insert(created.map((p) => ({ player_id: p.id, team_id: teamId })));

    if (relationError) throw relationError;

    return created;
  },

  /**
   * Met à jour un joueur
   */
  async updatePlayer(playerId: string, playerData: PlayerFormData): Promise<Player> {
    // Réécriture complète du joueur, symétrique de createPlayer : tous les champs
    // sont écrits (pas d'update conditionnel), y compris team_id (équipe primaire)
    // dont dépend le fallback des convocations, et sequence_time_limit réinitialisé
    // à 180 quand vide.
    const primaryTeamId =
      playerData.selectedTeams.length > 0 ? playerData.selectedTeams[0] : null;

    const { data, error } = await supabase
      .from('players')
      .update({
        first_name: playerData.first_name,
        last_name: playerData.last_name,
        birth_date: playerData.birth_date || null,
        position: playerData.position,
        strong_foot: playerData.strong_foot,
        status: playerData.status,
        number: playerData.number ? parseInt(playerData.number) : null,
        sequence_time_limit: playerData.sequence_time_limit
          ? parseInt(playerData.sequence_time_limit)
          : 180,
        team_id: primaryTeamId,
        phone: playerData.phone?.trim() || null,
        parent_name: playerData.parent_name?.trim() || null,
        parent_phone: playerData.parent_phone?.trim() || null,
        club_trained: playerData.club_trained, // undefined = colonne non envoyée
      })
      .eq('id', playerId)
      .select()
      .single();

    if (error) throw error;

    // Resynchroniser les relations player_teams (remplacement complet)
    const { error: deleteError } = await supabase
      .from('player_teams')
      .delete()
      .eq('player_id', playerId);

    if (deleteError) throw deleteError;

    if (playerData.selectedTeams.length > 0) {
      const { error: relationError } = await supabase
        .from('player_teams')
        .insert(
          playerData.selectedTeams.map(teamId => ({
            player_id: playerId,
            team_id: teamId,
          }))
        );

      if (relationError) throw relationError;
    }

    return data;
  },

  /**
   * Soft delete : marque le joueur comme "left" au lieu de supprimer.
   * Le joueur reste en base pour préserver les stats des matchs.
   * Il est masqué de l'Effectif et du Dashboard.
   */
  async deletePlayer(playerId: string): Promise<void> {
    const { error } = await supabase
      .from('players')
      .update({ status: 'left' })
      .eq('id', playerId);

    if (error) throw error;
  },

  /** Délie le compte utilisateur d'un joueur (players.user_id = null). */
  async unlinkPlayerAccount(playerId: string): Promise<void> {
    const { error } = await supabase
      .from('players')
      .update({ user_id: null })
      .eq('id', playerId);

    if (error) throw error;
  },

  /**
   * Liste des équipes auxquelles le joueur est associé (ids)
   */
  async getPlayerTeamIds(playerId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('player_teams')
      .select('team_id')
      .eq('player_id', playerId);
    if (error) throw error;
    return (data || []).map((r: { team_id: string }) => r.team_id);
  },

  /**
   * Associe un joueur à une équipe
   */
  async addPlayerToTeam(playerId: string, teamId: string): Promise<void> {
    const { error } = await supabase
      .from('player_teams')
      .insert({ player_id: playerId, team_id: teamId });
    if (error) throw error;
  },

  /**
   * Dissocie un joueur d'une équipe
   */
  async removePlayerFromTeam(playerId: string, teamId: string): Promise<void> {
    const { error } = await supabase
      .from('player_teams')
      .delete()
      .eq('player_id', playerId)
      .eq('team_id', teamId);
    if (error) throw error;
  },

  /**
   * Stats de base (matchs joués, buts, présence entraînements) pour l'effectif
   * d'une équipe. Une seule paire de requêtes team-scopées, agrégation en mémoire
   * pour tous les joueurs demandés. Source unique partagée par l'écran Effectif
   * (chargement initial + recalcul), pour garantir un périmètre équipe cohérent.
   */
  async getSquadBasicStats(
    teamId: string,
    playerIds: string[],
    season?: string,
    competition: 'all' | 'Championnat' | 'Coupe' | 'Amical' = 'all'
  ): Promise<Map<string, PlayerBasicStats>> {
    let matchesQuery = supabase
      .from('matches')
      .select('players, mvp_player_ids, competition')
      .eq('team_id', teamId);
    if (season) matchesQuery = matchesQuery.eq('season', season);
    const { data: matchesData, error: matchesError } = await matchesQuery;
    if (matchesError) throw matchesError;
    const matches = (matchesData || []).filter(
      (m) => competition === 'all' || (m.competition ?? '').trim().toLowerCase() === competition.toLowerCase()
    );

    let trainingsQuery = supabase
      .from('trainings')
      .select('attendance')
      .eq('team_id', teamId);
    if (season) trainingsQuery = trainingsQuery.eq('season', season);
    const { data: trainingsData, error: trainingsError } = await trainingsQuery;
    if (trainingsError) throw trainingsError;

    const result = new Map<string, PlayerBasicStats>();
    for (const playerId of playerIds) {
      result.set(playerId, computePlayerBasicStats(playerId, matches, trainingsData || []));
    }
    return result;
  },

  /**
   * Récupère les statistiques d'un joueur.
   * Optionnellement, on peut filtrer par type de compétition (Championnat, Coupe, Amical).
   */
  async getPlayerStats(
    playerId: string,
    teamId: string,
    matchTypeFilter: 'all' | 'Championnat' | 'Coupe' | 'Amical' = 'all',
    season?: string
  ): Promise<{
    matches_played: number;
    goals: number;
    assists: number;
    shots: number;
    shot_efficiency: number | null;
    training_attendance: number;
    attendance_percentage: number;
    victories: number;
    draws: number;
    defeats: number;
    mvp_count: number;
  }> {
    // Récupérer les matchs de l'équipe
    let matchesQuery = supabase
      .from('matches')
      .select('id, competition, players, score_team, score_opponent, mvp_player_ids')
      .eq('team_id', teamId);
    if (season) matchesQuery = matchesQuery.eq('season', season);
    const { data: matchesData, error: matchesError } = await matchesQuery;

    if (matchesError) throw matchesError;

    // Récupérer les entraînements de l'équipe
    let trainingsQuery = supabase
      .from('trainings')
      .select('attendance')
      .eq('team_id', teamId);
    if (season) trainingsQuery = trainingsQuery.eq('season', season);
    const { data: trainingsData, error: trainingsError } = await trainingsQuery;

    if (trainingsError) throw trainingsError;

    // Filtrer par type de compétition (Championnat, Coupe, Amical)
    const filteredMatches = (matchesData || []).filter(match => {
      if (matchTypeFilter === 'all') return true;
      const comp = ((match as any).competition ?? '').toString().trim();
      return comp.toLowerCase() === matchTypeFilter.toLowerCase();
    });

    // Calculer les stats
    const matchesPlayed = filteredMatches.filter(match => {
      if (!match.players) return false;
      try {
        const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players);
        return arr.some((p: { id: string }) => p.id === playerId);
      } catch {
        return false;
      }
    }).length;

    const goals = filteredMatches.reduce((sum, match) => {
      if (!match.players) return sum;
      try {
        const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players);
        const playerInMatch = arr.find((p: { id: string; goals?: number }) => p.id === playerId);
        return sum + (playerInMatch?.goals || 0);
      } catch {
        return sum;
      }
    }, 0);

    // Passes décisives : la source la plus fiable, par match.
    // - Match suivi en direct (au moins un match_events, tous joueurs/types
    //   confondus) : compter ses événements 'assist' pour ce joueur — mesure
    //   en temps réel, complète même si le match n'a jamais été « terminé »
    //   côté tracker (auquel cas matches.players n'aurait encore rien).
    // - Match jamais suivi (aucun match_events) : matches.players est la
    //   seule donnée disponible, saisie à la main dans le calendrier.
    // Sans ce repli par match, un match uniquement saisi à la main
    // contribuerait zéro, et un match tracké mais non terminé perdrait ses
    // passes déc.
    const assistMatchIds = filteredMatches.map((m) => (m as any).id as string).filter(Boolean);
    let assists = 0;
    if (assistMatchIds.length > 0) {
      const { data: evData, error: evError } = await supabase
        .from('match_events')
        .select('match_id, event_type, player_id')
        .in('match_id', assistMatchIds);
      if (evError) throw evError;

      const trackedMatchIds = new Set<string>();
      const assistsByMatch = new Map<string, number>();
      (evData ?? []).forEach((ev) => {
        trackedMatchIds.add(ev.match_id);
        if (ev.event_type === 'assist' && ev.player_id === playerId) {
          assistsByMatch.set(ev.match_id, (assistsByMatch.get(ev.match_id) ?? 0) + 1);
        }
      });

      assists = filteredMatches.reduce((sum, match) => {
        const id = (match as any).id as string;
        if (trackedMatchIds.has(id)) return sum + (assistsByMatch.get(id) ?? 0);
        if (!match.players) return sum;
        try {
          const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players);
          const playerInMatch = arr.find((p: { id: string; assists?: number }) => p.id === playerId);
          return sum + (playerInMatch?.assists || 0);
        } catch {
          return sum;
        }
      }, 0);
    }

    const trainingAttendance = (trainingsData || []).filter(training => {
      if (!training.attendance) return false;
      try {
        const status = training.attendance[playerId] as PlayerStatus | undefined;
        return status === 'present' || status === 'late';
      } catch {
        return false;
      }
    }).length;

    // Dénominateur = séances "réalisables" (où le joueur a répondu) — aligné avec l'app mobile
    // Si arrivé en cours d'année, seules comptent les séances où il a pu/do répondre
    const totalRecordedTrainings = (trainingsData || []).filter(training => {
      if (!training.attendance) return false;
      try {
        const status = training.attendance[playerId] as PlayerStatus | undefined;
        return status === 'present' || status === 'late' || status === 'absent' || status === 'injured';
      } catch {
        return false;
      }
    }).length;

    const attendance_percentage = totalRecordedTrainings > 0
      ? Math.round((trainingAttendance / totalRecordedTrainings) * 100)
      : 0;

    let victories = 0;
    let draws = 0;
    let defeats = 0;

    filteredMatches.forEach(match => {
      if (!match.players) return;
      try {
        const arr = Array.isArray(match.players) ? match.players : JSON.parse(match.players);
        const playerInMatch = arr.find((p: { id: string }) => p.id === playerId);
        
        if (playerInMatch) {
          const scoreTeam = Number(match.score_team) || 0;
          const scoreOpponent = Number(match.score_opponent) || 0;
          
          if (scoreTeam > scoreOpponent) {
            victories++;
          } else if (scoreTeam < scoreOpponent) {
            defeats++;
          } else {
            draws++;
          }
        }
      } catch {
        // Ignorer les matchs avec des données invalides
      }
    });

    // Récupérer les tirs du joueur depuis match_events (sur les matchs filtrés)
    const filteredMatchIds = filteredMatches
      .filter(m => {
        if (!m.players) return false;
        try {
          const arr = Array.isArray(m.players) ? m.players : JSON.parse(m.players as string);
          return arr.some((p: { id: string }) => p.id === playerId);
        } catch { return false; }
      })
      .map(m => (m as any).id as string)
      .filter(Boolean);

    // Sans 'goal' : chaque but écrit déjà son tir cadré.
    let shots = 0;
    if (filteredMatchIds.length > 0) {
      const { data: evData } = await supabase
        .from('match_events')
        .select('event_type')
        .in('match_id', filteredMatchIds)
        .eq('player_id', playerId)
        .in('event_type', ['shot_on_target', 'shot']);
      shots = (evData ?? []).length;
    }
    const shot_efficiency = shots > 0 ? Math.round((goals / shots) * 100) : null;

    const mvp_count = filteredMatches.filter(
      match => ((match as any).mvp_player_ids as string[] | null ?? []).includes(playerId)
    ).length;

    return {
      matches_played: matchesPlayed,
      goals,
      assists,
      shots,
      shot_efficiency,
      training_attendance: trainingAttendance,
      attendance_percentage,
      victories,
      draws,
      defeats,
      mvp_count
    };
  },

  // ─── Profil de performance ───────────────────────────────────────────────────

  /**
   * Profil de performance d'un joueur, en cumul et ramené à 20 min de jeu.
   * Calcul dans `lib/performanceProfile.ts`.
   */
  async getPlayerRadarStats(
    playerId: string,
    teamId: string,
    filter: 'all' | 'Championnat' | 'Coupe' | 'Amical' = 'all',
    season?: string
  ): Promise<PerformanceData> {
    // 1. Matchs de l'équipe
    let matchesQuery = supabase
      .from('matches')
      .select('id, players, competition')
      .eq('team_id', teamId);
    if (season) matchesQuery = matchesQuery.eq('season', season);
    const { data: matchesData, error: matchesError } = await matchesQuery;
    if (matchesError) throw matchesError;

    const allMatches = matchesData ?? [];
    const matches =
      filter === 'all'
        ? allMatches
        : allMatches.filter(
            (m: { competition?: string | null }) =>
              (m.competition ?? '').toString().trim().toLowerCase() === filter.toLowerCase()
          );
    const matchIds = matches.map((m: { id: string }) => m.id);

    // 2. Événements de match
    let events: ProfileEventRow[] = [];
    if (matchIds.length > 0) {
      const { data: eventsData, error: eventsError } = await supabase
        .from('match_events')
        .select('match_id, half, match_time_seconds, player_id, event_type, players_on_field')
        .in('match_id', matchIds);
      if (eventsError) throw eventsError;
      events = (eventsData ?? []) as ProfileEventRow[];
    }

    // 3. Gardiens, à exclure du classement des joueurs de champ
    let goalkeeperIds: Set<string> | null = null;
    const { data: gkIds, error: gkError } = await supabase.rpc('get_team_goalkeeper_ids', { p_team_id: teamId });
    if (!gkError) {
      goalkeeperIds = new Set((gkIds ?? []) as string[]);
    } else {
      // Migration 20261228130000 absente : le staff peut lire les postes lui-même.
      // Un joueur ne voit que sa propre fiche, on renonce alors au classement.
      const { data: roster } = await supabase
        .from('player_teams')
        .select('players (id, position)')
        .eq('team_id', teamId);
      const visible = (roster ?? [])
        .map((r) => r.players as unknown as { id: string; position: string | null } | null)
        .filter((p) => p !== null);
      if (visible.length > 1) {
        goalkeeperIds = new Set(
          visible.filter((p) => (p.position ?? '').toLowerCase().startsWith('gardien')).map((p) => p.id),
        );
      }
    }

    return computePerformance(matches as { id: string; players: unknown }[], events, playerId, goalkeeperIds);
  }
};
