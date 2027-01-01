/**
 * Indicateurs du tableau de bord Analyse : calcul pur, sans affichage.
 *
 * Deux populations à ne pas confondre : les résultats portent sur tous les
 * matchs joués, le reste sur les seuls matchs suivis en direct.
 */
import type { GoalType, Match, MatchEvent, Player } from '@/types';
import { buildLineupSegments } from '@/lib/matchRotations';

export type Result = 'W' | 'D' | 'L';
export type HalfTime = 'lead' | 'tie' | 'trail';

/** Buts par type ; `unknown` : au score, mais non suivis ou sans type relevé. */
export type GoalSplit = Record<GoalType | 'unknown', number>;

export interface MatchRow {
  id: string;
  title: string;
  date: string;
  competition: string;
  location: string;
  scored: number;
  conceded: number;
  result: Result;
  scoredByType: GoalSplit;
  concededByType: GoalSplit;
  tracked: boolean;
  shots: number;
  shotsOnTarget: number;
  opponentShots: number;
  opponentShotsOnTarget: number;
  recoveries: number;
  ballLosses: number;
  /** `null` : buts suivis incomplets par rapport au score, scénario inconnu. */
  scenario: { first: 'us' | 'them' | null; halfTime: HalfTime; halfTimeScore: string } | null;
}

export interface WinRecord { wins: number; total: number }

export interface GoalkeeperRow {
  playerId: string;
  shotsFaced: number;
  goalsConceded: number;
}

export interface GoalTypeRow { key: GoalType; label: string; scored: number; conceded: number }

const GOAL_TYPE_LABELS: Record<GoalType, string> = { offensive: 'Phase offensive', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };

/** Buts marqués et encaissés par type, sur les matchs retenus. */
export function countGoalsByType(eventsByMatch: Record<string, MatchEvent[]>, matchIds: Set<string>): GoalTypeRow[] {
  const events = Object.entries(eventsByMatch).flatMap(([id, list]) => (matchIds.has(id) ? list : []));
  const count = (key: GoalType, type: string) => events.filter((e) => e.event_type === type && e.goal_type === key).length;
  return (Object.keys(GOAL_TYPE_LABELS) as GoalType[]).map((key) => ({
    key, label: GOAL_TYPE_LABELS[key], scored: count(key, 'goal'), conceded: count(key, 'opponent_goal'),
  }));
}

export interface TeamDashboard {
  /** Matchs joués, du plus ancien au plus récent. */
  matches: MatchRow[];
  trackedCount: number;
  /** Seuil de buts encaissés : la moyenne de l'équipe, arrondie en dessous. */
  threshold: { value: number; below: WinRecord; above: WinRecord };
  /** Huit quarts de mi-temps, dans l'ordre du match. */
  periods: { scored: number; conceded: number }[];
  efficiency: {
    shots: number; shotsOnTarget: number; goals: number;
    opponentShots: number; opponentShotsOnTarget: number; opponentGoals: number;
    recoveries: number; ballLosses: number;
  };
  scenarios: {
    known: number;
    first: Record<'us' | 'them', WinRecord>;
    halfTime: Record<HalfTime, WinRecord>;
  };
  goalkeepers: GoalkeeperRow[];
}

export const PERIOD_LABELS = [
  'Début de match', '1re période, 2e quart', '1re période, 3e quart', 'Fin de 1re période',
  'Retour des vestiaires', '2e période, 2e quart', '2e période, 3e quart', 'Fin de match',
] as const;

const QUARTERS = 4;

const recordOf = (rows: MatchRow[]): WinRecord => ({
  wins: rows.filter((r) => r.result === 'W').length,
  total: rows.length,
});

function splitByType(events: MatchEvent[], eventType: 'goal' | 'opponent_goal', total: number): GoalSplit {
  const split: GoalSplit = { offensive: 0, transition: 0, cpa: 0, superiority: 0, unknown: 0 };
  let typed = 0;
  for (const e of events) {
    if (e.event_type !== eventType || !e.goal_type || !(e.goal_type in split)) continue;
    split[e.goal_type]++;
    typed++;
  }
  split.unknown = Math.max(0, total - typed);
  return split;
}

