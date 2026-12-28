/**
 * Calculs partagés par le rapport de match et l'Analyse : avec / sans un
 * joueur, jeu à 5, efficacité par zone de tir, duos passeur → buteur.
 *
 * Toutes les fonctions prennent une LISTE DE MATCHS (les actions de chacun) :
 * le rapport en passe un, l'Analyse en passe une saison. Règles pures, sans
 * réseau.
 */

import { buildLineupSegments, type LineupEvent } from './matchRotations';
import {
  PITCH_WIDTH_M,
  PITCH_LENGTH_M,
  SPOT_LABELS,
  isOpponentShot,
  isShot,
  reliableLocation,
  spotOf,
  toMetres,
  type LocatedEvent,
  type ShotLocation,
  type SpotShot,
} from './shotLocation';

export type InsightEvent = LineupEvent & LocatedEvent & { goal_type?: string | null };
export type MatchEvents = InsightEvent[];

const HALVES = [1, 2] as const;
/** Durée réglementaire d'une période. Le chrono, lui, tourne sans arrêt. */
const HALF_SEC = 20 * 60;

const byTime = (a: InsightEvent, b: InsightEvent) =>
  a.half - b.half ||
  a.match_time_seconds - b.match_time_seconds ||
  (a.created_at ?? '').localeCompare(b.created_at ?? '');

// ─── Avec / sans le joueur ───────────────────────────────────────────────────

