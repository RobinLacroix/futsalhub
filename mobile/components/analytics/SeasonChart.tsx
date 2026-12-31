/**
 * Saison match par match : buts marqués vers le haut, encaissés vers le bas,
 * même échelle, empilés par type. Miroir de `SeasonChart` côté web.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Text } from '../ui';
import { LegendItem, RESULT_LETTER, shortDate, useResultColors } from './dashboardUi';
import { GOAL_TYPES, GOAL_TYPE_LABELS } from './goalTypes';
import type { GoalSplit, MatchRow } from './teamDashboard';

const SPLIT_KEYS = [...GOAL_TYPES, 'unknown'] as const;

export function useSplit(): { key: keyof GoalSplit; label: string; color: string; ink: string }[] {
  const c = useTheme().theme.colors;
  return SPLIT_KEYS.map((key) => ({
    key,
    label: key === 'unknown' ? 'Non renseigné' : GOAL_TYPE_LABELS[key],
    color: c.goalTypes[key].fill,
    ink: c.goalTypes[key].ink,
  }));
}

/** Téléphone : la légende tient sur une ligne. */
const SHORT_LABELS: Partial<Record<keyof GoalSplit, string>> = { superiority: 'Sup.', unknown: 'Inconnu' };

export function GoalTypesLegend({ matches, short = false }: { matches: MatchRow[]; short?: boolean }) {
  const present = useSplit().filter(({ key }) => matches.some((m) => m.scoredByType[key] + m.concededByType[key] > 0));
  return (
    <View style={styles.legend}>
      {present.map((t) => <LegendItem key={t.key} color={t.color} label={(short && SHORT_LABELS[t.key]) || t.label} />)}
    </View>
  );
}

const TICK_STEP = 5;
const ticksUpTo = (max: number) => Array.from({ length: Math.floor(max / TICK_STEP) }, (_, i) => (i + 1) * TICK_STEP);

/** `onSelect` : version du détail, où un appui sur une colonne choisit le match. */
export function SeasonChart({ matches, threshold, minHeight, detailed = false, selectedId, onSelect }: {
  matches: MatchRow[];
  threshold: number;
  minHeight: number;
  detailed?: boolean;
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const c = useTheme().theme.colors;
  const split = useSplit();
  const resultColor = useResultColors();
  const maxFor = Math.max(1, ...matches.map((m) => m.scored));
  const maxAgainst = Math.max(threshold, 1, ...matches.map((m) => m.conceded));

  const segments = (goals: GoalSplit) => split.filter(({ key }) => goals[key] > 0).map(({ key, color, ink }) => (
    <View key={key} style={[styles.segment, { flexGrow: goals[key], backgroundColor: color }]}>
      {detailed && <Text variant="caption" weight="700" color={ink} numeric style={styles.segmentText}>{goals[key]}</Text>}
    </View>
  ));

  const tick = (value: number, max: number, side: 'top' | 'bottom') => (
    <View key={value} style={[styles.tick, { [side]: `${(value / max) * 100}%` }]}>
      <Text variant="caption" tone="secondary" numeric style={styles.tickText}>{value}</Text>
      <View style={[styles.tickLine, { backgroundColor: c.chartGrid }]} />
    </View>
  );
  const sideLabel = (text: string) => (
    <View style={styles.side}><Text variant="caption" tone="secondary" numberOfLines={1} style={styles.sideText}>{text}</Text></View>
  );

  return (
    <View style={[styles.chart, { minHeight }]}>
      {/* Échelle : mêmes hauteurs et mêmes marges que les colonnes. */}
      <View style={styles.scale} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.up, { flexGrow: maxFor }]}>
          <View style={styles.flex}>{sideLabel('Marqués')}{ticksUpTo(maxFor).map((v) => tick(v, maxFor, 'bottom'))}</View>
        </View>
        <View style={[styles.down, { flexGrow: maxAgainst }]}>
          {sideLabel('Encaissés')}
          {[0, ...ticksUpTo(maxAgainst)].map((v) => tick(v, maxAgainst, 'top'))}
        </View>
        <View style={styles.foot} />
      </View>
      {matches.map((m) => {
        const column = (
          <>
            <View style={[styles.up, styles.center, { flexGrow: maxFor }]}>
              <View style={[styles.bar, styles.barUp, { height: `${(m.scored / maxFor) * 100}%` }]}>
                {segments(m.scoredByType)}
                <Text variant="caption" weight="700" numeric style={styles.countUp}>{m.scored}</Text>
              </View>
            </View>
            <View style={[styles.down, styles.center, { flexGrow: maxAgainst }]}>
              <View style={[styles.threshold, { top: `${(threshold / maxAgainst) * 100}%`, backgroundColor: c.text.tertiary }]} />
              <View style={[styles.bar, { height: `${(m.conceded / maxAgainst) * 100}%` }]}>
                {segments(m.concededByType)}
                <Text variant="caption" weight="700" numeric style={styles.countDown}>{m.conceded}</Text>
              </View>
            </View>
            <View style={styles.foot}>
              <Text variant="caption" weight="800" color={resultColor[m.result]}>{RESULT_LETTER[m.result]}</Text>
            </View>
          </>
        );
        if (!onSelect) return <View key={m.id} style={styles.column}>{column}</View>;
        const active = m.id === selectedId;
        return (
          <Pressable
            key={m.id}
            onPress={() => { haptics.select(); onSelect(m.id); }}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${m.title}, ${shortDate(m.date)}, ${m.scored} à ${m.conceded}`}
            style={[styles.column, active && { backgroundColor: c.accent.subtle }]}
          >
            {column}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  chart: { flexGrow: 1, flexDirection: 'row', gap: 2, paddingLeft: 36 },
  scale: { position: 'absolute', top: 0, bottom: 0, left: 16, right: 0 },
  up: { flexBasis: 0, flexShrink: 1, paddingTop: 16, justifyContent: 'flex-end' },
  down: { flexBasis: 0, flexShrink: 1, marginTop: 2 },
  center: { width: '100%', alignItems: 'center' },
  foot: { height: 34, justifyContent: 'flex-end', alignItems: 'center' },

  tick: { position: 'absolute', left: 0, right: 0, height: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  tickText: { width: 16, textAlign: 'right', fontSize: 11 },
  tickLine: { flex: 1, height: 1 },
  side: { position: 'absolute', top: 0, bottom: 0, left: -16, width: 16, alignItems: 'center', justifyContent: 'center' },
  sideText: { width: 80, textAlign: 'center', fontSize: 11, transform: [{ rotate: '-90deg' }] },

  column: { flex: 1, minWidth: 0, borderRadius: 6 },
  bar: { width: '100%', maxWidth: 28, gap: 1 },
  barUp: { flexDirection: 'column-reverse' },
  segment: { flexBasis: 0, flexShrink: 1, width: '100%', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  // Hors flux : sinon le chiffre impose sa hauteur au segment et fausse l'échelle de la colonne.
  segmentText: { position: 'absolute', fontSize: 11, lineHeight: 12 },
  countUp: { position: 'absolute', bottom: '100%', left: -6, right: -6, textAlign: 'center' },
  countDown: { position: 'absolute', top: '100%', left: -6, right: -6, textAlign: 'center' },
  threshold: { position: 'absolute', left: -1, right: -1, height: 1, opacity: 0.6 },
});