function scenarioOf(events: MatchEvent[], scored: number, conceded: number): MatchRow['scenario'] {
  const goals = events
    .filter((e) => e.event_type === 'goal' || e.event_type === 'opponent_goal')
    .sort((a, b) => a.half - b.half || a.match_time_seconds - b.match_time_seconds);
  const ours = goals.filter((e) => e.event_type === 'goal').length;
  if (events.length === 0 || ours !== scored || goals.length - ours !== conceded) return null;
  const firstHalf = goals.filter((e) => e.half === 1);
  const f = firstHalf.filter((e) => e.event_type === 'goal').length;
  const a = firstHalf.length - f;
  return {
    first: goals.length === 0 ? null : goals[0].event_type === 'goal' ? 'us' : 'them',
    halfTime: f > a ? 'lead' : f < a ? 'trail' : 'tie',
    halfTimeScore: `${f}-${a}`,
  };
}

export function buildTeamDashboard(
  filteredMatches: Match[],
  eventsByMatch: Record<string, MatchEvent[]>,
  players: Player[],
): TeamDashboard {
  const goalkeeperIds = new Set(
    players.filter((p) => (p.position ?? '').toLowerCase().startsWith('gardien')).map((p) => p.id),
  );
  const periods = Array.from({ length: QUARTERS * 2 }, () => ({ scored: 0, conceded: 0 }));
  const keepers = new Map<string, GoalkeeperRow>();

  const matches = filteredMatches
    // Un match à venir porte 0-0 en base : seule la date dit s'il est joué.
    .filter((m) => new Date(m.date).getTime() <= Date.now())
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map((m): MatchRow => {
      const events = eventsByMatch[m.id] ?? [];
      const count = (type: string) => events.filter((e) => e.event_type === type).length;
      const scored = m.score_team ?? 0;
      const conceded = m.score_opponent ?? 0;

      for (const half of [1, 2]) {
        const inHalf = events.filter((e) => e.half === half);
        // Chrono continu : la mi-temps dure jusqu'à son dernier événement (cf. lib/matchMomentum.ts).
        const duration = Math.max(1, ...inHalf.map((e) => e.match_time_seconds));
        const segments = buildLineupSegments(events, half);
        for (const e of inHalf) {
          const isGoal = e.event_type === 'goal';
          const isConceded = e.event_type === 'opponent_goal';
          if (isGoal || isConceded) {
            const quarter = Math.min(QUARTERS - 1, Math.floor((e.match_time_seconds / duration) * QUARTERS));
            periods[(half - 1) * QUARTERS + quarter][isGoal ? 'scored' : 'conceded']++;
          }
          if (isConceded || e.event_type === 'opponent_shot_on_target') {
            const onField = Array.isArray(e.players_on_field) && e.players_on_field.length > 0
              ? e.players_on_field
              : segments.find((s) => e.match_time_seconds >= s.start && e.match_time_seconds <= s.end)?.players ?? [];
            const keeperId = onField.find((id) => goalkeeperIds.has(id));
            if (keeperId) {
              const row = keepers.get(keeperId) ?? { playerId: keeperId, shotsFaced: 0, goalsConceded: 0 };
              if (isConceded) row.goalsConceded++;
              else row.shotsFaced++;
              keepers.set(keeperId, row);
            }
          }
        }
      }

      return {
        id: m.id,
        title: m.title || m.opponent_team || 'Match',
        date: String(m.date),
        competition: m.competition ?? '',
        location: m.location ?? '',
        scored,
        conceded,
        result: scored > conceded ? 'W' : scored < conceded ? 'L' : 'D',
        scoredByType: splitByType(events, 'goal', scored),
        concededByType: splitByType(events, 'opponent_goal', conceded),
        tracked: events.length > 0,
        shots: count('shot') + count('shot_on_target'),
        shotsOnTarget: count('shot_on_target'),
        opponentShots: count('opponent_shot') + count('opponent_shot_on_target'),
        opponentShotsOnTarget: count('opponent_shot_on_target'),
        recoveries: count('recovery'),
        ballLosses: count('ball_loss'),
        scenario: scenarioOf(events, scored, conceded),
      };
    });

  const tracked = matches.filter((m) => m.tracked);
  const sum = (key: 'shots' | 'shotsOnTarget' | 'opponentShots' | 'opponentShotsOnTarget' | 'recoveries' | 'ballLosses') =>
    tracked.reduce((s, m) => s + m[key], 0);
  const known = matches.filter((m) => m.scenario !== null);
  const conceded = matches.reduce((s, m) => s + m.conceded, 0);
  const threshold = Math.max(1, Math.floor(conceded / Math.max(1, matches.length)));

  return {
    matches,
    trackedCount: tracked.length,
    threshold: {
      value: threshold,
      below: recordOf(matches.filter((m) => m.conceded <= threshold)),
      above: recordOf(matches.filter((m) => m.conceded > threshold)),
    },
    periods,
    efficiency: {
      shots: sum('shots'),
      shotsOnTarget: sum('shotsOnTarget'),
      goals: periods.reduce((s, p) => s + p.scored, 0),
      opponentShots: sum('opponentShots'),
      opponentShotsOnTarget: sum('opponentShotsOnTarget'),
      opponentGoals: periods.reduce((s, p) => s + p.conceded, 0),
      recoveries: sum('recoveries'),
      ballLosses: sum('ballLosses'),
    },
    scenarios: {
      known: known.length,
      first: {
        us: recordOf(known.filter((m) => m.scenario?.first === 'us')),
        them: recordOf(known.filter((m) => m.scenario?.first === 'them')),
      },
      halfTime: {
        lead: recordOf(known.filter((m) => m.scenario?.halfTime === 'lead')),
        tie: recordOf(known.filter((m) => m.scenario?.halfTime === 'tie')),
        trail: recordOf(known.filter((m) => m.scenario?.halfTime === 'trail')),
      },
    },
    goalkeepers: [...keepers.values()].sort((a, b) => b.shotsFaced - a.shotsFaced),
  };
}