export interface OnOffSide {
  /** Secondes de chrono. */
  seconds: number;
  /**
   * Secondes ramenées à des périodes de 20 min. Le chrono n'est pas arrêté
   * pendant les coupures : 75 min de chrono valent un match de 40.
   */
  scaled: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface OnOffRow {
  playerId: string;
  matches: number;
  on: OnOffSide;
  off: OnOffSide;
}

const emptySide = (): OnOffSide => ({ seconds: 0, scaled: 0, goalsFor: 0, goalsAgainst: 0 });

/**
 * Seuls les matchs où le joueur est entré comptent : « sans lui » veut dire
 * « pendant qu'il était sur le banc », pas « les soirs où il était absent ».
 */
export function computeOnOff(matches: MatchEvents[]): OnOffRow[] {
  const rows = new Map<string, OnOffRow>();
  matches.forEach((events) => {
    const total = emptySide();
    const on = new Map<string, OnOffSide>();
    const sideOf = (id: string) => {
      let side = on.get(id);
      if (!side) on.set(id, (side = emptySide()));
      return side;
    };

    HALVES.forEach((half) => {
      const segments = buildLineupSegments(events, half);
      const end = segments[segments.length - 1]?.end ?? 0;
      const ratio = HALF_SEC / Math.max(HALF_SEC, end);
      segments.forEach((seg) => {
        const seconds = seg.end - seg.start;
        [total, ...[...new Set(seg.players)].map(sideOf)].forEach((side) => {
          side.seconds += seconds;
          side.scaled += seconds * ratio;
        });
      });
    });

    events.forEach((e) => {
      const key =
        e.event_type === 'goal'
          ? 'goalsFor'
          : e.event_type === 'opponent_goal'
            ? 'goalsAgainst'
            : null;
      if (!key || !e.players_on_field?.length) return;
      total[key]++;
      new Set(e.players_on_field).forEach((id) => sideOf(id)[key]++);
    });

    on.forEach((side, playerId) => {
      if (side.seconds === 0) return;
      let row = rows.get(playerId);
      if (!row) rows.set(playerId, (row = { playerId, matches: 0, on: emptySide(), off: emptySide() }));
      row.matches++;
      (Object.keys(side) as (keyof OnOffSide)[]).forEach((k) => {
        row.on[k] += side[k];
        row.off[k] += total[k] - side[k];
      });
    });
  });
  return [...rows.values()];
}

export const goalDiff = (s: OnOffSide) => s.goalsFor - s.goalsAgainst;

/** Différence de buts ramenée à un match entier de 40 min. */
export const diffPerMatch = (s: OnOffSide) =>
  s.scaled > 0 ? (goalDiff(s) * 2 * HALF_SEC) / s.scaled : 0;

export const onOffGap = (r: OnOffRow) => diffPerMatch(r.on) - diffPerMatch(r.off);

/**
 * Vrai si l'écart dépasse deux fois l'incertitude due au petit nombre de buts
 * (loi de Poisson). En dessous, le hasard suffit à l'expliquer.
 */
export function isGapSolid(r: OnOffRow): boolean {
  const variance = (s: OnOffSide) =>
    s.scaled > 0 ? ((s.goalsFor + s.goalsAgainst) * (2 * HALF_SEC) ** 2) / s.scaled ** 2 : Infinity;
  return Math.abs(onOffGap(r)) > 2 * Math.sqrt(variance(r.on) + variance(r.off));
}

// ─── Jeu à 5 (gardien volant) ────────────────────────────────────────────────

export const POWER_PLAY = {
  us: { start: 'power_play_start', end: 'power_play_end' },
  opponent: { start: 'opponent_power_play_start', end: 'opponent_power_play_end' },
} as const;
export type PowerPlaySide = keyof typeof POWER_PLAY;
export const POWER_PLAY_SIDES: PowerPlaySide[] = ['us', 'opponent'];

export interface PowerPlayStats {
  periods: number;
  seconds: number;
  goalsFor: number;
  goalsAgainst: number;
}

/**
 * `side` = l'équipe qui joue avec un gardien volant. Une période jamais
 * arrêtée se termine à la dernière action de la mi-temps.
 */
export function computePowerPlay(matches: MatchEvents[], side: PowerPlaySide): PowerPlayStats {
  const { start, end } = POWER_PLAY[side];
  const out: PowerPlayStats = { periods: 0, seconds: 0, goalsFor: 0, goalsAgainst: 0 };
  matches.forEach((events) =>
    HALVES.forEach((half) => {
      const list = events.filter((e) => e.half === half).sort(byTime);
      let since: number | null = null;
      list.forEach((e) => {
        if (e.event_type === start && since === null) {
          since = e.match_time_seconds;
          out.periods++;
        } else if (since === null) {
          return;
        } else if (e.event_type === end) {
          out.seconds += e.match_time_seconds - since;
          since = null;
        } else if (e.event_type === 'goal') out.goalsFor++;
        else if (e.event_type === 'opponent_goal') out.goalsAgainst++;
      });
      if (since !== null) out.seconds += list[list.length - 1].match_time_seconds - since;
    })
  );
  return out;
}

/** Jeu à 5 en cours, d'après les actions déjà saisies dans la mi-temps. */
export function activePowerPlay(
  events: { event_type: string; half: number; match_time_seconds: number }[],
  half: number
): { side: PowerPlaySide; since: number } | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.half !== half) continue;
    for (const side of POWER_PLAY_SIDES) {
      if (e.event_type === POWER_PLAY[side].end) return null;
      if (e.event_type === POWER_PLAY[side].start) return { side, since: e.match_time_seconds };
    }
  }
  return null;
}

// ─── Efficacité par zone de tir ──────────────────────────────────────────────

export type ShotZone = 'area' | 'left' | 'axis' | 'right' | 'far' | SpotShot;

/** De cette distance à la ligne médiane, le tir est « de loin ». Derrière : zone défensive. */
export const FAR_M = 12;
/** Limites du couloir central, en mètres depuis la touche gauche du tireur. */
export const AXIS_M = [PITCH_WIDTH_M / 3, (2 * PITCH_WIDTH_M) / 3] as const;
const POSTS_M = [8.5, 11.5] as const;
const AREA_M = 6;

