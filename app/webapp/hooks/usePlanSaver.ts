import { useCallback, useEffect, useRef, useState } from 'react';
import { PlanError, savePlan, type PlanDraft } from '@/lib/services/developmentPlansService';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

/**
 * Enregistre un plan sans jamais croiser deux écritures : une seule requête à la
 * fois, et la dernière saisie remplace celles qui attendaient.
 *
 * `auto` : brouillon, 800 ms après la dernière frappe. Un plan déjà partagé ne
 * s'enregistre que par `flush()`, sinon le joueur lirait des phrases à moitié
 * écrites et recevrait une alerte par correction.
 */
export function usePlanSaver(planId: string, initialVersion: number, auto: boolean) {
  const [state, setState] = useState<SaveState>('saved');
  const [message, setMessage] = useState<string | null>(null);
  const version = useRef(initialVersion);
  const pending = useRef<PlanDraft | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const drain = useCallback(async (): Promise<boolean> => {
    while (pending.current) {
      const draft = pending.current;
      pending.current = null;
      setState('saving');
      try {
        version.current = await savePlan(planId, version.current, draft);
      } catch (e) {
        pending.current = pending.current ?? draft; // rien n'est perdu, « Réessayer » repart d'ici
        const conflict = e instanceof PlanError && e.conflict;
        setState(conflict ? 'conflict' : 'error');
        setMessage(e instanceof Error ? e.message : 'Enregistrement impossible');
        return false;
      }
    }
    setState('saved');
    setMessage(null);
    return true;
  }, [planId]);

  /** Vrai si tout est enregistré. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!running.current) {
      running.current = drain().finally(() => { running.current = null; });
    }
    return running.current;
  }, [drain]);

  const change = useCallback((draft: PlanDraft) => {
    pending.current = draft;
    setState((s) => (s === 'conflict' ? s : 'dirty'));
    if (timer.current) clearTimeout(timer.current);
    if (auto) timer.current = setTimeout(() => { void flush(); }, 800);
  }, [auto, flush]);

  /** Abandonne la saisie en attente. */
  const discard = useCallback(() => {
    pending.current = null;
    if (timer.current) clearTimeout(timer.current);
    setState('saved');
    setMessage(null);
  }, []);

  // Sortie d'écran d'un brouillon : la dernière phrase part quand même.
  const autoRef = useRef(auto);
  autoRef.current = auto;
  useEffect(() => () => { if (autoRef.current && pending.current) void flush(); }, [flush]);

  return { state, message, change, flush, discard };
}
