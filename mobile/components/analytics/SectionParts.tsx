/** En-tête de section, bilan et filtres : la vue « Analyse équipe » de l'espace joueur. */

import React from 'react';
import { Pressable, View } from 'react-native';
import { makeStyles, useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Text } from '../ui';

export const LOCATION_FILTERS = ['all', 'Domicile', 'Extérieur'] as const;
export const COMPETITION_FILTERS = ['all', 'Championnat', 'Coupe', 'Amical'] as const;

export function SectionHeader({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'warning' }) {
  const s = useStyles();
  const { theme } = useTheme();
  return (
    <View style={s.secHeader} accessibilityRole="header">
      <View
        style={[
          s.secAccent,
          { backgroundColor: tone === 'warning' ? theme.colors.warning.default : theme.colors.accent.default },
        ]}
      />
      {/* Était en capitales espacées à 10 px. L'échelle typographique proscrit
          les deux : la casse normale se lit plus vite, et 12 px est le plancher. */}
      <Text variant="caption" tone="secondary" weight="700">
        {label}
      </Text>
    </View>
  );
}

export function RecordPill({
  value, label, color, labelColor,
}: {
  value: number; label: string; color: string; labelColor: string;
}) {
  const s = useStyles();
  return (
    <View style={s.recPill} accessibilityLabel={`${value} ${label}`}>
      <Text variant="display" color={color} numeric>
        {value}
      </Text>
      <Text variant="caption" color={labelColor}>
        {label}
      </Text>
    </View>
  );
}

export function FilterRow({
  label, options, active, onSelect, allLabel,
}: {
  label: string; options: string[]; active: string;
  onSelect: (v: string) => void; allLabel: string;
}) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={s.filterRow} accessibilityRole="radiogroup" accessibilityLabel={`Filtrer par ${label}`}>
      <Text variant="caption" tone="tertiary" weight="600" style={s.filterTitle}>
        {label}
      </Text>
      <View style={s.filterChips}>
        {options.map(v => {
          const isActive = active === v;
          const chipLabel = v === 'all' ? allLabel : v;
          return (
            <Pressable
              key={v}
              onPress={() => { haptics.select(); onSelect(v); }}
              accessibilityRole="radio"
              accessibilityState={{ selected: isActive, checked: isActive }}
              accessibilityLabel={chipLabel}
              style={({ pressed }) => [
                s.fChip,
                {
                  backgroundColor: isActive ? c.accent.subtle : c.bg.sunken,
                  borderColor: isActive ? c.accent.default : c.border.subtle,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text variant="caption" tone={isActive ? 'accent' : 'secondary'} weight="600">
                {chipLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  recPill: { alignItems: 'center', gap: 1 },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    paddingHorizontal: t.space.lg,
    paddingTop: t.space.lg,
    paddingBottom: t.space.md,
  },
  secAccent: { width: 3, height: 14, borderRadius: 2 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: t.space.md },
  filterTitle: { minWidth: 76 },
  filterChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, flex: 1 },
  fChip: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: t.space.md,
    paddingVertical: t.space.xs,
    borderRadius: t.radius.sm,
    borderWidth: 1,
  },
}));
