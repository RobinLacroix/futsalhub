'use client';

/**
 * « 4 formés au club sur 12, objectif 5 », sous la feuille de match.
 * Muet hors catégorie Senior, et tant que le club ne suit pas sa formation
 * (aucun joueur coché ni objectif).
 */

import { GraduationCap } from 'lucide-react';
import { clubTrainedLabel, countClubTrained, isSeniorTeam } from '@/lib/clubTraining';
import { useClubTraining } from '../../../hooks/useClubTraining';

export function ClubTrainingCount({
  team,
  playerIds,
}: {
  team: { id: string; category?: string | null } | null | undefined;
  playerIds: string[];
}) {
  const { trainedIds, target, status } = useClubTraining(team && isSeniorTeam(team) ? team.id : null);
  if (status !== 'ready' || playerIds.length === 0 || (trainedIds.size === 0 && !target)) return null;

  return (
    <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-gray-800" aria-live="polite">
      <GraduationCap className="h-4 w-4" aria-hidden />
      {clubTrainedLabel(countClubTrained(playerIds, trainedIds), playerIds.length, target)}
    </p>
  );
}
