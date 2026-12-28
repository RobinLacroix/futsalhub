/**
 * PlayerLink : le nom d'un joueur mène à sa fiche. Miroir de
 * app/webapp/components/PlayerLink.tsx côté web.
 *
 * La fiche s'ouvre sur `/player/[playerId]`, une route de la pile racine, et non
 * dans l'onglet Effectif : le retour (bouton ou balayage) ramène alors à l'écran
 * d'origine tel qu'il était, saisie en cours comprise.
 *
 * Rend une simple vue, jamais un lien mort, quand il n'y a pas d'identifiant ou
 * dans l'espace joueur : la RLS ne laisse un joueur lire que sa propre fiche.
 */

import React, { useCallback } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter, useSegments } from 'expo-router';

/** Ouvre la fiche par-dessus l'écran courant. `navigate` : un double appui n'empile pas deux fiches. */
export function useOpenPlayer(): (playerId: string) => void {
  const router = useRouter();
  return useCallback(
    (playerId) => router.navigate({ pathname: '/player/[playerId]', params: { playerId } }),
    [router],
  );
}

/**
 * Racine des écrans joueur (fiche, plan, cycle) : ouverts depuis la fiche en
 * pile racine, ils y restent, sinon ils remonteraient une seconde barre d'onglets.
 */
export function usePlayerRouteBase(): '/player' | '/(tabs)/squad' {
  const segments = useSegments();
  return segments[0] === 'player' ? '/player' : '/(tabs)/squad';
}

export interface PlayerLinkProps {
  playerId: string | null | undefined;
  /** Nom lu par VoiceOver. */
  name: string;
  children: React.ReactNode;
  /** Avant la navigation : fermer la feuille modale qui porte le lien. */
  onNavigate?: () => void;
  /** Noms empilés : pas de débord vertical, il mordrait sur le voisin. */
  dense?: boolean;
  style?: StyleProp<ViewStyle>;
}

const HIT_SLOP = { top: 10, bottom: 10, left: 8, right: 8 };

export function PlayerLink({ playerId, name, children, onNavigate, dense, style }: PlayerLinkProps) {
  const segments = useSegments();
  const openPlayer = useOpenPlayer();
  // `player` : la fiche est ouverte au-dessus d'un écran staff.
  const isStaff = segments[0] === '(tabs)' || segments[0] === 'player';

  if (!playerId || !isStaff) return <View style={style}>{children}</View>;
  return (
    <Pressable
      onPress={() => {
        onNavigate?.();
        openPlayer(playerId);
      }}
      hitSlop={dense ? { left: 8, right: 8 } : HIT_SLOP}
      accessibilityRole="link"
      accessibilityLabel={name}
      accessibilityHint="Ouvre la fiche du joueur"
      style={({ pressed }) => [style, pressed && { opacity: 0.5 }]}
    >
      {children}
    </Pressable>
  );
}
