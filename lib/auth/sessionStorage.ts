/**
 * Où la session est gardée : localStorage si « Rester connecté » est coché, sinon sessionStorage
 * (effacée à la fermeture de l'onglet). Supabase relit ce stockage à chaque requête :
 * l'effacer après la connexion revient à déconnecter le coach.
 */
const ONGLET_SEUL = 'futsalhub:session-onglet-seul';

function accessible(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.setItem('futsalhub:test', '1');
    window.localStorage.removeItem('futsalhub:test');
    return !!window.sessionStorage;
  } catch {
    return false;
  }
}

/** undefined côté serveur ou si le navigateur bloque le stockage : Supabase garde alors sa propre solution. */
export const stockageSession = accessible()
  ? {
      getItem: (cle: string) => window.sessionStorage.getItem(cle) ?? window.localStorage.getItem(cle),
      setItem: (cle: string, valeur: string) => {
        const ongletSeul = window.sessionStorage.getItem(ONGLET_SEUL) === '1';
        (ongletSeul ? window.sessionStorage : window.localStorage).setItem(cle, valeur);
        (ongletSeul ? window.localStorage : window.sessionStorage).removeItem(cle);
      },
      removeItem: (cle: string) => {
        window.sessionStorage.removeItem(cle);
        window.localStorage.removeItem(cle);
      },
    }
  : undefined;

/** À appeler avant la connexion, selon la case « Rester connecté ». */
export function resterConnecte(oui: boolean): void {
  if (!stockageSession) return;
  if (oui) window.sessionStorage.removeItem(ONGLET_SEUL);
  else window.sessionStorage.setItem(ONGLET_SEUL, '1');
}
