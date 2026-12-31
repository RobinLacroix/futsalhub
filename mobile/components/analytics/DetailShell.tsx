/**
 * Barre des sections de détail : retour au tableau de bord à gauche, toujours
 * visible, puis les sections, qui défilent si la place manque.
 */

import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Text } from '../ui';
import { DETAIL_NAV_LABELS, type DetailKey, type LayoutSize } from './dashboardUi';

export function SectionBar({ keys, detail, size, onSelect, onBack }: {
  keys: readonly DetailKey[]; detail: DetailKey; size: LayoutSize; onSelect: (key: DetailKey) => void; onBack: () => void;
}) {
  const c = useTheme().theme.colors;
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef<Partial<Record<DetailKey, number>>>({});

  // La section ouverte reste visible dans la barre, avec un bout de la précédente.
  const reveal = (animated: boolean) => {
    const x = offsets.current[detail];
    if (x !== undefined) scroll.current?.scrollTo({ x: Math.max(0, x - 60), animated });
  };
  useEffect(() => { reveal(true); }, [detail]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.wrap, { backgroundColor: c.bg.canvas }]}>
      <View style={[styles.bar, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }]}>
        <Pressable
          onPress={() => { haptics.select(); onBack(); }}
          accessibilityRole="button"
          accessibilityLabel="Retour au tableau de bord"
          style={({ pressed }) => [styles.back, { borderRightColor: c.border.subtle }, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="arrow-back" size={18} color={c.accent.default} />
          {size !== 'phone' && <Text variant="callout" weight="700" tone="accent">Tableau de bord</Text>}
        </Pressable>
        <ScrollView
          ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}
          accessibilityRole="tablist"
        >
          {keys.map((key) => {
            const active = key === detail;
            return (
              <Pressable
                key={key}
                onLayout={(e) => {
                  offsets.current[key] = e.nativeEvent.layout.x;
                  // Mesuré après l'ouverture : c'est ici que la position devient connue.
                  if (active) requestAnimationFrame(() => reveal(false));
                }}
                onPress={() => { if (!active) { haptics.select(); onSelect(key); } }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.item, active && { backgroundColor: c.accent.subtle }]}
              >
                <Text variant="callout" weight={active ? '700' : '500'} tone={active ? 'accent' : 'secondary'}>{DETAIL_NAV_LABELS[key]}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  back: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRightWidth: 1 },
  items: { alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  item: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 8 },
});
