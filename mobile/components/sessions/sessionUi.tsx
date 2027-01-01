/** Petites pièces communes au menu Séances et à la création. */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import type { SessionBlock, TrainingSessionRecord } from '../../lib/services/sessionsService';
import { isBlockEmpty, isTrainingOver } from '../../lib/sessionPlan';
import { blockMeta } from '../../lib/tactics/sessionBlocks';
import type { Training } from '../../types';
import { IconButton, Text } from '../ui';

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
/** `toLocaleString` ne groupe pas les milliers partout sur mobile. */
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u202f');

/** Ce qu'on veut ouvrir dans l'écran de création. */
export interface EditorTarget { sessionId?: string | null; entrainement?: string; date?: string; theme?: string; modele?: string }

/**
 * Lien vers la création. `ouverture` change à chaque fois : l'écran reste monté dans les onglets,
 * c'est ce qui le fait repartir de données fraîches au lieu de la séance précédente.
 */
export const editorRoute = ({ sessionId, entrainement = '', date = '', theme = '', modele = '' }: EditorTarget) => ({
  pathname: '/(tabs)/sessions/[sessionId]',
  params: { sessionId: sessionId || 'new', entrainement, date, theme, modele, ouverture: String(Date.now()) },
}) as never;

/** La séance en une ligne : un segment par bloc, pâle tant que le bloc est à préparer. */
export function BlocksBar({ blocks }: { blocks: SessionBlock[] }) {
  return (
    <View style={styles.bar} accessible={false}>
      {blocks.filter((b) => b.duration > 0).map((b) => (
        <View key={b.id} style={{ flex: b.duration, backgroundColor: blockMeta(b.type).color, opacity: isBlockEmpty(b) ? 0.3 : 1 }} />
      ))}
    </View>
  );
}

/** État de préparation d'un entraînement, en mots. */
export function preparation(t: Training, session: TrainingSessionRecord | undefined): { ready: boolean; label: string } {
  if (!session || session.blocks.length === 0) return { ready: false, label: 'Sans contenu' };
  const empty = session.blocks.filter(isBlockEmpty).length;
  if (empty > 0) return { ready: false, label: `${plural(empty, 'bloc')} à remplir` };
  return { ready: true, label: isTrainingOver(t) ? 'Réalisée' : 'Prête' };
}

/** Un nombre entre deux boutons. */
export function Stepper({ label, value, unit, onLess, onMore, lessDisabled, moreDisabled }: {
  label: string; value: string; unit?: string; onLess: () => void; onMore: () => void; lessDisabled?: boolean; moreDisabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <IconButton icon="remove" label={`${label}, moins`} variant="surface" disabled={lessDisabled} onPress={onLess} />
      <View style={styles.stepperValue} accessible accessibilityLabel={`${label} : ${value} ${unit ?? ''}`}>
        <Text variant="headline" numeric>{value}</Text>
        {unit && <Text variant="caption" tone="secondary">{unit}</Text>}
      </View>
      <IconButton icon="add" label={`${label}, plus`} variant="surface" disabled={moreDisabled} onPress={onMore} />
    </View>
  );
}

/** Lien d'action discret, avec une vraie zone tactile. */
export function TextLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }} style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.5 : 1 })}>
      <Text variant="callout" weight="600" tone="accent">{label}</Text>
    </Pressable>
  );
}

/** Message au-dessus du contenu, bordé de la couleur de ce qu'il signale. */
export function Notice({ tone, children }: { tone: 'accent' | 'warning' | 'negative'; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  return <View style={[styles.notice, { backgroundColor: c.bg.surface, borderColor: c[tone].default }]}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 6, gap: 1, borderRadius: 2, overflow: 'hidden' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperValue: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, minWidth: 64 },
  notice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
