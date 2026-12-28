import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Card, EmptyState, SkeletonList, Text } from '../ui';
import {
  getPlayerNotificationPreferences,
  setNotificationPreference,
  type PlayerNotifType,
} from '../../lib/services/notifications';

const ROWS: { key: PlayerNotifType; label: string; hint: string }[] = [
  { key: 'plan_shared', label: 'Mon plan', hint: 'Quand le staff partage ou change ton plan.' },
  { key: 'plan_review_due', label: 'Mon point', hint: "Quand c'est le moment de te situer sur tes axes." },
];

export function PlayerNotificationSettings() {
  const { theme } = useTheme();
  const [prefs, setPrefs] = useState<Record<PlayerNotifType, boolean> | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<PlayerNotifType | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    getPlayerNotificationPreferences().then(setPrefs).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const toggle = async (key: PlayerNotifType, value: boolean) => {
    haptics.select();
    setPrefs((p) => p && { ...p, [key]: value });
    setPending(key);
    try {
      await setNotificationPreference(key, value);
    } catch {
      haptics.error();
      setPrefs((p) => p && { ...p, [key]: !value });
    } finally {
      setPending(null);
    }
  };

  if (failed) {
    return <EmptyState icon="cloud-offline-outline" title="Réglages indisponibles" compact action={{ label: 'Réessayer', onPress: load }} />;
  }
  if (!prefs) return <SkeletonList rows={2} />;
  return (
    <Card variant="flat" padding="md" style={{ gap: theme.space.md }}>
      {ROWS.map((r) => (
        <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 }}>
          <View style={{ flex: 1 }}>
            <Text variant="body">{r.label}</Text>
            <Text variant="caption" tone="tertiary">{r.hint}</Text>
          </View>
          <Switch
            value={prefs[r.key]}
            onValueChange={(v) => { void toggle(r.key, v); }}
            disabled={pending === r.key}
            accessibilityLabel={r.label}
            trackColor={{ true: theme.colors.accent.fill, false: theme.colors.border.strong }}
          />
        </View>
      ))}
    </Card>
  );
}
