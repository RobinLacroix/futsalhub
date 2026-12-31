import type { PerformanceData } from '../../lib/performanceProfile';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { EmptyState } from '../../components/ui';
import { MyPlanCard } from '../../components/development/MyPlanCard';
import { SkeletonDetail } from '../../components/ui/Skeleton';
import { makeStyles } from '../../contexts/ThemeContext';
import { useAppRole } from '../../contexts/AppRoleContext';
import { useActiveTeam } from '../../contexts/ActiveTeamContext';
import { useActiveSeason } from '../../contexts/ActiveSeasonContext';
import {
  getPlayerStats,
  getPlayerRadarStats,
  type MatchTypeFilter,
} from '../../lib/services/players';
import { getPlayerTrainingCalendar } from '../../lib/services/trainings';
import { getMyOwnFeedbackHistory, type PlayerFeedbackRow } from '../../lib/services/feedback';
import { getMyPlayerTeamIds } from '../../lib/services/playerConvocations';
import type { PlayerEvent } from '../../types';
import { PlayerDetailView, type TrainingSession, type PlayerStats } from '../../components/PlayerDetailView';
import { getPlayerMatchStats, type PlayerMatchStat } from '../../lib/services/playerMatchStats';

/** Les événements (entretiens, sanctions) sont un outil du staff : jamais lus ici. */
const NO_EVENTS: PlayerEvent[] = [];

export default function PlayerProfileScreen() {
  const styles = useStyles();
  const { player } = useAppRole();
  const { teams: allTeams } = useActiveTeam();
  const { activeSeason } = useActiveSeason();

  const [teamId, setTeamId]               = useState<string | null>(null);
  const [stats, setStats]                 = useState<PlayerStats | null>(null);
  const [radarData, setRadarData]         = useState<PerformanceData | null>(null);
  const [radarLoading, setRadarLoading]   = useState(false);
  const [feedbackRows, setFeedbackRows]   = useState<PlayerFeedbackRow[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [allSessions, setAllSessions]     = useState<TrainingSession[]>([]);
  const [matches, setMatches]             = useState<PlayerMatchStat[] | 'error' | null>(null);
  const [matchFilter, setMatchFilter]     = useState<MatchTypeFilter>('all');
  const [loading, setLoading]             = useState(true);

  const loadBaseData = useCallback(async () => {
    if (!player?.id) { setLoading(false); return; }
    try {
      const teamIds = await getMyPlayerTeamIds();
      const tid = teamIds[0] ?? null;
      setTeamId(tid);

      const trainings = await getPlayerTrainingCalendar(player.id, activeSeason).catch(() => []);
      setAllSessions(
        trainings.map((t) => ({
          date: t.date,
          status: t.status as TrainingSession['status'],
          excused: t.excused,
          isOtherTeam: t.isOtherTeam,
          isConvoked: t.isConvoked,
        }))
      );
    } catch {
      // silently degrade — stats still load below
    } finally {
      setLoading(false);
    }
  }, [player?.id, activeSeason]);

  useEffect(() => { loadBaseData(); }, [loadBaseData]);

  useEffect(() => {
    if (!player?.id || !teamId) return;
    setStats(null);
    getPlayerStats(player.id, teamId, matchFilter, activeSeason).then(setStats).catch(() => setStats(null));
    setRadarLoading(true);
    getPlayerRadarStats(player.id, teamId, matchFilter, activeSeason)
      .then(setRadarData)
      .catch(() => setRadarData(null))
      .finally(() => setRadarLoading(false));
  }, [player?.id, teamId, matchFilter, activeSeason]);

  // Relu à chaque retour sur l'onglet : un échec réseau se répare tout seul.
  useFocusEffect(useCallback(() => {
    if (loading) return;
    if (!player?.id || !teamId) { setMatches([]); return; }
    let cancelled = false;
    getPlayerMatchStats(player.id, teamId, matchFilter, activeSeason)
      .then((rows) => { if (!cancelled) setMatches(rows); })
      .catch(() => { if (!cancelled) setMatches('error'); });
    return () => { cancelled = true; };
  }, [loading, player?.id, teamId, matchFilter, activeSeason]));

  useEffect(() => {
    if (!player?.id) return;
    setFeedbackLoading(true);
    getMyOwnFeedbackHistory()
      .then(setFeedbackRows)
      .catch(() => setFeedbackRows([]))
      .finally(() => setFeedbackLoading(false));
  }, [player?.id]);

  if (!player) {
    return (
      <EmptyState
        icon="person-circle-outline"
        title="Ta fiche n’est pas disponible"
        description="Demande à ton coach de relier ton compte à ta fiche joueur."
      />
    );
  }

  // Équipes auxquelles appartient le joueur (lecture seule)
  const playerTeams = allTeams.filter(t => t.id === teamId);

  if (loading) return <View style={styles.loadingWrap}><SkeletonDetail /></View>;

  return (
    <PlayerDetailView
      player={player}
      playerTeams={playerTeams}
      availableTeams={[]}
      stats={stats}
      radarData={radarData}
      radarLoading={radarLoading}
      feedbackRows={feedbackRows}
      feedbackLoading={feedbackLoading}
      allSessions={allSessions}
      initialEvents={NO_EVENTS}
      matchFilter={matchFilter}
      updatingTeamId={null}
      isManager={false}
      onMatchFilterChange={setMatchFilter}
      matches={matches}
      planTile={<MyPlanCard />}
    />
  );
}

const useStyles = makeStyles((t) => ({
  loadingWrap: { flex: 1, padding: t.space.lg, backgroundColor: t.colors.bg.canvas },
}));
