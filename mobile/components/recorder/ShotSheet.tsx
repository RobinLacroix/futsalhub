/**
 * Saisie d'un tir : phase de jeu pour un but, puis position en mode avancé.
 *
 * Une seule feuille pour les deux étapes. iOS refuse d'ouvrir une seconde
 * modale pendant que la première se ferme : deux feuilles enchaînées auraient
 * perdu l'étape « où ? » une fois sur deux.
 */

import { useRef } from 'react';
import { View, Pressable, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme, makeStyles } from '../../contexts/ThemeContext';
import { HIT_SLOP_MIN } from '../../lib/design/tokens';
import { Text, Sheet, Button } from '../ui';
import { isOpponentShot, PITCH_WIDTH_M, VIEW_DEPTH_M } from '../../lib/shotLocation';
import type { ShotLocation } from '../../lib/shotLocation';
import type { GoalType } from '../../lib/services/matchEvents';
import type { Player } from '../../types';
import { GOAL_TYPES, OPPONENT_ACTIONS, PLAYER_ACTIONS } from './recorderModel';
import { ShotPitch } from './ShotPitch';
import type { PendingShot } from './useShotFlow';

export interface ShotSheetProps {
  pending: PendingShot | null;
  players: Player[];
  onType: (type: GoalType) => void;
  onPlace: (location: ShotLocation | null) => void;
  onClose: () => void;
}

export function ShotSheet({ pending, players, onType, onPlace, onClose }: ShotSheetProps) {
  const s = useStyles();
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();

  // Garde le contenu pendant l'animation de fermeture.
  const lastRef = useRef(pending);
  if (pending) lastRef.current = pending;
  const shot = pending ?? lastRef.current;

  const opponent = !!shot && isOpponentShot(shot.eventType);
  const scorer = players.find((p) => p.id === shot?.playerId)?.last_name;
  const label = [...PLAYER_ACTIONS, ...OPPONENT_ACTIONS].find(
    (a) => a.eventType === shot?.eventType
  )?.label;

  const locating = shot?.step === 'location';
  const title = locating
    ? "D'où est parti le tir ?"
    : opponent
      ? 'But encaissé'
      : 'But marqué';
  const subtitle = locating
    ? `${label}${scorer ? ` · ${scorer}` : ''}. But visé en haut, vu par le tireur.`
    : opponent
      ? "Dans quelle phase l'adversaire a-t-il marqué ?"
      : scorer
        ? `Buteur : ${scorer}. Dans quelle phase ?`
        : 'Dans quelle phase le but a-t-il été marqué ?';

  // Le terrain tient en entier, sans défilement, y compris en paysage.
  const pitchWidth = Math.max(
    150,
    Math.min(width - 2 * theme.space.xl, 440, ((height * 0.9 - 250) * PITCH_WIDTH_M) / VIEW_DEPTH_M)
  );

  return (
    <Sheet
      visible={!!pending}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxHeight="90%"
      scrollable={!locating}
    >
      {locating ? (
        <>
          <ShotPitch width={pitchWidth} opponent={opponent} onPick={onPlace} />
          <Button
            label="Enregistrer sans position"
            onPress={() => onPlace(null)}
            variant="secondary"
            block
          />
        </>
      ) : (
        GOAL_TYPES.map((g) => (
          <Pressable
            key={g.value}
            onPress={() => onType(g.value)}
            style={({ pressed }) => [s.row, pressed && s.pressed]}
            accessibilityRole="button"
            accessibilityLabel={g.label}
          >
            <View style={s.icon}>
              <Ionicons name={g.icon} size={18} color={theme.colors.accent.default} />
            </View>
            <Text variant="body" weight="600" style={s.flex}>
              {g.label}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.text.tertiary} />
          </Pressable>
        ))
      )}
    </Sheet>
  );
}

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.md,
    minHeight: HIT_SLOP_MIN + 8,
    paddingVertical: t.space.sm,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.colors.accent.subtle,
  },
}));
