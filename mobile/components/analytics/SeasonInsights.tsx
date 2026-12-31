/** Habillage Analyse des composants de `charts/MatchInsights`, sur la saison filtrée. */

import React, { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import {
  AssistDuosTable,
  OnOffTable,
  PowerPlayTable,
  hasAssistDuos,
  hasPowerPlay,
  type InsightColors,
} from '../charts/MatchInsights';
import type { MatchEvents } from '../../lib/matchInsights';

export type SeasonInsightKind = 'powerPlay' | 'onOff' | 'duos';

const EMPTY: Record<Exclude<SeasonInsightKind, 'onOff'>, string> = {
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
      kind === 'powerPlay'
        ? !hasPowerPlay(matches)
        : kind === 'duos' && !hasAssistDuos(matches),
    [kind, matches]
  );
  const shared = { matches, colors };
  if (empty && kind !== 'onOff') return <Text variant="callout" tone="secondary">{EMPTY[kind]}</Text>;
  if (kind === 'powerPlay') return <PowerPlayTable {...shared} />;
  if (kind === 'onOff') return <OnOffTable {...shared} nameOf={nameOf} season />;
  return <AssistDuosTable {...shared} nameOf={nameOf} limit={MAX_DUOS} />;
}
