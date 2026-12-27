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

const OUR_SHOTS = ['goal', 'shot_on_target', 'shot'];
const OPPONENT_SHOTS = ['opponent_goal', 'opponent_shot_on_target', 'opponent_shot'];

export const isOpponentShot = (type: string) => OPPONENT_SHOTS.includes(type);
export const isShot = (type: string) => OUR_SHOTS.includes(type) || isOpponentShot(type);

export interface LocatedEvent {
  event_type: string;
  location_x?: number | null;
  location_y?: number | null;
}

export interface ShotMark extends ShotLocation {
  kind: 'goal' | 'on' | 'off';
}

/**
 * Le tir cadré apparié à un but n'a jamais de position : seul le but en porte
 * une, donc aucun but n'apparaît deux fois.
 */
export function shotMarks(events: LocatedEvent[], opponent: boolean): ShotMark[] {
  const types = opponent ? OPPONENT_SHOTS : OUR_SHOTS;
  return events.flatMap((e) => {
    const i = types.indexOf(e.event_type);
    if (i === -1 || e.location_x == null || e.location_y == null) return [];
    return [{ x: e.location_x, y: e.location_y, kind: (['goal', 'on', 'off'] as const)[i] }];
  });
}
