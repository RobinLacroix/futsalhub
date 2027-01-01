/** Briques de tableau de bord communes à l'Accueil, l'Effectif, la Performance et l'Analyse. */

import React, { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { fmPalette } from '../players/fmPalette';
import { Text } from '../ui';

/** Place disponible, barre latérale déduite : téléphone, tablette en portrait, en paysage. */
export type LayoutSize = 'phone' | 'medium' | 'wide';
export const layoutSize = (width: number): LayoutSize => (width >= 860 ? 'wide' : width >= 560 ? 'medium' : 'phone');

/** Mise en page d'après la largeur réelle : une tablette en écran partagé reçoit la version téléphone. `null` avant la mesure. */
export function useLayoutSize() {
  const [width, setWidth] = useState(0);
  return {
    size: width === 0 ? null : layoutSize(width),
    onLayout: (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width),
  };
}

export const Muted = ({ children, style, numberOfLines }: { children: React.ReactNode; style?: React.ComponentProps<typeof Text>['style']; numberOfLines?: number }) => (
  <Text variant="caption" tone="secondary" style={style} numberOfLines={numberOfLines}>{children}</Text>
);

/** Brique : un seul bouton qui ouvre le détail. */
export function Brick({ title, hint, summary, highlight = false, accessibilityHint = 'Ouvre le détail', onPress, style, children }: {
  title: string;
  hint?: React.ReactNode;
  /** Contenu lu par un lecteur d'écran, la brique étant un seul bouton. */
  summary: string;
  /** Quelque chose demande une action : bordure d'alerte. */
  highlight?: boolean;
  accessibilityHint?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={() => { haptics.tapLight(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${summary}`}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.brick,
        { backgroundColor: pressed ? c.bg.sunken : c.bg.surface, borderColor: pressed ? c.accent.border : highlight ? c.warning.default : c.border.subtle },
        style,
      ]}
    >
      <View style={styles.head}>
        <Text variant="callout" weight="700" numberOfLines={1} style={styles.shrink}>{title}</Text>
        <View style={styles.hint}>{typeof hint === 'string' ? <Muted>{hint}</Muted> : hint}</View>
        <Ionicons name="chevron-forward" size={14} color={c.text.tertiary} />
      </View>
      {children}
    </Pressable>
  );
}

/** Même cadre, sans être un bouton : pour un bloc qui porte ses propres actions. */
export function Block({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  return <View style={[styles.brick, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }, style]}>{children}</View>;
}

export function Figure({ value, label, color, style }: { value: string; label: string; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} accessible accessibilityLabel={`${label} : ${value}`}>
      <Text variant="title" color={color} numeric>{value}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}

/** Nom à gauche, valeur à droite, précision facultative dessous. */
export function Line({ name, value, valueColor, note, noteColor }: { name: string; value: string; valueColor?: string; note?: string; noteColor?: string }) {
  return (
    <View>
      <View style={styles.line}>
        <Text variant="callout" weight={note ? '600' : undefined} numberOfLines={1} style={styles.flex}>{name}</Text>
        <Text variant="callout" weight="700" color={valueColor} numeric>{value}</Text>
      </View>
      {note !== undefined && <Text variant="caption" tone="secondary" color={noteColor} numberOfLines={1}>{note}</Text>}
    </View>
  );
}

/** Barre segmentée, décorative : les nombres sont écrits à côté. */
export function ShareBar({ parts }: { parts: { key: string; value: number; color: string }[] }) {
  return (
    <View style={styles.shareBar}>
      {parts.filter((p) => p.value > 0).map((p) => <View key={p.key} style={{ flex: p.value, backgroundColor: p.color, borderRadius: 2 }} />)}
    </View>
  );
}

/** Couleurs posées sur le bandeau de marque. */
export function useBandColors() {
  const { theme } = useTheme();
  return fmPalette(theme.colors, theme.scheme);
}

/** Bandeau de marque en tête de tableau de bord. */
export function BandFrame({ size, children }: { size: LayoutSize; children: React.ReactNode }) {
  const bp = useBandColors();
  return <View style={[styles.band, size !== 'phone' && styles.bandWide, { backgroundColor: bp.brand }]}>{children}</View>;
}

export function BandFigure({ value, label, color }: { value: string; label: string; color?: string }) {
  const bp = useBandColors();
  return (
    <View style={styles.bandFigure} accessible accessibilityLabel={`${label} : ${value}`}>
      <Text variant="title" color={color ?? bp.onBrand} numeric>{value}</Text>
      <Text variant="caption" color={BAND_MUTED} numberOfLines={1}>{label}</Text>
    </View>
  );
}
export const BAND_MUTED = 'rgba(255,255,255,0.75)';

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  brick: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 6, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hint: { flexGrow: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  shareBar: { flexDirection: 'row', height: 8, gap: 2, marginVertical: 2 },
  band: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  bandWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 24 },
  bandFigure: { alignItems: 'center' },
});
