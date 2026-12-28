/**
 * Saisie d'un tir : phase et passeur pour un but, puis position en mode avancé.
 *
 * Une seule feuille pour toutes les étapes. iOS refuse d'ouvrir une seconde
 * modale pendant que la première se ferme : deux feuilles enchaînées auraient
 * perdu l'étape suivante une fois sur deux.
 */

import { useRef } from 'react';
import { View, Pressable, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme, makeStyles } from '../../contexts/ThemeContext';
import { HIT_SLOP_MIN } from '../../lib/design/tokens';
import { Text, Sheet, Button } from '../ui';
import {
  PITCH_WIDTH_M,
  SPOT_KEYS,
  SPOT_LABELS,
  VIEW_DEPTH_M,
  isOpponentShot,
  spotLocation,
} from '../../lib/shotLocation';
import type { ShotLocation, SpotShot } from '../../lib/shotLocation';
import type { GoalType } from '../../lib/services/matchEvents';
import type { Player } from '../../types';
import { GOAL_CHOICES, OPPONENT_ACTIONS, PLAYER_ACTIONS, playerDisplayName } from './recorderModel';
import { ShotPitch } from './ShotPitch';
import type { PendingShot } from './useShotFlow';

export interface ShotSheetProps {
  pending: PendingShot | null;
  players: Player[];
  /** `spot` : penalty ou jet franc, enregistré sans autre question. */
  onType: (type: GoalType, spot?: SpotShot) => void;
  /** `null` = personne. */
  onPasser: (playerId: string | null) => void;
  onPlace: (location: ShotLocation | null) => void;
  onClose: () => void;
}

export function ShotSheet({ pending, players, onType, onPasser, onPlace, onClose }: ShotSheetProps) {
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
  const passing = shot?.step === 'passer';
  const title = locating
    ? "D'où est parti le tir ?"
    : passing
      ? 'Qui a fait la passe ?'
      : opponent
      ? 'But encaissé'
      : 'But marqué';
  const subtitle = locating
    ? `${label}${scorer ? ` · ${scorer}` : ''}. But visé en haut, vu par le tireur.`
    : passing
      ? `But${scorer ? ` de ${scorer}` : ''}`
      : opponent
      ? "Dans quelle phase l'adversaire a-t-il marqué ?"
      : scorer
        ? `Buteur : ${scorer}. Dans quelle phase ?`
        : 'Dans quelle phase le but a-t-il été marqué ?';

  // Le terrain tient en entier, sans défilement, y compris en paysage.
  const pitchWidth = Math.max(
    150,
    Math.min(width - 2 * theme.space.xl, 440, ((height * 0.9 - 310) * PITCH_WIDTH_M) / VIEW_DEPTH_M)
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
          <View style={s.spots}>
            {SPOT_KEYS.map((spot) => (
              <View key={spot} style={s.flex}>
                <Button
                  label={SPOT_LABELS[spot]}
                  onPress={() => onPlace(spotLocation(spot, opponent))}
                  variant="secondary"
                  block
                />
              </View>
            ))}
          </View>
          <Button
            label="Enregistrer sans position"
            onPress={() => onPlace(null)}
            variant="ghost"
            block
          />
        </>
      ) : passing ? (
        <View style={s.passers}>
          {players
            .filter((p) => p.id !== shot?.playerId && shot?.moment?.field.includes(p.id))
            .map((p) => (
              <Pressable
                key={p.id}
                onPress={() => onPasser(p.id)}
                style={({ pressed }) => [s.passer, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Passe de ${p.first_name} ${p.last_name}`}
              >
                <Text variant="caption" tone="secondary" numeric>
                  {p.number}
                </Text>
                <Text variant="body" weight="600" numberOfLines={1} style={s.flex}>
                  {playerDisplayName(p, players)}
                </Text>
              </Pressable>
            ))}
          <Pressable
            onPress={() => onPasser(null)}
            style={({ pressed }) => [s.passer, s.nobody, pressed && s.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Personne, but sans passe"
          >
            <Text variant="body" weight="600" tone="secondary">
              Personne
            </Text>
          </Pressable>
        </View>
      ) : (
        GOAL_CHOICES.map((g) => (
          <Pressable
            key={g.label}
            onPress={() => onType(g.value, g.spot)}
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
  spots: { flexDirection: 'row', gap: t.space.sm },
  passers: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm },
  passer: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: HIT_SLOP_MIN + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
    backgroundColor: t.colors.bg.surface,
  },
  nobody: { flexBasis: '100%', justifyContent: 'center' },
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
