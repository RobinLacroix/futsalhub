/** Copie de mobile/lib/shotLocation.ts : toute règle modifiée ici doit l'être aussi là-bas. */
/**
 * Localisation des tirs : convention unique, saisie comme affichage.
 *
 * En base (`match_events.location_x` / `location_y`, de 0 à 1), le terrain est
 * fixe et ne change pas de sens à la mi-temps :
 *   - x suit la longueur : 0 = notre but, 1 = le but adverse ;
 *   - y suit la largeur, vue par quelqu'un qui attaque le but adverse :
 *     0 = sa gauche, 1 = sa droite.
 *
 * À l'écran, le but visé est toujours en haut, vu par le tireur, pour nous
 * comme pour l'adversaire.
 */

export const PITCH_LENGTH_M = 40;
export const PITCH_WIDTH_M = 20;
/** Profondeur affichée depuis la ligne de but. Plus loin : bord bas. */
export const VIEW_DEPTH_M = 26;

export interface ShotLocation {
  x: number;
  y: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** `u`, `v` : position dans la vue, de 0 à 1, depuis le coin haut gauche. */
export function viewToLocation(u: number, v: number, opponent: boolean): ShotLocation {
  const depth = (clamp01(v) * VIEW_DEPTH_M) / PITCH_LENGTH_M;
  return opponent ? { x: depth, y: 1 - clamp01(u) } : { x: 1 - depth, y: clamp01(u) };
}

export function locationToView(loc: ShotLocation, opponent: boolean): { u: number; v: number } {
  const depthM = (opponent ? loc.x : 1 - loc.x) * PITCH_LENGTH_M;
  return { u: clamp01(opponent ? 1 - loc.y : loc.y), v: clamp01(depthM / VIEW_DEPTH_M) };
}

/** Position en mètres, vue par le tireur : distance au but, puis à sa touche gauche. */
export const toMetres = (loc: ShotLocation, opponent: boolean) => ({
  depth: (opponent ? loc.x : 1 - loc.x) * PITCH_LENGTH_M,
  across: (opponent ? 1 - loc.y : loc.y) * PITCH_WIDTH_M,
});

/**
 * Tirs saisis par un bouton, enregistrés pile dans l'axe à cette distance du
 * but, en mètres : c'est cette position exacte qui les distingue d'un tir de jeu.
 *   - penalty : 6 m ;
 *   - jet franc : 10 m, à partir de la sixième faute ;
 *   - zone défensive : tir depuis sa moitié, sans endroit précis. Compté, jamais
 *     dessiné. 30 m est hors de la vue : aucun appui sur le terrain ne le donne.
 */
export const SPOT_SHOTS = { penalty: 6, freeKick: 10, ownHalf: 30 } as const;
export type SpotShot = keyof typeof SPOT_SHOTS;
export const SPOT_KEYS = Object.keys(SPOT_SHOTS) as SpotShot[];
export const SPOT_LABELS: Record<SpotShot, string> = {
  penalty: 'Penalty',
  freeKick: 'Jet franc',
  ownHalf: 'Zone déf.',
};

/** Penalty et jet franc sont des coups de pied arrêtés : but classé en CPA, sans passeur. */
export const isSetPiece = (spot: SpotShot | null) => spot === 'penalty' || spot === 'freeKick';

export function spotLocation(spot: SpotShot, opponent: boolean): ShotLocation {
  const x = SPOT_SHOTS[spot] / PITCH_LENGTH_M;
  return { x: opponent ? x : 1 - x, y: 0.5 };
}

export function spotOf(loc: ShotLocation, opponent: boolean): SpotShot | null {
  const { depth, across } = toMetres(loc, opponent);
  if (Math.abs(across - PITCH_WIDTH_M / 2) > 1e-3) return null;
  return SPOT_KEYS.find((k) => Math.abs(depth - SPOT_SHOTS[k]) < 1e-3) ?? null;
}

const OUR_SHOTS = ['goal', 'shot_on_target', 'shot'];
const OPPONENT_SHOTS = ['opponent_goal', 'opponent_shot_on_target', 'opponent_shot'];

export const isOpponentShot = (type: string) => OPPONENT_SHOTS.includes(type);
export const isShot = (type: string) => OUR_SHOTS.includes(type) || isOpponentShot(type);

export interface LocatedEvent {
  event_type: string;
  location_x?: number | null;
  location_y?: number | null;
  created_at?: string;
}

/**
 * Avant cette date, les positions viennent de l'ancien écran web, qui ne fixait
 * pas le sens du terrain : on ne sait pas quel but était visé.
 */
const RELIABLE_SINCE = '2026-12-01';

/** Position exploitable d'une action, sinon `null`. */
export function reliableLocation(e: LocatedEvent): ShotLocation | null {
  if (e.location_x == null || e.location_y == null) return null;
  if (e.created_at && e.created_at < RELIABLE_SINCE) return null;
  return { x: e.location_x, y: e.location_y };
}

export interface ShotMark extends ShotLocation {
  kind: 'goal' | 'on' | 'off';
  /** Bouton utilisé à la saisie, `null` pour un endroit touché sur le terrain. */
  spot?: SpotShot | null;
}

/**
 * Le tir cadré apparié à un but n'a jamais de position : seul le but en porte
 * une, donc aucun but n'apparaît deux fois.
 */
export function shotMarks(events: LocatedEvent[], opponent: boolean): ShotMark[] {
  const types = opponent ? OPPONENT_SHOTS : OUR_SHOTS;
  return events.flatMap((e) => {
    const i = types.indexOf(e.event_type);
    const loc = i === -1 ? null : reliableLocation(e);
    if (!loc) return [];
    return [{ ...loc, kind: (['goal', 'on', 'off'] as const)[i], spot: spotOf(loc, opponent) }];
  });
}
