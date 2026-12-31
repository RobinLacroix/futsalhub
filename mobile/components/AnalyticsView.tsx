/**
 * AnalyticsView : analyse des matchs. Un tableau de bord (AnalyticsDashboard)
 * dont chaque brique ouvre sa section à la même place (AnalyticsDetails,
 * PlayersDetail), sous le même bandeau de filtres. Miroir de
 * app/webapp/manager/analytics/AnalyticsView.tsx, avec les mêmes calculs.
 *
 * La mise en page suit la largeur disponible, barre latérale déduite
 * (`layoutSize`), pas le type d'appareil : une tablette en écran partagé reçoit
 * la version téléphone.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useActiveTeam } from '../contexts/ActiveTeamContext';
import { useTheme } from '../contexts/ThemeContext';
import { isSeniorTeam } from '../lib/clubTraining';
import { AnalyticsDashboard } from './analytics/AnalyticsDashboard';
import { CombosDetail, EfficiencyDetail, InsightsDetail, PeriodsDetail, ScenariosDetail, SeasonDetail, TypesDetail } from './analytics/AnalyticsDetails';
import { buildPlayerStats, parseMatchPlayers } from './analytics/aggregate';
import { generateComboInsightCards, generateInsights, mergeInsights } from './analytics/coachInsights';
import { computeAllComboStats } from './analytics/combos';
import { AnalyticsShell } from './analytics/AnalyticsShell';
import { DETAIL_KEYS } from './analytics/dashboardUi';
import { useMatchAnalytics } from './analytics/MatchAnalyticsContext';
import { PlayersDetail, type PlayersTab } from './analytics/PlayersDetail';
import { abbrevName } from './analytics/playerStats';
import { ShotZonesDetail } from './analytics/ShotZonesView';
import { buildSignals } from './analytics/teamDashboard';
import { useTeamSelection } from './analytics/useTeamSelection';
import { EmptyState, SkeletonStats } from './ui';

/** `active` : l'onglet Matchs est affiché. Masqué, il ne doit pas capter le retour Android. */
export function AnalyticsView({ active = true }: { active?: boolean }) {
  const { theme } = useTheme();
  const { activeTeamId, activeTeam, canEditActiveTeam } = useActiveTeam();
  const { matches, eventsByMatch, clubPlayers, clubPlayerIds, ratingRows, loading, refreshing, refresh } = useMatchAnalytics();

  const [playersTab, setPlayersTab] = useState<PlayersTab>('stats');
  const selection = useTeamSelection(matches, eventsByMatch, clubPlayers);
  const { filteredMatches, filteredMatchIds, matchEvents, dashboard, teamStats, goalsByType } = selection;

  const sheetPlayerIds = useMemo(
    () => [...new Set(matches.flatMap((m) => parseMatchPlayers(m).map((p) => p.id).filter(Boolean)))],
    [matches],
  );
  const playerById = useMemo(() => new Map(clubPlayers.map((p) => [p.id, p])), [clubPlayers]);
  const nameOf = useCallback((id: string) => {
    const p = playerById.get(id);
    return p ? abbrevName(`${p.first_name} ${p.last_name}`) : null;
  }, [playerById]);

  // ── Joueurs ─────────────────────────────────────────────────────────────

  const players = useMemo(() => {
    const acc = new Map<string, { sum: number; n: number }>();
    ratingRows.forEach((r) => {
      if (!filteredMatchIds.has(r.match_id)) return;
      const cur = acc.get(r.player_id) ?? { sum: 0, n: 0 };
      acc.set(r.player_id, { sum: cur.sum + r.rating, n: cur.n + 1 });
    });
    const avgRatingByPlayer = new Map([...acc].map(([id, v]) => [id, v.sum / v.n]));
    return buildPlayerStats({ eventsByMatch, matches, filteredMatchIds, players: clubPlayers, clubPlayerIds, avgRatingByPlayer });
  }, [ratingRows, eventsByMatch, matches, filteredMatchIds, clubPlayers, clubPlayerIds]);

  // Un gardien ne se compare pas à un joueur de champ sur ces axes.
  const fieldPlayers = useMemo(
    () => players.filter((p) => !(playerById.get(p.playerId)?.position ?? '').toLowerCase().startsWith('gardien')),
    [players, playerById],
  );

  const combos = useMemo(() => computeAllComboStats(eventsByMatch, filteredMatchIds, playerById), [eventsByMatch, filteredMatchIds, playerById]);

  const signals = useMemo(() => buildSignals(dashboard, goalsByType), [dashboard, goalsByType]);
  const insights = useMemo(
    () => mergeInsights(signals, [...generateInsights(players, teamStats, goalsByType), ...generateComboInsightCards(combos, playerById)]),
    [signals, players, teamStats, goalsByType, combos, playerById],
  );

  // ─── États vides ───────────────────────────────────────────────────────────

  if (!activeTeamId || !activeTeam) {
    return (
      <View style={styles.centered}>
        <EmptyState icon="bar-chart-outline" title="Aucune équipe sélectionnée" description="Choisissez une équipe depuis l'accueil." />
      </View>
    );
  }
  if (loading) {
    return <View style={[styles.root, { padding: theme.space.lg }]}><SkeletonStats /></View>;
  }

  return (
    <AnalyticsShell
      name={activeTeam.name} selection={selection} active={active} refreshing={refreshing} refresh={refresh}
      empty={matches.length === 0}
      emptyText="Créez un match dans le Calendrier, puis suivez-le en direct pour générer des statistiques."
      sectionKeys={DETAIL_KEYS}
      dashboard={(size, open) => (
        <AnalyticsDashboard
          size={size} data={dashboard} signals={signals} goalsByType={goalsByType} players={fieldPlayers}
          combos={combos} playerById={playerById} matchEvents={matchEvents} onOpen={open}
        />
      )}
      section={(detail, size, open) => (
        <>
          {detail === 'matches' && <SeasonDetail data={dashboard} size={size} />}
          {detail === 'insights' && <InsightsDetail insights={insights} size={size} onOpen={open} />}
          {detail === 'periods' && <PeriodsDetail data={dashboard} size={size} matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} />}
          {detail === 'types' && <TypesDetail data={dashboard} size={size} goalsByType={goalsByType} matchEvents={matchEvents} />}
          {detail === 'efficiency' && <EfficiencyDetail data={dashboard} size={size} staff={{ playerById, matchEvents, nameOf }} />}
          {detail === 'shots' && <ShotZonesDetail matches={matchEvents} size={size} />}
          {detail === 'players' && (
            <PlayersDetail
              size={size} tab={playersTab} onTab={setPlayersTab}
              players={players} fieldPlayers={fieldPlayers}
              matches={filteredMatches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds}
              matchEvents={matchEvents} nameOf={nameOf}
              clubTraining={isSeniorTeam(activeTeam) ? { teamId: activeTeam.id, canEdit: canEditActiveTeam, sheetPlayerIds } : null}
            />
          )}
          {detail === 'combos' && <CombosDetail combos={combos} size={size} playerById={playerById} matchEvents={matchEvents} nameOf={nameOf} />}
          {detail === 'scenarios' && <ScenariosDetail data={dashboard} size={size} />}
        </>
      )}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center' },
});
