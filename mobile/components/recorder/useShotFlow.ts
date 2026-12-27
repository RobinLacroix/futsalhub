/**
 * Déroulé de saisie d'un tir ou d'un but, commun au téléphone et à la tablette.
 *
 * Mode normal : un tir part tout de suite, un but demande sa phase.
 * Mode avancé : la même chose, puis une étape « où ? ». Le chrono et les
 * joueurs présents sont figés AVANT cette étape : placer le tir ne décale ni
 * sa minute ni le +/-. Fermer l'étape enregistre le tir sans position.
 */

import { useCallback, useRef, useState } from 'react';
import type { GoalType } from '../../lib/services/matchEvents';
import type { ShotLocation } from '../../lib/shotLocation';
import type { MatchEventType } from '../../types';
import type { EventMoment, MatchRecorder } from './useMatchRecorder';

export interface PendingShot {
  eventType: MatchEventType;
  playerId: string | null;
  statKey?: string;
  step: 'type' | 'location';
  goalType?: GoalType;
  moment?: EventMoment;
}

export function useShotFlow(
  r: MatchRecorder,
  advanced: boolean,
  onRecorded?: (eventType: MatchEventType, playerId: string | null) => void
) {
  const [pending, setPendingState] = useState<PendingShot | null>(null);
  // Double touche sur le terrain : la seconde ne doit pas écrire un autre tir.
  const pendingRef = useRef<PendingShot | null>(null);
  const setPending = useCallback((p: PendingShot | null) => {
    pendingRef.current = p;
    setPendingState(p);
  }, []);

  const commit = useCallback(
    (p: PendingShot, location: ShotLocation | null) => {
      setPending(null);
      r.recordEvent(p.eventType, p.playerId, p.statKey, p.goalType ?? null, {
        location,
        moment: p.moment,
      });
      onRecorded?.(p.eventType, p.playerId);
    },
    [r, onRecorded, setPending]
  );

  const start = useCallback(
    (eventType: MatchEventType, playerId: string | null, statKey?: string) => {
      const base = { eventType, playerId, statKey };
      if (eventType === 'goal' || eventType === 'opponent_goal') {
        setPending({ ...base, step: 'type' });
      } else if (advanced) {
        setPending({ ...base, step: 'location', moment: r.currentMoment() });
      } else {
        commit({ ...base, step: 'location' }, null);
      }
    },
    [advanced, commit, r, setPending]
  );

  const chooseType = useCallback(
    (goalType: GoalType) => {
      const p = pendingRef.current;
      if (!p || p.step !== 'type') return;
      if (advanced) setPending({ ...p, goalType, step: 'location', moment: r.currentMoment() });
      else commit({ ...p, goalType }, null);
    },
    [advanced, commit, r, setPending]
  );

  const place = useCallback(
    (location: ShotLocation | null) => {
      const p = pendingRef.current;
      if (p?.step === 'location') commit(p, location);
    },
    [commit]
  );

  const dismiss = useCallback(() => {
    if (pendingRef.current?.step === 'location') place(null);
    else setPending(null);
  }, [place, setPending]);

  return { pending, start, chooseType, place, dismiss };
}
