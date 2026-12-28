/**
 * Joueurs formés au club et objectif de l'équipe. `teamId` à `null` désactive
 * le chargement (équipe hors catégorie Senior).
 */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  getClubTrainedIds,
  getClubTrainedTarget,
  setClubTrainedTarget,
} from '../lib/services/clubTraining';

export type ClubTrainingStatus = 'idle' | 'loading' | 'ready' | 'error';

export function useClubTraining(teamId: string | null) {
  const [trainedIds, setTrainedIds] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<number | null>(null);
  const [status, setStatus] = useState<ClubTrainingStatus>('idle');
  const [version, setVersion] = useState(0);

  // Au retour sur l'écran : une case a pu être cochée ailleurs entre-temps.
  useFocusEffect(
    useCallback(() => {
      if (!teamId) {
        setStatus('idle');
        return;
      }
      let active = true;
      // Un rechargement garde les chiffres affichés, sans clignotement.
      setStatus((s) => (s === 'ready' ? s : 'loading'));
      Promise.all([getClubTrainedIds(), getClubTrainedTarget(teamId)])
        .then(([ids, t]) => {
          if (!active) return;
          setTrainedIds(ids);
          setTarget(t);
          setStatus('ready');
        })
        .catch(() => active && setStatus('error'));
      return () => {
        active = false;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [teamId, version])
  );

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const saveTarget = useCallback(
    async (next: number | null) => {
      if (!teamId) return;
      await setClubTrainedTarget(teamId, next);
      setTarget(next);
    },
    [teamId]
  );

  return { trainedIds, target, status, reload, saveTarget };
}
