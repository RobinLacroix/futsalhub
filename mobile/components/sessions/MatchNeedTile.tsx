/** Le type de but qui coûte le plus à l'équipe, et la séance pour y répondre. Même règle que « À retenir » dans l'Analyse. */

import React, { useMemo } from 'react';
import { useRouter } from 'expo-router';
import type { SessionTheme } from '../../lib/sessionPlan';
import type { GoalType } from '../../types';
import { MatchAnalyticsProvider, useMatchAnalytics } from '../analytics/MatchAnalyticsContext';
import { buildSignals } from '../analytics/teamDashboard';
import { useTeamSelection } from '../analytics/useTeamSelection';
import { Block, Muted } from '../dashboard/bricks';
import { Text } from '../ui';
import { TextLink, editorRoute, plural } from './sessionUi';

/** Des buts encaissés en phase offensive adverse se travaillent en défense. */
const THEME_OF: Record<GoalType, SessionTheme> = { offensive: 'Défensif', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };

interface Props { themeCounts: Map<string, number>; weeks: number; canEdit: boolean }

export function MatchNeedTile(props: Props) {
  return <MatchAnalyticsProvider><Need {...props} /></MatchAnalyticsProvider>;
}

function Need({ themeCounts, weeks, canEdit }: Props) {
  const router = useRouter();
  const { matches, eventsByMatch, clubPlayers, loading } = useMatchAnalytics();
  const { dashboard, goalsByType } = useTeamSelection(matches, eventsByMatch, clubPlayers);
  const need = useMemo(() => {
    const alert = buildSignals(dashboard, goalsByType).find((s) => s.kind === 'type' && s.tone === 'alert');
    const worst = [...goalsByType].sort((a, b) => a.scored - a.conceded - (b.scored - b.conceded))[0];
    return alert ? { title: alert.title, body: alert.body, theme: THEME_OF[worst.key] } : null;
  }, [dashboard, goalsByType]);
  const done = need ? themeCounts.get(need.theme) ?? 0 : 0;
  return (
    <Block style={{ flexGrow: 1 }}>
      <Text variant="callout" weight="700" accessibilityRole="header">Ce que disent les matchs</Text>
      {loading ? <Muted>Chargement…</Muted> : !need ? <Muted>Aucun type de but nettement défavorable, ou pas assez de matchs enregistrés.</Muted> : (
        <>
          <Text variant="callout" weight="700" tone="warning">{need.title}</Text>
          <Text variant="callout">{need.body} cette saison.</Text>
          <Muted>{done === 0 ? 'Aucune séance' : plural(done, 'séance')} {need.theme === 'CPA' ? 'CPA' : `sur le thème ${need.theme}`} en {weeks} semaines.</Muted>
          {canEdit && <TextLink label={`Créer une séance ${need.theme}`} onPress={() => router.push(editorRoute({ theme: need.theme }))} />}
        </>
      )}
    </Block>
  );
}
