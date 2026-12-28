/** Case « Formé au club » des fiches joueur (création et modification). */

import React from 'react';
import { View, Switch } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { CLUB_TRAINED_HINT } from '../../lib/clubTraining';
import { Text } from '../ui';

export function ClubTrainedField({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="callout" tone="secondary" weight="600">
          Formé au club
        </Text>
        <Text variant="caption" tone="tertiary">
          {CLUB_TRAINED_HINT}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: c.bg.sunken, true: c.accent.fill }}
        thumbColor={c.text.onFill}
        accessibilityLabel="Formé au club"
      />
    </View>
  );
}
