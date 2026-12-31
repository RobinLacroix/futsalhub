/**
 * Passage d'une fiche joueur à l'autre, dans l'ordre de l'effectif tel qu'il
 * était affiché. Miroir de app/webapp/components/PlayerSwitcher.tsx côté web.
 *
 * L'effectif passe sa liste dans le paramètre de route `order`. Une fiche
 * ouverte autrement (`PlayerLink`, notification) n'en a pas : pas de flèches.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { useIsTablet } from '../../hooks/useIsTablet';
import { haptics } from '../../lib/design/haptics';
import { SkeletonList, Text } from '../ui';
import { fmPalette } from './fmPalette';
import type { Player } from '../../types';

type OrderEntry = { id: string; first: string; last: string };

/** Valeur du paramètre `order` pour la liste affichée. */
export function encodePlayerOrder(players: Player[]): string {
  return JSON.stringify(players.map((p) => ({ id: p.id, first: p.first_name, last: p.last_name })));
}

export interface PlayerSwitch {
  current: OrderEntry;
  previous?: OrderEntry;
  next?: OrderEntry;
}

/** Voisins du joueur dans la liste d'origine, ou null s'il n'y en a pas. */
export function playerSwitchFrom(order: string | undefined, playerId: string): PlayerSwitch | null {
  if (!order) return null;
  try {
    const list = JSON.parse(order) as OrderEntry[];
    const index = list.findIndex((p) => p.id === playerId);
    if (index < 0 || list.length < 2) return null;
    return { current: list[index], previous: list[index - 1], next: list[index + 1] };
  } catch {
    return null;
  }
}

export interface PlayerSwitcherProps {
  playerSwitch: PlayerSwitch;
  onSelect: (playerId: string) => void;
}

/** Les deux flèches, posées sur le bandeau de marque de la fiche. */
export function PlayerSwitcher({ playerSwitch, onSelect }: PlayerSwitcherProps) {
  return (
    <View style={styles.arrows}>
      <Arrow icon="chevron-back" label="Joueur précédent" player={playerSwitch.previous} onSelect={onSelect} />
      <Arrow icon="chevron-forward" label="Joueur suivant" player={playerSwitch.next} onSelect={onSelect} />
    </View>
  );
}

function Arrow({ icon, label, player, onSelect }: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  player?: OrderEntry;
  onSelect: (playerId: string) => void;
}) {
  const { theme } = useTheme();
  const p = fmPalette(theme.colors, theme.scheme);
  return (
    <Pressable
      onPress={() => {
        if (!player) return;
        haptics.tapLight();
        onSelect(player.id);
      }}
      disabled={!player}
      accessibilityRole="button"
      accessibilityLabel={player ? `${label} : ${player.first} ${player.last}` : label}
      accessibilityState={{ disabled: !player }}
      // Dessin discret, zone tactile large : elle déborde vers l'extérieur de la paire.
      hitSlop={icon === 'chevron-back' ? { top: 10, bottom: 10, left: 14 } : { top: 10, bottom: 10, right: 14 }}
      style={({ pressed }) => [
        styles.arrow,
        !player && { opacity: 0.3 },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Ionicons name={icon} size={15} color={p.onBrandMuted} />
    </Pressable>
  );
}

/** Retour, posé au début du bandeau (la fiche n'a pas de header natif). */
export function BandBack({ onPress }: { onPress: () => void }) {
  const { theme } = useTheme();
  const p = fmPalette(theme.colors, theme.scheme);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Retour"
      hitSlop={{ top: 8, bottom: 8, left: 14, right: 4 }}
      style={({ pressed }) => [styles.back, { backgroundColor: p.onBrandFill }, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name="chevron-back" size={20} color={p.onBrand} />
    </Pressable>
  );
}

/**
 * Chargement entre deux joueurs : le bandeau et ses flèches restent en place,
 * avec le nom du nouveau joueur. On enchaîne sans attendre les données.
 */
export function PlayerSwitchLoading({ playerSwitch, onSelect, onBack }: PlayerSwitcherProps & {
  onBack: () => void;
}) {
  const { theme } = useTheme();
  const phone = !useIsTablet();
  const p = useMemo(() => fmPalette(theme.colors, theme.scheme), [theme]);
  return (
    <>
      <View style={[styles.band, phone && styles.bandPhone, { backgroundColor: p.brand }]}>
        <BandBack onPress={onBack} />
        <View style={[styles.ring, phone && styles.ringPhone, { borderColor: p.onBrandBorder, backgroundColor: p.onBrandFill }]} />
        <PlayerSwitcher playerSwitch={playerSwitch} onSelect={onSelect} />
        <View style={styles.identity}>
          <Text variant={phone ? 'title' : 'display'} color={p.onBrand} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {`${playerSwitch.current.first} `}{playerSwitch.current.last.toUpperCase()}
          </Text>
          <View style={styles.tagSpace} />
        </View>
      </View>
      <SkeletonList />
    </>
  );
}

/** Même hauteur de bandeau pendant le chargement et après. */
export const BAND_TIGHT_HEIGHT = 94;
/** Téléphone : nom, chiffres, filtres. */
const BAND_PHONE_HEIGHT = 152;

const styles = StyleSheet.create({
  arrows: { flexDirection: 'row', marginHorizontal: -6 },
  arrow: {
    width: 24,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Mêmes cotes que le bandeau de PlayerDetailView : les flèches ne bougent pas.
  band: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 8, minHeight: BAND_TIGHT_HEIGHT },
  bandPhone: { gap: 10, minHeight: BAND_PHONE_HEIGHT, paddingBottom: BAND_PHONE_HEIGHT - 58 },
  ringPhone: { width: 36, height: 36, borderRadius: 18 },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2 },
  identity: { flex: 1, gap: 1 },
  tagSpace: { height: 27 },
});
