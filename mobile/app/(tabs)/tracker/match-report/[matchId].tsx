/**
 * Rapport de match : vue d'ensemble, puis le détail de la brique touchée à la même place.
 * Calculs dans lib/matchReport.ts, données dans hooks/useMatchReport.ts.
 * Jumeau web : `app/webapp/tracker/match-report/[matchId]/page.tsx`.
 */

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useActiveTeam } from '../../../../contexts/ActiveTeamContext';
import { useTheme } from '../../../../contexts/ThemeContext';
import { useMatchReport } from '../../../../hooks/useMatchReport';
import { convokedIds, topTakeaways } from '../../../../lib/matchReport';
import { SectionBar } from '../../../../components/analytics/DetailShell';
import { ShotZonesDetail } from '../../../../components/analytics/ShotZonesView';
import { useLayoutSize } from '../../../../components/dashboard/bricks';
import { PlayerPdfSheet } from '../../../../components/matchReport/PlayerPdfSheet';
import { REPORT_DETAILS, ReportBand, ReportDashboard, type ReportDetail } from '../../../../components/matchReport/ReportDashboard';
import { FlowDetail, LineupsDetail, NotesOnly, PlayersDetail } from '../../../../components/matchReport/ReportDetails';
import { Notice, TextLink } from '../../../../components/sessions/sessionUi';
import { EmptyState, Text } from '../../../../components/ui';

const LABELS: Record<ReportDetail, string> = { joueurs: 'Joueurs', associations: 'Associations', deroule: 'Déroulé', zones: 'Zones de tirs' };

/** L'écran reste monté dans les onglets : un autre match repart de zéro. */
export default function MatchReportRoute() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  return <MatchReportScreen key={matchId} matchId={matchId} />;
}

function MatchReportScreen({ matchId }: { matchId: string }) {
  const router = useRouter();
  const { theme } = useTheme();
  const c = theme.colors;
  const { teams, writableTeamIds } = useActiveTeam();
  const { size, onLayout } = useLayoutSize();
  const state = useMatchReport(matchId);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [pdf, setPdf] = useState(false);
  const { data, report, season } = state;

  useFocusEffect(useCallback(() => {
    if (!detail) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setDetail(null); return true; });
    return () => sub.remove();
  }, [detail]));

  if (!data || !report || !size) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg.canvas }]} onLayout={onLayout}>
        {state.error ? <EmptyState icon="alert-circle-outline" title={state.error} /> : <ActivityIndicator color={c.accent.default} size="large" />}
      </View>
    );
  }

  const { match, events } = data;
  const canEdit = !!match.team_id && writableTeamIds.includes(match.team_id);
  const note = { notes: state.notes, onNote: state.setNote, canEdit };
  const convoked = convokedIds(match).flatMap((id) => data.players.filter((p) => p.id === id)).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}` })).sort((a, b) => a.name.localeCompare(b.name));
  const correct = canEdit && <TextLink label="Corriger les actions" onPress={() => router.push(`/(tabs)/tracker/match-events/${matchId}`)} />;
  const saveError = state.saveError && <Notice tone="negative"><Text variant="callout" tone="negative" style={styles.flex}>{state.saveError}</Text></Notice>;
  const content = { paddingHorizontal: size === 'phone' ? 12 : theme.space.lg };

  const sections: Record<ReportDetail, () => React.ReactNode> = {
    joueurs: () => <PlayersDetail report={report} ratings={data.ratings} {...note} />,
    associations: () => <LineupsDetail report={report} events={events} />,
    deroule: () => <FlowDetail report={report} season={season} events={events} opponent={match.opponent_team || 'Adversaire'} />,
    zones: () => <ShotZonesDetail matches={[events]} size={size} />,
  };

  return (
    <View style={[styles.flex, { backgroundColor: c.bg.canvas }]} onLayout={onLayout}>
      {detail ? (
        <ScrollView key={detail} stickyHeaderIndices={[0]} contentContainerStyle={[styles.content, content]}>
          <SectionBar keys={REPORT_DETAILS} labels={LABELS} detail={detail} size={size} onSelect={setDetail} onBack={() => setDetail(null)} />
          {saveError}
          {sections[detail]()}
        </ScrollView>
      ) : (
        <ScrollView key="dashboard" contentContainerStyle={[styles.content, styles.top, content]} showsVerticalScrollIndicator={false}>
          <ReportBand match={match} evaluation={state.evaluation} onEvaluate={state.chooseEvaluation} onPdf={() => setPdf(true)} canEdit={canEdit} size={size} />
          {saveError}
          {report.checks.length > 0 && <Notice tone="warning"><Text variant="callout" style={styles.shrink}>{report.checks.join('. ')}.</Text>{correct}</Notice>}
          {report.tracked ? (
            <>
              <ReportDashboard state={state} report={report} size={size} canEdit={canEdit} onOpen={setDetail} />
              {report.checks.length === 0 && correct && <View style={styles.footer}>{correct}</View>}
            </>
          ) : (
            <>
              <Notice tone="accent"><Text variant="callout" style={styles.shrink}>Ce match n&apos;a pas été suivi en direct : il n&apos;y a pas d&apos;action à analyser.</Text>{correct}</Notice>
              <NotesOnly players={convoked} {...note} />
            </>
          )}
        </ScrollView>
      )}
      <PlayerPdfSheet
        visible={pdf} onClose={() => setPdf(false)} match={match} report={report} season={season} takeaways={topTakeaways(state.takeaways)}
        team={teams.find((t) => t.id === match.team_id)} canShare={canEdit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 8, paddingBottom: 24 },
  top: { paddingTop: 8 },
  footer: { alignItems: 'center', paddingVertical: 12 },
});
