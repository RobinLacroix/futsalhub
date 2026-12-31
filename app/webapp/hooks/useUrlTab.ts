'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Onglet gardé dans l'URL : revenir de la fiche d'un joueur, ou recharger la
 * page, rouvre l'onglet quitté au lieu du premier.
 *
 * `history` : ouvrir (valeur vide → valeur) ajoute une entrée d'historique, le
 * bouton Retour du navigateur referme donc au lieu de quitter la page.
 */
export function useUrlTab<T extends string>(param: string, tabs: readonly T[], initial: T, { history = false } = {}) {
  const [tab, setTab] = useState<T>(initial);
  /** L'entrée précédente de l'historique est la même page, sans le paramètre. */
  const opened = useRef(false);

  // Lu après montage : le serveur ne connaît pas l'URL complète.
  useEffect(() => {
    const read = () => new URLSearchParams(window.location.search).get(param) as T | null;
    const value = read();
    if (value && tabs.includes(value)) setTab(value);
    if (!history) return;
    const onPopState = () => {
      const next = read();
      const known = next !== null && tabs.includes(next);
      opened.current = known;
      setTab(known ? next : initial);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  const select = useCallback((next: T) => {
    if (history && !next && opened.current) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    const opening = history && next && !url.searchParams.has(param);
    if (next) url.searchParams.set(param, next);
    else url.searchParams.delete(param);
    if (opening) {
      window.history.pushState(null, '', url);
      opened.current = true;
    } else {
      window.history.replaceState(null, '', url);
    }
    setTab(next);
  }, [param, history]);

  return [tab, select] as const;
}
