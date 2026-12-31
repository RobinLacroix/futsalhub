/** Efficacité par zone de tir : mêmes zones et mêmes règles que mobile/lib/matchInsights.ts. */
import {
  PITCH_LENGTH_M, PITCH_WIDTH_M, isOpponentShot, isShot, reliableLocation, spotOf, toMetres,
  type LocatedEvent, type ShotLocation, type SpotShot,
} from '@/lib/shotLocation';

export type ShotZone = 'area' | 'left' | 'axis' | 'right' | 'far' | SpotShot;

/** Au-delà de cette distance, le tir est « de loin ». Derrière la ligne médiane : zone défensive. */
export const FAR_M = 12;
/** Limites du couloir central, en mètres depuis la touche gauche du tireur. */
export const AXIS_M = [PITCH_WIDTH_M / 3, (2 * PITCH_WIDTH_M) / 3] as const;
const POSTS_M = [8.5, 11.5] as const;
const AREA_M = 6;

function shotZone(loc: ShotLocation, opponent: boolean): ShotZone {
  const spot = spotOf(loc, opponent);
  if (spot) return spot;
  const { depth, across } = toMetres(loc, opponent);
  if (depth > PITCH_LENGTH_M / 2) return 'ownHalf';
  // Surface : à moins de 6 m du but, poteaux compris.
  const toGoal = Math.hypot(Math.max(POSTS_M[0] - across, 0, across - POSTS_M[1]), depth);
  if (toGoal <= AREA_M) return 'area';
  if (depth > FAR_M) return 'far';
  return across < AXIS_M[0] ? 'left' : across > AXIS_M[1] ? 'right' : 'axis';
}

export interface ZoneStat { goals: number; shots: number }

export interface ZoneStats {
  zones: Record<ShotZone, ZoneStat>;
  located: number;
  /** Tous les tirs, placés ou non. Un but et son tir cadré comptent pour un. */
  total: number;
}

export function computeShotZones(events: LocatedEvent[], opponent: boolean): ZoneStats {
  const empty = (): ZoneStat => ({ goals: 0, shots: 0 });
  const out: ZoneStats = {
    zones: {
      area: empty(), left: empty(), axis: empty(), right: empty(), far: empty(),
      penalty: empty(), freeKick: empty(), ownHalf: empty(),
    },
    located: 0,
    total: 0,
  };
  for (const e of events) {
    if (!isShot(e.event_type) || isOpponentShot(e.event_type) !== opponent) continue;
    const isGoal = e.event_type.endsWith('goal');
    // Un but écrit aussi son tir cadré : il est déjà compté par celui-ci.
    if (!isGoal) out.total++;
    const loc = reliableLocation(e);
    if (!loc) continue;
    const zone = out.zones[shotZone(loc, opponent)];
    zone.shots++;
    if (isGoal) zone.goals++;
    out.located++;
  }
  out.total = Math.max(out.total, out.located);
  return out;
}