export function shotZone(loc: ShotLocation, opponent: boolean): ShotZone {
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

export interface ZoneStat {
  goals: number;
  shots: number;
}

export interface ZoneStats {
  zones: Record<ShotZone, ZoneStat>;
  located: number;
  /** Tous les tirs, placés ou non. Un but et son tir cadré comptent pour un. */
  total: number;
}

export function computeShotZones(matches: MatchEvents[], opponent: boolean): ZoneStats {
  const empty = (): ZoneStat => ({ goals: 0, shots: 0 });
  const out: ZoneStats = {
    zones: {
      area: empty(),
      left: empty(),
      axis: empty(),
      right: empty(),
      far: empty(),
      penalty: empty(),
      freeKick: empty(),
      ownHalf: empty(),
    },
    located: 0,
    total: 0,
  };
  matches.flat().forEach((e) => {
    if (!isShot(e.event_type) || isOpponentShot(e.event_type) !== opponent) return;
    const isGoal = e.event_type.endsWith('goal');
    // Un but écrit aussi son tir cadré : il est déjà compté par celui-ci.
    if (!isGoal) out.total++;
    const loc = reliableLocation(e);
    if (!loc) return;
    const zone = out.zones[shotZone(loc, opponent)];
    zone.shots++;
    if (isGoal) zone.goals++;
    out.located++;
  });
  out.total = Math.max(out.total, out.located);
  return out;
}

/** Parmi les buts sur CPA, ceux marqués sur penalty et sur jet franc. */
export function computeSetPieceGoals(matches: MatchEvents[], opponent: boolean) {
  const out = { penalty: 0, freeKick: 0 };
  matches.flat().forEach((e) => {
    if (e.event_type !== (opponent ? 'opponent_goal' : 'goal') || e.goal_type !== 'cpa') return;
    const loc = reliableLocation(e);
    const spot = loc && spotOf(loc, opponent);
    if (spot === 'penalty' || spot === 'freeKick') out[spot]++;
  });
  return out;
}

/** « Penalty 3 · Jet franc 1 · Autres 5 », ou `null` s'il n'y a rien à détailler. */
export function setPieceDetail(matches: MatchEvents[], opponent: boolean, cpaTotal: number) {
  const g = computeSetPieceGoals(matches, opponent);
  if (g.penalty + g.freeKick === 0) return null;
  return [
    [SPOT_LABELS.penalty, g.penalty] as const,
    [SPOT_LABELS.freeKick, g.freeKick] as const,
    ['Autres', Math.max(0, cpaTotal - g.penalty - g.freeKick)] as const,
  ]
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${label} ${n}`)
    .join(' · ');
}

// ─── Duos passeur → buteur ───────────────────────────────────────────────────

/**
 * Écart maximal entre une passe décisive et son but. Avant l'étape « passeur »,
 * la passe se saisissait à part, quelques secondes après le but.
 */
const ASSIST_GAP_SEC = 30;

export interface AssistDuo {
  passerId: string;
  scorerId: string;
  goals: number;
}

/** Relie chaque passe au but le plus proche. Un but n'a qu'un passeur. */
export function computeAssistDuos(matches: MatchEvents[]): { duos: AssistDuo[]; unassisted: number } {
  const duos = new Map<string, AssistDuo>();
  let unassisted = 0;
  matches.forEach((events) => {
    const goals = events.filter((e) => e.event_type === 'goal');
    const pairs = events
      .filter((e) => e.event_type === 'assist' && e.player_id)
      .flatMap((assist) =>
        goals
          .filter((g) => g.half === assist.half && g.player_id !== assist.player_id)
          .map((goal) => ({
            assist,
            goal,
            gap: Math.abs(goal.match_time_seconds - assist.match_time_seconds),
          }))
      )
      .filter((p) => p.gap <= ASSIST_GAP_SEC)
      .sort((a, b) => a.gap - b.gap);
    const used = new Set<InsightEvent>();
    let linked = 0;
    pairs.forEach(({ assist, goal }) => {
      if (used.has(assist) || used.has(goal)) return;
      used.add(assist).add(goal);
      linked++;
      if (!goal.player_id) return;
      const key = `${assist.player_id}>${goal.player_id}`;
      const duo = duos.get(key);
      if (duo) duo.goals++;
      else duos.set(key, { passerId: assist.player_id!, scorerId: goal.player_id, goals: 1 });
    });
    unassisted += goals.length - linked;
  });
  return { duos: [...duos.values()].sort((a, b) => b.goals - a.goals), unassisted };
}