/** Part des tirs cadrés convertis, en %. `null` sans tir cadré relevé. */
export function conversion(goals: number, shotsOnTarget: number): number | null {
  return shotsOnTarget > 0 ? Math.min(100, Math.round((goals / shotsOnTarget) * 100)) : null;
}

// ─── À retenir ────────────────────────────────────────────────────────────────

export interface Signal { kind: 'type' | 'period' | 'efficiency'; tone: 'alert' | 'strength'; title: string; body: string }

const MIN_TRACKED = 4;
const MIN_PERIOD_GAP = 3;
const MIN_CONVERSION_GAP = 5;

/** Les écarts qui se travaillent à l'entraînement, points faibles d'abord. */
export function buildSignals(d: TeamDashboard, goalsByType: GoalTypeRow[]): Signal[] {
  if (d.trackedCount < MIN_TRACKED) return [];
  const alerts: Signal[] = [];
  const strengths: Signal[] = [];
  const gap = (r: { scored: number; conceded: number }) => r.scored - r.conceded;

  const types = [...goalsByType].sort((a, b) => gap(a) - gap(b));
  const worstType = types[0];
  if (worstType && gap(worstType) < 0) {
    alerts.push({
      kind: 'type',
      tone: 'alert',
      title: `${worstType.label} défavorable`,
      body: `${worstType.conceded} encaissés pour ${worstType.scored} marqués`,
    });
  }

  const periods = d.periods.map((p, i) => ({ ...p, label: PERIOD_LABELS[i] })).sort((a, b) => gap(a) - gap(b));
  if (gap(periods[0]) <= -MIN_PERIOD_GAP) {
    alerts.push({
      kind: 'period',
      tone: 'alert',
      title: periods[0].label,
      body: `${periods[0].conceded} encaissés pour ${periods[0].scored} marqués`,
    });
  }

  const e = d.efficiency;
  const ours = conversion(e.goals, e.shotsOnTarget);
  const theirs = conversion(e.opponentGoals, e.opponentShotsOnTarget);
  if (ours !== null && theirs !== null && Math.abs(theirs - ours) >= MIN_CONVERSION_GAP) {
    const worse = theirs > ours;
    (worse ? alerts : strengths).push({
      kind: 'efficiency',
      tone: worse ? 'alert' : 'strength',
      title: worse ? 'Adversaire plus efficace' : 'Plus efficaces que l’adversaire',
      body: `Tirs cadrés convertis : ${theirs} % pour lui, ${ours} % pour nous`,
    });
  }

  const best = periods[periods.length - 1];
  if (gap(best) >= MIN_PERIOD_GAP) {
    strengths.push({ kind: 'period', tone: 'strength', title: best.label, body: `${best.scored} marqués, ${best.conceded} encaissés` });
  }
  const bestType = types[types.length - 1];
  if (bestType && gap(bestType) >= MIN_PERIOD_GAP) {
    strengths.push({ kind: 'type', tone: 'strength', title: bestType.label, body: `${bestType.scored} marqués, ${bestType.conceded} encaissés` });
  }

  return [...alerts, ...strengths];
}

/** Lecture d'un bilan : gagné trois fois sur cinq ou plus, moins de deux sur cinq, ou entre les deux. */
export const winTone = (r: WinRecord): 'good' | 'mid' | 'bad' => {
  const rate = r.total > 0 ? r.wins / r.total : 0;
  return rate >= 0.6 ? 'good' : rate < 0.4 ? 'bad' : 'mid';
};
