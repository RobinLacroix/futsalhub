import { useEffect } from 'react';

/** Demande confirmation avant de quitter une saisie non enregistrée : onglet, liens et menu latéral. */
export function useUnsavedGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    // Le menu navigue par router.push depuis des boutons : on intercepte le clic avant React.
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest('a[href], aside button') : null;
      if (target && !window.confirm('Quitter sans enregistrer tes dernières modifications ?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [active]);
}
