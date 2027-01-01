/** Le déroulé : chaque bloc prend une hauteur proportionnelle à sa durée. */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { isBlockEmpty } from '../../lib/sessionPlan';
import type { SessionBlock } from '../../lib/services/sessionsService';
import type { TrainingProcedureRecord } from '../../lib/services/trainingProceduresService';
import { blockMeta } from '../../lib/tactics/sessionBlocks';
import { Muted } from '../dashboard/bricks';
import { Text } from '../ui';

const MIN_HEIGHT = 46;

export function BlockLane({ blocks, procedureById, selectedId, onSelect, onAdd }: {
  blocks: SessionBlock[];
  procedureById: Map<string, TrainingProcedureRecord>;
  /** `null` sur téléphone : toucher un bloc ouvre son panneau. */
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.lane} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
        {blocks.length === 0 && <Muted>Ajoute un premier bloc.</Muted>}
        {blocks.map((b) => {
          const meta = blockMeta(b.type);
          const procedure = b.procedureId ? procedureById.get(b.procedureId) : undefined;
          const active = b.id === selectedId;
          const content = procedure?.title || (b.procedureId ? 'Procédé archivé' : b.intentionPedagogique.trim() || (b.type === 'MatchLibre' ? 'Jeu libre' : 'Choisir un procédé'));
          return (
            <Pressable
              key={b.id} onPress={() => onSelect(b.id)}
              accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${meta.label}, ${b.duration} minutes, ${content}`}
              style={({ pressed }) => [
                styles.block,
                { flexGrow: Math.max(b.duration, 1), borderColor: active ? c.accent.default : c.border.subtle, backgroundColor: active || pressed ? c.accent.subtle : c.bg.surface },
              ]}
            >
              <View style={[styles.stripe, { backgroundColor: meta.color }]} />
              <Text variant="headline" numeric style={styles.minutes}>{b.duration}&#39;</Text>
              <View style={styles.text}>
                <Muted numberOfLines={1}>{meta.label}{meta.isCore ? ', cœur de séance' : ''}</Muted>
                <Text variant="callout" weight="700" tone={isBlockEmpty(b) ? 'warning' : 'primary'} numberOfLines={1}>{content}</Text>
              </View>
              {selectedId === null && <Ionicons name="chevron-forward" size={14} color={c.text.tertiary} style={styles.chevron} />}
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable onPress={onAdd} accessibilityRole="button" style={({ pressed }) => [styles.add, { borderColor: c.border.strong }, pressed && { opacity: 0.5 }]}>
        <Ionicons name="add" size={16} color={c.text.secondary} />
        <Text variant="callout" weight="600" tone="secondary">Ajouter un bloc</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, gap: 6 },
  scroll: { flex: 1 },
  lane: { flexGrow: 1, gap: 5 },
  block: { flexBasis: MIN_HEIGHT, minHeight: MIN_HEIGHT, maxHeight: 130, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  stripe: { width: 4, alignSelf: 'stretch' },
  minutes: { width: 44, textAlign: 'center' },
  text: { flex: 1, minWidth: 0, paddingRight: 8 },
  chevron: { marginRight: 10 },
  add: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderRadius: 8 },
});
