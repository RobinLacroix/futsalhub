/** Habillage Analyse des composants de `charts/MatchInsights`, sur la saison filtrée. */

import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Card, Text } from '../ui';
import { PowerPlayTable, hasPowerPlay, type InsightColors } from '../charts/MatchInsights';
import type { MatchEvents } from '../../lib/matchInsights';

export type SeasonInsightKind = 'powerPlay';

const EMPTY: Record<SeasonInsightKind, string> = {
  powerPlay: 'Aucun jeu à 5 enregistré sur ces matchs. Le bouton « Jeu à 5 » est dans la saisie du match.',
};

export function SeasonInsight({ kind, matches }: { kind: SeasonInsightKind; matches: MatchEvents[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const colors: InsightColors = {
    text: c.text.primary,
    muted: c.text.secondary,
    line: c.border.subtle,
    surface: c.bg.sunken,
    positive: c.positive.default,
    negative: c.negative.default,
    accent: c.accent.default,
  };
  const empty = useMemo(() => !hasPowerPlay(matches), [matches]);
  return (
    <View style={{ paddingHorizontal: theme.space.lg }}>
      <Card>
        {empty ? (
          <Text variant="caption" tone="secondary">
            {EMPTY[kind]}
          </Text>
        ) : (
          <PowerPlayTable matches={matches} colors={colors} />
        )}
      </Card>
    </View>
  );
}
