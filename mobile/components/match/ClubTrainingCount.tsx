/**
 * « 4 formés au club sur 12, objectif 5 », sur la feuille de match.
 * Muet hors catégorie Senior, et tant que le club ne suit pas sa formation
 * (aucun joueur coché ni objectif).
 */

import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { useClubTraining } from '../../hooks/useClubTraining';
import { clubTrainedLabel, countClubTrained, isSeniorTeam } from '../../lib/clubTraining';
import { Text } from '../ui';

export function ClubTrainingCount({
  team,
  playerIds,
}: {
  team: { id: string; category?: string | null } | null | undefined;
  playerIds: string[];
}) {
  const { theme } = useTheme();
  const { trainedIds, target, status } = useClubTraining(team && isSeniorTeam(team) ? team.id : null);
  if (status !== 'ready' || playerIds.length === 0 || (trainedIds.size === 0 && !target)) return null;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
      <Ionicons name="school-outline" size={16} color={theme.colors.text.secondary} />
      <Text variant="callout" tone="secondary" weight="600" style={{ flex: 1 }}>
        {clubTrainedLabel(countClubTrained(playerIds, trainedIds), playerIds.length, target)}
      </Text>
    </View>
  );
}
