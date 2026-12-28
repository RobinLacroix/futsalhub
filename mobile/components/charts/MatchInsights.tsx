/**
 * Tableau du jeu à 5.
 *
 * Même composant dans le rapport de match (un match) et dans l'Analyse (une
 * saison). Il reçoit ses couleurs de l'écran hôte, comme `RotationChart`.
 * Les calculs vivent dans `lib/matchInsights.ts`.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { POWER_PLAY_SIDES, computePowerPlay, type MatchEvents } from '../../lib/matchInsights';

export interface InsightColors {
  text: string;
  muted: string;
  line: string;
  surface: string;
  positive: string;
  negative: string;
  accent: string;
}

interface InsightProps {
  /** Une entrée par match. */
  matches: MatchEvents[];
  colors: InsightColors;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// ─── Jeu à 5 ─────────────────────────────────────────────────────────────────

/** `null` si aucun jeu à 5 n'a été saisi. */
export function PowerPlayTable({ matches, colors: c }: InsightProps) {
  const rows = useMemo(
    () =>
      POWER_PLAY_SIDES.map((side) => ({ side, ...computePowerPlay(matches, side) })).filter(
        (r) => r.periods > 0
      ),
    [matches]
  );
  if (rows.length === 0) return null;
  return (
    <View>
      <View style={[styles.row, { borderColor: c.line }]}>
        <Text style={[styles.head, styles.flex, { color: c.muted }]}>Gardien volant</Text>
        {['Temps', 'Buts +', 'Buts -'].map((h) => (
          <Text key={h} style={[styles.head, styles.gap, { color: c.muted }]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.side} style={[styles.row, { borderColor: c.line }]}>
          <View style={styles.flex}>
            <Text style={[styles.name, { color: c.text }]}>
              {r.side === 'us' ? 'Le nôtre' : "Celui de l'adversaire"}
            </Text>
            <Text style={[styles.small, { color: c.muted }]}>
              {r.side === 'us' ? 'Attaque' : 'Défense'} · {r.periods} fois
            </Text>
          </View>
          <Text style={[styles.cell, styles.gap, { color: c.text }]}>{clock(r.seconds)}</Text>
          <Text style={[styles.cell, styles.gap, { color: c.positive }]}>{r.goalsFor}</Text>
          <Text style={[styles.cell, styles.gap, { color: c.negative }]}>{r.goalsAgainst}</Text>
        </View>
      ))}
    </View>
  );
}

export const hasPowerPlay = (matches: MatchEvents[]) =>
  matches.some((m) => m.some((e) => e.event_type.includes('power_play_start')));

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  head: { fontSize: 12, fontWeight: '600' },
  name: { flex: 1, fontSize: 14, fontWeight: '600' },
  gap: { width: 52, textAlign: 'right' },
  cell: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  small: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
