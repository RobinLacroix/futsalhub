/** Toutes les séances du club : retrouver, réutiliser, ranger. */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import type { SessionUse } from '../../hooks/useSessionsBoard';
import type { TrainingSessionRecord } from '../../lib/services/sessionsService';
import { TRAINING_THEMES, sessionMinutes } from '../../lib/sessionPlan';
import { Muted } from '../dashboard/bricks';
import { FilterChip } from '../tactics/FilterChip';
import { IconButton, Input, Sheet, Text } from '../ui';
import { BlocksBar, norm } from './sessionUi';

const day = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

export const usageLabel = (use: SessionUse | undefined) =>
  !use ? 'Jamais utilisée' : use.next ? `Prévue le ${day(use.next)}` : use.last ? `${use.count} fois, dernière le ${day(use.last)}` : 'Jamais utilisée';

export function SessionLibrarySheet({ visible, sessions, usageBySession, canEdit, onClose, onOpen, onReuse, onToggleModel, onDelete }: {
  visible: boolean;
  sessions: TrainingSessionRecord[];
  usageBySession: Map<string, SessionUse>;
  canEdit: boolean;
  onClose: () => void;
  onOpen: (s: TrainingSessionRecord) => void;
  onReuse: (s: TrainingSessionRecord) => void;
  onToggleModel: (s: TrainingSessionRecord) => void;
  onDelete: (s: TrainingSessionRecord) => void;
}) {
  const c = useTheme().theme.colors;
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState<string | null>(null);
  const [modelsOnly, setModelsOnly] = useState(false);

  const shown = useMemo(() => {
    const q = norm(search);
    const when = (s: TrainingSessionRecord) => {
      const use = usageBySession.get(s.id);
      return (use?.next ?? use?.last ?? new Date(s.updated_at)).getTime();
    };
    return sessions
      .filter((s) => (!theme || s.meta.theme === theme) && (!modelsOnly || s.meta.modele))
      .filter((s) => !q || [s.name, s.meta.principe, s.meta.moyen, s.meta.theme, s.meta.objectif].some((v) => norm(v ?? '').includes(q)))
      .sort((a, b) => when(b) - when(a));
  }, [sessions, usageBySession, search, theme, modelsOnly]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Toutes les séances" maxHeight="90%">
      <Input label="Rechercher" value={search} onChangeText={setSearch} placeholder="Nom, principe, moyen" autoCorrect={false} />
      <View style={styles.chips}>
        <FilterChip label="Modèles" active={modelsOnly} onPress={() => setModelsOnly((v) => !v)} />
        {TRAINING_THEMES.map((t) => <FilterChip key={t} label={t} active={theme === t} onPress={() => setTheme(theme === t ? null : t)} />)}
      </View>
      {shown.length === 0 && <Muted>{sessions.length === 0 ? 'Aucune séance enregistrée.' : 'Aucune séance ne correspond.'}</Muted>}
      {shown.map((s) => (
        <View key={s.id} style={[styles.row, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }]}>
          <Pressable onPress={() => onOpen(s)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${s.name || 'la séance sans titre'}`} style={({ pressed }) => [styles.main, pressed && { opacity: 0.5 }]}>
            <Text variant="callout" weight="700" numberOfLines={2}>{s.name || 'Sans titre'}</Text>
            <BlocksBar blocks={s.blocks} />
            <Muted>{[`${sessionMinutes(s.blocks)} min`, s.meta.theme, usageLabel(usageBySession.get(s.id)).toLowerCase()].filter(Boolean).join(', ')}</Muted>
          </Pressable>
          {canEdit && (
            <View style={styles.actions}>
              <IconButton icon={s.meta.modele ? 'star' : 'star-outline'} label={s.meta.modele ? `Retirer ${s.name} des modèles` : `Garder ${s.name} comme modèle`} variant={s.meta.modele ? 'accent' : 'plain'} onPress={() => onToggleModel(s)} />
              <IconButton icon="copy-outline" label={`Réutiliser ${s.name}`} onPress={() => onReuse(s)} />
              <IconButton icon="trash-outline" label={`Supprimer ${s.name}`} onPress={() => onDelete(s)} />
            </View>
          )}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingLeft: 12, paddingRight: 6, paddingVertical: 8 },
  main: { flex: 1, minWidth: 0, gap: 5 },
  actions: { flexDirection: 'row', gap: 6 },
});
