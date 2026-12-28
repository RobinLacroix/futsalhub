/**
 * Accord du joueur pour ses données de santé, demandé avant sa première
 * déclaration de douleur. Miroir de `components/HealthConsent.tsx` (web).
 */

import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getMyHealthConsent } from '../lib/services/painReports';
import { useTheme, makeStyles } from '../contexts/ThemeContext';
import { haptics } from '../lib/design/haptics';
import { Text } from './ui';

const PRIVACY_URL = 'https://futsalhub.app/privacy';

/** `active` : relit l'accord à chaque ouverture du formulaire. */
export function useHealthConsent(active: boolean) {
  const [given, setGiven] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setChecked(false);
    void getMyHealthConsent().then((v) => {
      if (!cancelled) setGiven(v);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  return { needed: !given, checked, setChecked, ok: given || checked };
}

export default function HealthConsent({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const s = useStyles();
  const c = useTheme().theme.colors;
  const label =
    "J'accepte que FutsalHub enregistre mes douleurs et les montre au staff de mon club.";

  return (
    <View style={s.box}>
      <Pressable
        onPress={() => {
          haptics.select();
          onChange(!checked);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        style={({ pressed }) => [s.row, pressed && s.pressed]}
      >
        <Ionicons
          name={checked ? 'checkbox' : 'square-outline'}
          size={24}
          color={checked ? c.accent.default : c.text.secondary}
        />
        <Text variant="callout" weight="600" style={s.flex}>
          {label}
        </Text>
      </Pressable>
      <Text variant="callout" tone="secondary">
        C'est facultatif et tu peux changer d'avis à tout moment. Si tu as moins de 15 ans, un
        parent doit aussi être d'accord.
      </Text>
      <Pressable
        onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => {})}
        accessibilityRole="link"
        style={({ pressed }) => [s.link, pressed && s.pressed]}
      >
        <Text variant="callout" tone="accent" weight="600">
          En savoir plus
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  box: {
    marginTop: t.space.md,
    padding: t.space.md,
    gap: t.space.xs,
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 44 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
}));
