/** Bibliothèque de procédés : ceux qui conviennent au bloc choisi d'abord, puis ceux du thème de la séance. */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { SUGGESTED_TYPES, procedureTheme } from '../../lib/sessionPlan';
import type { SessionBlockType } from '../../lib/services/sessionsService';
import type { TrainingProcedureRecord } from '../../lib/services/trainingProceduresService';
import { blockMeta } from '../../lib/tactics/sessionBlocks';
import { Muted } from '../dashboard/bricks';
import { FilterChip } from '../tactics/FilterChip';
import { IconButton, Text } from '../ui';
import { norm } from './sessionUi';

export function ProcedureShelf({ procedures, blockType, selectedId, theme, lastUse, renderList, onPick, onDetails }: {
  procedures: TrainingProcedureRecord[];
  blockType: SessionBlockType | null;
  selectedId: string | null;
  theme: string | null;
  lastUse: Map<string, Date>;
  /** Cadre de la liste : elle défile seule sur tablette, avec son panneau sur téléphone. */
  renderList?: (list: React.ReactNode) => React.ReactNode;
  onPick: (id: string) => void;
  onDetails: (p: TrainingProcedureRecord) => void;
}) {
  const c = useTheme().theme.colors;
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const query = norm(search);

  const visible = useMemo(() => {
    // Une recherche porte sur toute la bibliothèque, quel que soit le bloc.
    const list = procedures.filter((p) => {
      if (query) return [p.title, p.theme, p.type, ...(p.principes ?? [])].some((v) => norm(v ?? '').includes(query));
      return all || !blockType || SUGGESTED_TYPES[blockType].includes(p.type);
    });
    const onTheme = (p: TrainingProcedureRecord) => (theme && procedureTheme(p) === theme ? 0 : 1);
    return list.sort((a, b) => onTheme(a) - onTheme(b) || a.title.localeCompare(b.title));
  }, [procedures, query, all, blockType, theme]);

  const list = (
    <View style={styles.list}>
      {visible.length === 0 && <Muted>{query ? 'Aucun procédé ne correspond.' : 'Aucun procédé de ce format. Affiche « Tous ».'}</Muted>}
      {visible.map((p) => {
        const used = lastUse.get(p.id);
        const active = p.id === selectedId;
        const facts = [procedureTheme(p), p.min_players ? `${p.min_players} j. min` : null, p.intensite?.toLowerCase()].filter(Boolean).join(', ');
        const year = used && used.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined;
        const last = used ? `Fait le ${used.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year })}` : 'Pas encore utilisé';
        return (
          <View key={p.id} style={[styles.item, { borderColor: active ? c.accent.default : c.border.subtle, backgroundColor: active ? c.accent.subtle : c.bg.surface }]}>
            <Pressable
              onPress={() => onPick(p.id)} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${p.title}. ${facts}. ${last}`}
              style={({ pressed }) => [styles.pick, pressed && { opacity: 0.5 }]}
            >
              <Text variant="callout" weight="600" numberOfLines={2}>{p.title || 'Sans titre'}</Text>
              <Muted>{facts}</Muted>
              <Muted>{last}</Muted>
            </Pressable>
            <IconButton icon="information-circle-outline" label={`Fiche de ${p.title}`} onPress={() => onDetails(p)} />
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.root, renderList && styles.flex]}>
      <View style={[styles.search, { backgroundColor: c.bg.surface, borderColor: c.border.strong }]}>
        <Ionicons name="search" size={15} color={c.text.secondary} />
        <TextInput
          value={search} onChangeText={setSearch} placeholder="Nom, thème, principe" placeholderTextColor={c.text.tertiary} accessibilityLabel="Rechercher un procédé"
          autoCorrect={false} clearButtonMode="while-editing" style={[styles.input, { color: c.text.primary }]}
        />
      </View>
      {!query && blockType && (
        <View style={styles.chips}>
          <FilterChip label={`Pour ${blockMeta(blockType).shortLabel.toLowerCase()}`} active={!all} onPress={() => setAll(false)} />
          <FilterChip label={`Tous (${procedures.length})`} active={all} onPress={() => setAll(true)} />
        </View>
      )}
      {renderList ? renderList(list) : list}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  root: { gap: 8 },
  search: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10 },
  input: { flex: 1, fontSize: 16, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  list: { gap: 5 },
  item: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, paddingRight: 4 },
  pick: { flex: 1, minWidth: 0, paddingLeft: 10, paddingVertical: 7, gap: 1 },
});
