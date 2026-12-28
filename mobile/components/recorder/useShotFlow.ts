/**
 * Déroulé de saisie d'un tir ou d'un but, commun au téléphone et à la tablette.
 *
 * Mode normal : un tir part tout de suite, un but demande sa phase, puis son
 * passeur s'il est pour nous. Penalty et jet franc s'enregistrent d'une touche :
 * phase (CPA) et endroit sont connus, et il n'y a pas de passeur.
 * Mode avancé : la même chose, puis une étape « où ? ». Le chrono et les
 * joueurs présents sont figés dès la phase choisie : la suite ne décale ni la
 * minute ni le +/-. Fermer une étape après la phase enregistre l'action telle
 * quelle, sans passeur ou sans position.
 */

import { useCallback, useRef, useState } from 'react';
import type { GoalType } from '../../lib/services/matchEvents';
import {
  isOpponentShot,
  isSetPiece,
  spotLocation,
  spotOf,
  type ShotLocation,
  type SpotShot,
} from '../../lib/shotLocation';
import type { MatchEventType } from '../../types';
import type { EventMoment, MatchRecorder } from './useMatchRecorder';

export interface PendingShot {
  eventType: MatchEventType;
  playerId: string | null;
  statKey?: string;
  step: 'type' | 'passer' | 'location';
  goalType?: GoalType;
  moment?: EventMoment;
  passerId?: string | null;
}

/** Passe déjà saisie à part juste avant le but : ne pas la redemander. */
const RECENT_ASSIST_MS = 30_000;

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
        passerId: p.passerId,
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
    (goalType: GoalType, spot?: SpotShot) => {
      const p = pendingRef.current;
      if (!p || p.step !== 'type') return;
      if (spot) {
        commit({ ...p, goalType }, spotLocation(spot, isOpponentShot(p.eventType)));
        return;
      }
      const typed = { ...p, goalType, moment: r.currentMoment() };
      const last = r.lastAction;
      const passKnown =
        last?.eventType === 'assist' && Date.now() - last.at < RECENT_ASSIST_MS;
      if (p.eventType === 'goal' && !passKnown) setPending({ ...typed, step: 'passer' });
      else if (advanced) setPending({ ...typed, step: 'location' });
      else commit(typed, null);
    },
    [advanced, commit, r, setPending]
  );

  /** `null` = personne. */
  const choosePasser = useCallback(
    (passerId: string | null) => {
      const p = pendingRef.current;
      if (p?.step !== 'passer') return;
      if (advanced) setPending({ ...p, passerId, step: 'location' });
      else commit({ ...p, passerId }, null);
    },
    [advanced, commit, setPending]
  );

  const place = useCallback(
    (location: ShotLocation | null) => {
      const p = pendingRef.current;
      if (p?.step !== 'location') return;
      // But finalement placé sur un penalty ou un jet franc : la phase et le
      // passeur choisis avant ne tiennent plus.
      const setPiece =
        p.goalType && location && isSetPiece(spotOf(location, isOpponentShot(p.eventType)));
      commit(setPiece ? { ...p, goalType: 'cpa', passerId: null } : p, location);
    },
    [commit]
  );

  const dismiss = useCallback(() => {
    const p = pendingRef.current;
    if (p && p.step !== 'type') commit(p, null);
    else setPending(null);
  }, [commit, setPending]);

  return { pending, start, chooseType, choosePasser, place, dismiss };
}
