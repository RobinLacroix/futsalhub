import { View, Pressable } from 'react-native';
import { makeStyles } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Text } from '../ui';

/** Interrupteur mode normal / mode avancé (tirs localisés). */
export function ModeSwitch({
  advanced,
  onToggle,
  onBrand,
}: {
  advanced: boolean;
  onToggle: () => void;
  /** Posé sur le bandeau de marque plutôt que sur le fond de l'écran. */
  onBrand?: boolean;
}) {
  const s = useStyles();
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onToggle();
      }}
      hitSlop={8}
      style={({ pressed }) => [s.root, pressed && s.pressed]}
      accessibilityRole="switch"
      accessibilityState={{ checked: advanced }}
      accessibilityLabel="Mode avancé"
      accessibilityHint="Demande où a eu lieu chaque tir"
    >
      <Text variant="caption" weight="600" tone="secondary" style={onBrand && s.onBrand}>
        Avancé
      </Text>
      <View style={[s.track, onBrand && s.trackBrand, advanced && s.trackOn]}>
        <View style={[s.thumb, advanced && s.thumbOn]} />
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((t) => ({
  root: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: t.space.xs },
  pressed: { opacity: 0.7 },
  onBrand: { color: '#FFFFFF' },
  track: {
    width: 38,
    height: 22,
    borderRadius: 11,
    padding: 2,
    justifyContent: 'center',
    backgroundColor: t.colors.border.strong,
  },
  trackBrand: { backgroundColor: 'rgba(0,0,0,0.3)' },
  trackOn: { backgroundColor: t.colors.positive.default },
  thumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
  thumbOn: { alignSelf: 'flex-end' },
}));
