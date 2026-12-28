import { useCallback, useEffect, useRef, useState } from 'react';
import { saveStaffNote } from '@/lib/services/developmentPlansService';

/**
 * Note du staff : enregistrée 800 ms après la dernière frappe, une requête à la fois.
 * L'état vit dans l'écran, pas dans le champ, pour que la garde de sortie et les
 * rechargements du plan en tiennent compte.
 */
export function useStaffNote(planId: string, initial: string) {
  const [note, setNote] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [failed, setFailed] = useState(false);
  const latest = useRef(initial);
  const stored = useRef(initial);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const drain = useCallback(async (): Promise<boolean> => {
    while (latest.current !== stored.current) {
      const sent = latest.current;
      try {
        await saveStaffNote(planId, sent);
      } catch {
        setFailed(true);
        return false;
      }
      stored.current = sent;
      setSaved(sent);
    }
    setFailed(false);
    return true;
  }, [planId]);

  /** Vrai si la note est enregistrée. */
  const save = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!running.current) {
      running.current = drain().finally(() => { running.current = null; });
    }
    return running.current;
  }, [drain]);

  const change = useCallback((next: string) => {
    latest.current = next;
    setNote(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(); }, 800);
  }, [save]);

  // Sortie d'écran : la dernière phrase part quand même.
  useEffect(() => () => { void save(); }, [save]);

  return { note, dirty: note !== saved, failed, change, save };
}
