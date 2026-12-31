/**
 * « Analyse équipe » de l'espace joueur : le tableau de bord du coach, réduit
 * au collectif et en lecture seule.
 *
 * Ni joueurs, ni associations, ni « À retenir » : ces briques comparent les
 * coéquipiers ou portent l'analyse du staff. La RLS de `players` ne laisse
 * d'ailleurs un joueur lire que sa propre ligne : l'effectif n'est jamais passé.
 */
import React from 'react';
import { View } from 'react-native';
import { usePlayerTeamAnalytics } from '../hooks/usePlayerTeamAnalytics';
import { useTheme } from '../contexts/ThemeContext';
import type { Player } from '../types';
import { COLLECTIVE_KEYS, CollectiveDashboard } from './analytics/AnalyticsDashboard';
import { EfficiencyDetail, PeriodsDetail, ScenariosDetail, SeasonDetail, TypesDetail } from './analytics/AnalyticsDetails';
import { AnalyticsShell } from './analytics/AnalyticsShell';
import { DETAIL_TITLES } from './analytics/dashboardUi';
import { useTeamSelection } from './analytics/useTeamSelection';
import { EmptyState, SkeletonStats } from './ui';

const NO_PLAYERS: Player[] = [];
/** Le détail par gardien reste au staff : le titre ne l'annonce pas. */
const TITLES = { ...DETAIL_TITLES, efficiency: 'Efficacité' };

export function PlayerTeamAnalyticsView() {
  const { theme } = useTheme();
  const { teamId, matches, eventsByMatch, loading, refreshing, refresh } = usePlayerTeamAnalytics();
  const selection = useTeamSelection(matches, eventsByMatch, NO_PLAYERS);
  const { dashboard: data, goalsByType, matchEvents, filteredMatchIds } = selection;

  if (loading) return <View style={{ padding: theme.space.lg }}><SkeletonStats /></View>;
  if (!teamId) {
    return <EmptyState icon="bar-chart-outline" title="Aucune équipe" description="Tu n'es rattaché à aucune équipe pour l'instant." />;
  }

  return (
    <AnalyticsShell
      name="Mon équipe" selection={selection} refreshing={refreshing} refresh={refresh}
      empty={matches.length === 0} emptyText="Les statistiques de l'équipe apparaîtront ici après le premier match."
      sectionKeys={COLLECTIVE_KEYS} titles={TITLES}
      dashboard={(size, open) => <CollectiveDashboard size={size} data={data} goalsByType={goalsByType} onOpen={open} />}
      section={(detail, size) => (
        <>
          {detail === 'matches' && <SeasonDetail data={data} size={size} readOnly />}
          {detail === 'periods' && <PeriodsDetail data={data} size={size} matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} />}
          {detail === 'types' && <TypesDetail data={data} size={size} goalsByType={goalsByType} matchEvents={matchEvents} />}
          {detail === 'efficiency' && <EfficiencyDetail data={data} size={size} />}
          {detail === 'scenarios' && <ScenariosDetail data={data} size={size} readOnly />}
        </>
      )}
    />
  );
}
