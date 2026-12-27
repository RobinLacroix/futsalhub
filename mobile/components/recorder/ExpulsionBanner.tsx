/**
 * Infériorité numérique en cours : qui, combien de temps, et le geste suivant.
 *
 * Le bandeau reste visible sur tous les onglets et porte l'annulation : une
 * fois le joueur sorti, sa carte n'est plus à l'écran, donc plus aucun bouton
 * ne permettrait de corriger un carton touché par erreur.
 */

import { View, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { makeStyles } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { formatSeconds } from '../../utils/matchUtils';
import { playerDisplayName } from './recorderModel';
import type { Penalty } from './expulsion';
import type { Player } from '../../types';

export interface ExpulsionBannerProps {
  penalties: (Penalty & { remaining: number })[];
  players: Player[];
  onComplete: (expelled: Player) => void;
  onCancelCard: (expelled: Player) => void;
}

export function ExpulsionBanner({
  penalties,
  players,
  onComplete,
  onCancelCard,
}: ExpulsionBannerProps) {
  const s = useStyles();
  return (
    <>
      {penalties.map((p) => {
        const player = players.find((x) => x.id === p.playerId);
        if (!player) return null;
        const name = playerDisplayName(player, players);
        const open = p.remaining === 0;
        return (
          <View key={p.playerId} style={s.row}>
            <Ionicons name="card" size={17} color="#FFFFFF" />
            <Text variant="caption" weight="700" numeric style={s.label} numberOfLines={1}>
              {name} exclu · {open ? 'complétez' : formatSeconds(p.remaining)}
            </Text>
            {open ? (
              <Pressable
                onPress={() => onComplete(player)}
                hitSlop={6}
                style={({ pressed }) => [s.btn, s.btnMain, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Faire entrer un remplaçant à la place de ${name}`}
              >
                <Text variant="caption" weight="700" style={s.mainLabel}>
                  Faire entrer
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => onCancelCard(player)}
              hitSlop={6}
              style={({ pressed }) => [s.btn, pressed && s.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Annuler le carton rouge de ${name}`}
            >
              <Text variant="caption" weight="700" style={s.label}>
                Annuler
              </Text>
            </Pressable>
          </View>
        );
      })}
    </>
  );
}

const RED = '#B91C1C';

const useStyles = makeStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    minHeight: 40,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.md,
    backgroundColor: RED,
  },
  label: { color: '#FFFFFF', flexShrink: 1, marginRight: 'auto' },
  btn: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: t.space.sm,
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  btnMain: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  mainLabel: { color: RED },
  pressed: { opacity: 0.7 },
}));
