/** Habillage Analyse des composants de `charts/MatchInsights`, sur la saison filtrée. */

import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Card, Text } from '../ui';
import {
  AssistDuosTable,
  OnOffTable,
  PowerPlayTable,
  ShotZonesCard,
  hasAssistDuos,
  hasPowerPlay,
  hasShotZones,
  type InsightColors,
} from '../charts/MatchInsights';
import type { MatchEvents } from '../../lib/matchInsights';

export type SeasonInsightKind = 'zones' | 'powerPlay' | 'onOff' | 'duos';

const EMPTY: Record<Exclude<SeasonInsightKind, 'onOff'>, string> = {
  zones: 'Aucun tir placé sur ces matchs. Le mode avancé de la saisie demande où part chaque tir.',
  powerPlay: 'Aucun jeu à 5 enregistré sur ces matchs. Le bouton « Jeu à 5 » est dans la saisie du match.',
  duos: 'Aucune passe décisive reliée à un but sur ces matchs.',
};

const MAX_DUOS = 10;

export function SeasonInsight({
  kind,
  matches,
  nameOf,
}: {
  kind: SeasonInsightKind;
  matches: MatchEvents[];
  nameOf: (playerId: string) => string | null;
}) {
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
  const empty = useMemo(
    () =>
      kind === 'zones'
        ? !hasShotZones(matches)
        : kind === 'powerPlay'
          ? !hasPowerPlay(matches)
          : kind === 'duos' && !hasAssistDuos(matches),
    [kind, matches]
  );
  const shared = { matches, colors };
  return (
    <View style={{ paddingHorizontal: theme.space.lg }}>
      <Card>
        {empty && kind !== 'onOff' ? (
          <Text variant="caption" tone="secondary">
            {EMPTY[kind]}
          </Text>
        ) : kind === 'zones' ? (
          <ShotZonesCard {...shared} />
        ) : kind === 'powerPlay' ? (
          <PowerPlayTable {...shared} />
        ) : kind === 'onOff' ? (
          <OnOffTable {...shared} nameOf={nameOf} season />
        ) : (
          <AssistDuosTable {...shared} nameOf={nameOf} limit={MAX_DUOS} />
        )}
      </Card>
    </View>
  );
}
