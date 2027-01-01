'use client';

import { useEffect, useRef } from 'react';

/**
 * Liens entrants du calendrier : `?evenement=<id>` ouvre ce rendez-vous,
 * `?nouveau=match|seance` ouvre le formulaire vide. Le paramètre est retiré une
 * fois servi : recharger la page ne rouvre pas la fenêtre.
 */
export function useCalendarLink<E extends { id: string }>({ ready, events, onOpen, onCreate }: {
  ready: boolean;
  events: E[];
  onOpen: (event: E) => void;
  onCreate: (kind: 'match' | 'seance') => void;
}) {
  const served = useRef(false);
  useEffect(() => {
    if (!ready || served.current) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get('evenement');
    const create = url.searchParams.get('nouveau');
    const event = id ? events.find((e) => e.id === id) : undefined;
    // Matchs et séances arrivent séparément : on attend que l'un des deux contienne l'identifiant.
    if (id && !event) return;
    served.current = true;
    if (!id && !create) return;
    url.searchParams.delete('evenement');
    url.searchParams.delete('nouveau');
    window.history.replaceState(null, '', url);
    if (event) onOpen(event);
    else if (create === 'match' || create === 'seance') onCreate(create);
  }, [ready, events, onOpen, onCreate]);
}
