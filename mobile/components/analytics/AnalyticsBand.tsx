/** Bandeau de l'Analyse : équipe, forme, chiffres clés et filtres. Espaces coach et joueur. */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { fmPalette } from '../players/fmPalette';
import { Text } from '../ui';
import { decimal, type LayoutSize } from './dashboardUi';
import { COMPETITION_FILTERS, LOCATION_FILTERS } from './useTeamSelection';

export function Band({ name, stats, size, filtersOnly, filterComp, onComp, filterLoc, onLoc }: {
  name: string;
  stats: { played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number; form: ('W' | 'D' | 'L')[] };
  size: LayoutSize; filtersOnly: boolean;
  filterComp: string; onComp: (v: string) => void; filterLoc: string; onLoc: (v: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bp = fmPalette(c, theme.scheme);
  const { played } = stats;
  const average = (goals: number) => (played > 0 ? decimal(goals / played) : '—');
  const headline = [
    { label: 'Matchs', value: String(played) },
    { label: 'V-N-D', value: `${stats.wins}-${stats.draws}-${stats.losses}` },
    { label: 'Victoires', value: played > 0 ? `${Math.round((stats.wins / played) * 100)} %` : '—' },
    { label: size === 'phone' ? 'Pour' : 'Marqués', value: average(stats.goalsFor) },
    { label: size === 'phone' ? 'Contre' : 'Encaissés', value: average(stats.goalsAgainst) },
  ];
  const fill = { W: c.positive.fill, D: c.warning.fill, L: c.negative.fill };
  const letter = { W: 'V', D: 'N', L: 'D' };
  const spoken = { W: 'victoire', D: 'nul', L: 'défaite' };

  const identity = (
    <View style={size === 'wide' ? styles.identity : styles.identityRow}>
      <Text variant="title" color={bp.onBrand} numberOfLines={1} style={styles.shrink}>{name}</Text>
      {stats.form.length > 0 && (
        <View style={styles.form} accessible accessibilityLabel={`Derniers matchs, du plus récent au plus ancien : ${stats.form.map((r) => spoken[r]).join(', ')}`}>
          {stats.form.map((r, i) => (
            <View key={i} style={[styles.formBadge, { backgroundColor: fill[r] }]}>
              <Text variant="caption" weight="700" color={c.text.onFill}>{letter[r]}</Text>
            </View>
          ))}
          {size !== 'phone' && <Text variant="caption" color={bp.onBrandMuted}> récent à gauche</Text>}
        </View>
      )}
    </View>
  );
  const numbers = (
    <View style={[styles.numbers, size === 'wide' && styles.numbersWide]}>
      {headline.map((k) => (
        <View key={k.label} style={styles.number} accessible accessibilityLabel={`${k.label} : ${k.value}`}>
          <Text variant="headline" color={bp.onBrand} numeric>{k.value}</Text>
          <Text variant="caption" color={bp.onBrandMuted} numberOfLines={1}>{k.label}</Text>
        </View>
      ))}
    </View>
  );
  const comp = <BandFilter label="Compétition" options={COMPETITION_FILTERS} active={filterComp} onSelect={onComp} allLabel="Toutes" compact={size === 'phone'} />;
  const loc = <BandFilter label="Lieu" options={LOCATION_FILTERS} active={filterLoc} onSelect={onLoc} allLabel="Tous" compact={size === 'phone'} />;

  return (
    <View style={[styles.band, size === 'phone' && styles.bandPhone, size === 'wide' && styles.bandWide, { backgroundColor: bp.brand }]}>
      {!filtersOnly && identity}
      {!filtersOnly && numbers}
      {size === 'wide' ? <View style={styles.filtersWide}>{comp}{loc}</View> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.filters, size === 'phone' && styles.filtersPhone]}>
          {comp}
          <View style={[styles.filterGap, { backgroundColor: bp.onBrandBorder }]} />
          {loc}
        </ScrollView>
      )}
    </View>
  );
}

const SHORT_FILTERS: Record<string, string> = { Championnat: 'Champ.', Domicile: 'Dom.', Extérieur: 'Ext.' };

/**
 * Filtre posé sur le bandeau de marque. `compact` (téléphone) : pas de bouton
 * « Tous », retoucher le filtre actif l'enlève ; les deux filtres tiennent sur une ligne.
 */
function BandFilter({ label, options, active, onSelect, allLabel, compact }: {
  label: string; options: readonly string[]; active: string; onSelect: (v: string) => void; allLabel: string; compact: boolean;
}) {
  const { theme } = useTheme();
  const bp = fmPalette(theme.colors, theme.scheme);
  return (
    <View style={styles.chips} accessibilityRole={compact ? undefined : 'radiogroup'} accessibilityLabel={`Filtrer par ${label}`}>
      {options.filter((v) => !compact || v !== 'all').map((v) => {
        const isActive = active === v;
        const text = v === 'all' ? allLabel : v;
        return (
          <Pressable
            key={v}
            onPress={() => { haptics.select(); onSelect(compact && isActive ? 'all' : v); }}
            accessibilityRole={compact ? 'button' : 'radio'}
            accessibilityState={compact ? { selected: isActive } : { selected: isActive, checked: isActive }}
            accessibilityLabel={text}
            accessibilityHint={compact && isActive ? 'Toucher pour enlever ce filtre' : undefined}
            hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
            style={({ pressed }) => [styles.chip, { backgroundColor: isActive ? bp.onBrand : bp.onBrandFill, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text variant="caption" weight="600" color={isActive ? bp.brand : bp.onBrand}>{(compact && SHORT_FILTERS[v]) || text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  band: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  bandPhone: { paddingVertical: 10, gap: 8 },
  bandWide: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identity: { gap: 6, flexShrink: 1 },
  identityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  form: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  formBadge: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  numbers: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  numbersWide: { flex: 1, justifyContent: 'space-evenly' },
  number: { alignItems: 'center' },
  filters: { alignItems: 'center', gap: 8 },
  filtersPhone: { flexGrow: 1, justifyContent: 'space-between' },
  filtersWide: { gap: 6 },
  filterGap: { width: 1, height: 20 },
  chips: { flexDirection: 'row', gap: 5 },
  chip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999 },
});
