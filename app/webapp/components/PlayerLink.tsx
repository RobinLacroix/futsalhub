/**
 * PlayerLink : le nom d'un joueur mène à sa fiche. Miroir de
 * mobile/components/players/PlayerLink.tsx.
 *
 * Rend un simple texte, jamais un lien mort, quand il n'y a pas d'identifiant ou
 * hors de l'espace staff : la RLS ne laisse un joueur lire que sa propre fiche.
 */
'use client';

import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

const SQUAD = '/webapp/manager/squad';

const isStaffPath = (path: string) =>
  path.startsWith('/webapp') && !/^\/webapp\/player(\/|$|\?)/.test(path);

/** Adresse de la fiche. `from` : écran d'origine, repris par `PlayerBackLink`. */
export function playerHref(playerId: string, from?: string): string {
  const base = `${SQUAD}/${playerId}`;
  return from && from !== SQUAD ? `${base}?from=${encodeURIComponent(from)}` : base;
}

/** Adresse de la fiche depuis l'écran courant, onglet compris (cf. `useUrlTab`). */
export function usePlayerHref(): (playerId: string) => string {
  const pathname = usePathname() ?? '';
  return (playerId) =>
    playerHref(playerId, pathname + (typeof window === 'undefined' ? '' : window.location.search));
}

export interface PlayerLinkProps {
  playerId: string | null | undefined;
  children: ReactNode;
  /** Ouvre un nouvel onglet : écrans dont la saisie en cours serait perdue. */
  newTab?: boolean;
  /** Bloc entier cliquable (ligne, pastille) : pas de soulignement au survol. */
  block?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function PlayerLink({ playerId, children, newTab, block, className = '', style }: PlayerLinkProps) {
  const pathname = usePathname() ?? '';
  const hrefOf = usePlayerHref();

  if (!playerId || !isStaffPath(pathname)) {
    return <span className={className} style={style}>{children}</span>;
  }
  return (
    <Link
      href={newTab ? playerHref(playerId) : hrefOf(playerId)}
      prefetch={false}
      target={newTab ? '_blank' : undefined}
      title={newTab ? 'Ouvrir la fiche dans un nouvel onglet' : 'Ouvrir la fiche du joueur'}
      // La ligne parente peut déjà être cliquable : une seule navigation.
      onClick={(e) => e.stopPropagation()}
      className={`${block ? '' : 'underline-offset-2 hover:underline focus-visible:underline'} ${className}`}
      style={style}
    >
      {children}
    </Link>
  );
}

/** Retour de la fiche vers l'écran d'origine, ou vers l'effectif par défaut. */
export function PlayerBackLink({ className, style }: { className?: string; style?: CSSProperties }) {
  const from = useSearchParams().get('from');
  // `from` vient de l'URL : seulement une page staff de l'application.
  const target = from && /^\/webapp(\/|\?|$)/.test(from) && isStaffPath(from) ? from : null;
  return (
    <Link href={target ?? SQUAD} className={className} style={style}>
      <ArrowLeft className="h-4 w-4" />
      {target ? 'Retour' : <>Retour à l&apos;effectif</>}
    </Link>
  );
}
