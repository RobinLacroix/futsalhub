/** Jeu à 5 (gardien volant) : lancement, puis bandeau avec chrono et arrêt. */

import { Alert, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { makeStyles } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { formatSeconds } from '../../utils/matchUtils';
import type { MatchRecorder } from './useMatchRecorder';

export function askPowerPlay(r: MatchRecorder) {
  Alert.alert('Jeu à 5', 'Qui joue avec un gardien volant ?', [
    { text: 'Nous', onPress: () => r.startPowerPlay('us') },
    { text: "L'adversaire", onPress: () => r.startPowerPlay('opponent') },
    { text: 'Annuler', style: 'cancel' },
  ]);
}

export function PowerPlayBanner({ recorder: r }: { recorder: MatchRecorder }) {
  const s = useStyles();
  if (!r.powerPlay) return null;
  const elapsed = formatSeconds(Math.max(0, r.seconds - r.powerPlay.since));
  const label = r.powerPlay.side === 'us' ? 'Notre jeu à 5' : 'Jeu à 5 adverse';
  return (
    <View style={s.row}>
      <Ionicons name="people" size={17} color="#FFFFFF" />
      <Text variant="caption" weight="700" numeric style={s.label} numberOfLines={1}>
        {label} · {elapsed}
      </Text>
      <Pressable
        onPress={r.stopPowerPlay}
        hitSlop={6}
        style={({ pressed }) => [s.btn, pressed && s.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Arrêter : ${label}, ${elapsed}`}
      >
        <Text variant="caption" weight="700" style={s.btnLabel}>
          Arrêter
        </Text>
      </Pressable>
    </View>
  );
}

const INK = '#1E1B4B';

const useStyles = makeStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    minHeight: 40,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.md,
    backgroundColor: INK,
  },
  label: { color: '#FFFFFF', flexShrink: 1, marginRight: 'auto' },
  btn: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.sm,
    backgroundColor: '#FFFFFF',
  },
  btnLabel: { color: INK },
  pressed: { opacity: 0.7 },
}));
