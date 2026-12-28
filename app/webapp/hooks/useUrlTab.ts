'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Onglet gardé dans l'URL : revenir de la fiche d'un joueur, ou recharger la
 * page, rouvre l'onglet quitté au lieu du premier.
 */
export function useUrlTab<T extends string>(param: string, tabs: readonly T[], initial: T) {
  const [tab, setTab] = useState<T>(initial);

  // Lu après montage : le serveur ne connaît pas l'URL complète.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get(param) as T | null;
    if (value && tabs.includes(value)) setTab(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  const select = useCallback((next: T) => {
    const url = new URL(window.location.href);
    url.searchParams.set(param, next);
    window.history.replaceState(null, '', url);
    setTab(next);
  }, [param]);

  return [tab, select] as const;
}
