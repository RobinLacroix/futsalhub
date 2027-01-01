import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

/** Repère « formé au club » posé à côté du nom d'un joueur. */
export function ClubTrainedMark({ size = 13, color }: { size?: number; color: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Formé au club">
      <Ionicons name="leaf" size={size} color={color} />
    </View>
  );
}
