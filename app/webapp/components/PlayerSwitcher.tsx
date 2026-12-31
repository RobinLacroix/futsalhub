/**
 * Passage d'une fiche joueur à l'autre, dans l'ordre de l'effectif tel qu'il
 * était affiché. Miroir de mobile/components/players/PlayerSwitcher.tsx.
 *
 * L'effectif dépose sa liste en sessionStorage (par onglet du navigateur,
 * survit au rechargement). Sans liste d'origine, il n'y a pas de flèches : lien
 * direct, ou fiche ouverte depuis un autre écran (`from`, cf. `PlayerLink`).
 */
'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const SQUAD = '/webapp/manager/squad';
const STORAGE_KEY = 'futsalhub:squad-order';

export interface SquadOrderPlayer {
  id: string;
  first_name: string;
  last_name: string;
}

/** Côté effectif : garde la liste affichée (tri et recherche compris). */
export function useSaveSquadOrder(teamId: string | undefined, players: SquadOrderPlayer[]) {
  useEffect(() => {
    if (!teamId || players.length === 0) return;
    const list = players.map(({ id, first_name, last_name }) => ({ id, first_name, last_name }));
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ teamId, players: list }));
    } catch { /* stockage indisponible : pas de flèches */ }
  }, [teamId, players]);
}

const subscribe = () => () => {};
function readOrder(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export interface PlayerSwitch {
  current: SquadOrderPlayer;
  previous?: SquadOrderPlayer;
  next?: SquadOrderPlayer;
}

/** Voisins du joueur dans la liste d'origine, ou null s'il n'y en a pas. */
export function usePlayerSwitch(playerId: string, teamId: string | undefined): PlayerSwitch | null {
  const from = useSearchParams().get('from');
  const raw = useSyncExternalStore(subscribe, readOrder, () => null);

  return useMemo(() => {
    // Depuis le nom d'un joueur dans l'effectif, `from` porte la vue (`?vue=table`).
    if (!raw || (from && from.split('?')[0] !== SQUAD)) return null;
    try {
      const order = JSON.parse(raw) as { teamId: string; players: SquadOrderPlayer[] };
      const index = order.players.findIndex((p) => p.id === playerId);
      if (order.teamId !== teamId || index < 0 || order.players.length < 2) return null;
      return {
        current: order.players[index],
        previous: order.players[index - 1],
        next: order.players[index + 1],
      };
    } catch {
      return null;
    }
  }, [raw, from, playerId, teamId]);
}

/** Les deux flèches, posées sur le bandeau sombre de la fiche. */
export function PlayerSwitcher({ previous, next }: PlayerSwitch) {
  return (
    <nav aria-label="Changer de joueur" className="flex items-center">
      <Arrow player={previous} label="Joueur précédent" icon={ChevronLeft} />
      <Arrow player={next} label="Joueur suivant" icon={ChevronRight} />
    </nav>
  );
}

function Arrow({ player, label, icon: Icon }: {
  player?: SquadOrderPlayer;
  label: string;
  icon: typeof ChevronLeft;
}) {
  // Le filtre de compétition et `from` suivent dans l'adresse.
  const query = useSearchParams().toString();
  // Simple chevron sans cadre ; la zone cliquable reste plus large que le dessin.
  const className = 'flex h-7 w-5 items-center justify-center rounded text-white';

  if (!player) {
    return (
      <span role="link" aria-disabled="true" aria-label={label} className={`${className} opacity-20`}>
        <Icon size={15} />
      </span>
    );
  }
  const fullLabel = `${label} : ${player.first_name} ${player.last_name}`;
  return (
    <Link
      href={`${SQUAD}/${player.id}${query ? `?${query}` : ''}`}
      // `replace` : le retour du navigateur ramène à l'effectif, pas au joueur d'avant.
      replace
      prefetch={false}
      aria-label={fullLabel}
      title={fullLabel}
      className={`${className} opacity-50 transition-opacity hover:opacity-100 focus-visible:opacity-100`}
    >
      <Icon size={15} />
    </Link>
  );
}
