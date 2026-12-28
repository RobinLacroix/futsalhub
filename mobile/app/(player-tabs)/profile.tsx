import type { PerformanceData } from '../../lib/performanceProfile';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ChipGroup, EmptyState } from '../../components/ui';
import { MyPlanPanel } from '../../components/development/MyPlanPanel';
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
import { getMyPlan } from '../../lib/services/developmentPlans';
import type { PlayerEvent } from '../../types';
import { PlayerDetailView, type TrainingSession, type PlayerStats } from '../../components/PlayerDetailView';
import { PlayerMatchList } from '../../components/players/PlayerMatchList';

type Segment = 'plan' | 'stats' | 'health';
const SEGMENTS: { value: Segment; label: string }[] = [
  { value: 'plan', label: 'Mon plan' },
  { value: 'stats', label: 'Mes stats' },
  { value: 'health', label: 'Santé' },
];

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
  const [matchFilter, setMatchFilter]     = useState<MatchTypeFilter>('all');
  const [loading, setLoading]             = useState(true);
  // Rubrique touchée par le joueur. Tant qu'il n'a rien choisi, la présence d'un plan décide.
  const [chosen, setChosen]               = useState<Segment | null>(null);
  const [hasPlan, setHasPlan]             = useState<boolean | null>(null);
  const segment: Segment | null = chosen ?? (hasPlan === null ? null : hasPlan ? 'plan' : 'stats');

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

  // Relu à chaque retour sur l'onglet : le staff peut partager un plan entre-temps.
  useFocusEffect(useCallback(() => {
    if (!player?.id || chosen || hasPlan) return;
    let cancelled = false;
    getMyPlan()
      .then((plan) => { if (!cancelled) setHasPlan(plan !== null); })
      // Plan illisible : « Mon plan » explique la panne et propose de réessayer.
      .catch(() => { if (!cancelled) setHasPlan((known) => known ?? true); });
    return () => { cancelled = true; };
  }, [player?.id, chosen, hasPlan]));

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

  return (
    <View style={styles.root}>
      <ChipGroup label="Rubrique de ma fiche" options={SEGMENTS} value={segment} onChange={setChosen} style={styles.segments} />
      {segment === 'plan' ? (
        <MyPlanPanel />
      ) : segment === null || loading ? (
        <View style={styles.loadingWrap}>
          <SkeletonDetail />
        </View>
      ) : (
    <PlayerDetailView
      section={segment}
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
      matchListSlot={<PlayerMatchList playerId={player.id} teamId={teamId} filter={matchFilter} season={activeSeason} />}
    />
      )}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.bg.canvas },
  segments: { paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
  loadingWrap: { flex: 1, padding: t.space.lg, backgroundColor: t.colors.bg.canvas },
}));
