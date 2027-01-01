// GÉNÉRÉ par mobile/scripts/sync-session-sheet.mjs depuis lib/matchReport.ts. Ne pas modifier.
/**
 * Rapport de match : tout ce que l'écran et le PDF affichent, calculé à partir des
 * actions saisies. Règles pures, sans réseau ni affichage.
 *
 * Le temps est continu : la 2e période commence à la dernière action de la 1re
 * (même règle que `halfDurationsMinutes` dans matchMomentum.ts).
 */
import { buildLineupSegments, buildStints } from './matchRotations';
import type { SessionTheme } from './sessionPlan';
import type { GoalType, Match, MatchEvent, Player } from '../types';

export type Side = 'us' | 'them';
export const REPORT_GOAL_TYPES: readonly GoalType[] = ['offensive', 'transition', 'cpa', 'superiority'];
export const REPORT_GOAL_LABELS: Record<GoalType, string> = { offensive: 'Phase offensive', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };

/** Une action sur la frise. `at` : secondes depuis le coup d'envoi. */
export interface FilmMark {
  id: string;
  at: number;
  kind: 'on' | 'off' | 'loss' | 'recovery' | 'yellow' | 'red';
  side: Side;
  playerId: string | null;
  /** Joueurs sur le terrain à ce moment, d'après l'action elle-même. */
  onField: string[];
}

export interface FilmGoal {
  id: string;
  at: number;
  side: Side;
  score: string;
  type: GoalType | null;
  scorerId: string | null;
  assistId: string | null;
  onField: string[];
}

export interface PlayerLine {
  id: string;
  name: string;
  number: number | null;
  keeper: boolean;
  stints: { start: number; end: number }[];
  seconds: number;
  goalsFor: number; goalsAgainst: number;
  shotsFor: number; shotsAgainst: number;
  goals: number; assists: number; onTarget: number; offTarget: number;
  recoveries: number; losses: number; yellow: number; red: number;
  /** Gardien : tirs cadrés subis et buts encaissés, lui sur le terrain. */
  faced: number;
}

export interface Lineup {
  key: string;
  playerIds: string[];
  seconds: number;
  goalsFor: number; goalsAgainst: number; shotsFor: number; shotsAgainst: number;
}

export interface SideTotals { shots: number; onTarget: number; goals: number }
export interface Totals { us: SideTotals; them: SideTotals; recoveries: number; losses: number }

export interface SeasonAverage extends Totals {
  matches: number;
  concededByType: Record<GoalType, number>;
}

export interface MatchReport {
  tracked: boolean;
  duration: number;
  halfTime: number;
  marks: FilmMark[];
  goals: FilmGoal[];
  players: PlayerLine[];
  lineups: Lineup[];
  total: Totals;
  halves: [Totals, Totals];
  types: { key: GoalType; scored: number; conceded: number }[];
  /** Buts encaissés juste après une perte de balle notée. */
  punished: FilmGoal[];
  /** Nos buts juste après une récupération notée. */
  rewarded: FilmGoal[];
  /** Écarts à corriger avant de diffuser. */
  checks: string[];
}

const SHOT_TYPES: Record<string, { side: Side; on: boolean }> = {
  shot: { side: 'us', on: false },
  shot_on_target: { side: 'us', on: true },
  opponent_shot: { side: 'them', on: false },
  opponent_shot_on_target: { side: 'them', on: true },
};
const MARK_TYPES: Record<string, FilmMark['kind']> = { ball_loss: 'loss', recovery: 'recovery', yellow_card: 'yellow', red_card: 'red' };

/** Une perte ou une récupération « mène » à un but dans ce délai. */
export const SWING_SEC = 15;
/** Le staff saisit parfois le but avant la perte qui l'a causé. */
const ENTRY_LAG_SEC = 5;
const ASSIST_GAP_SEC = 30;
const FALLBACK_HALF_SEC = 20 * 60;

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
export const conversionRate = (s: SideTotals) => (s.onTarget > 0 ? Math.min(100, Math.round((s.goals / s.onTarget) * 100)) : null);
export const minuteOf = (at: number) => `${Math.floor(at / 60) + 1}'`;
export const isKeeper = (p: Pick<Player, 'position'> | undefined) => (p?.position ?? '').toLowerCase().startsWith('gardien');

const byTime = (a: MatchEvent, b: MatchEvent) =>
  a.half - b.half || a.match_time_seconds - b.match_time_seconds || (a.created_at ?? '').localeCompare(b.created_at ?? '');

/**
 * Tirs d'une liste d'actions. Nos buts écrivent déjà leur tir cadré. Côté adverse,
 * l'historique saisi sur le web n'a pas cette paire : un but sans tir cadré à la
 * même seconde en vaut un.
 */
function unpairedOpponentGoals(events: MatchEvent[]): MatchEvent[] {
  const key = (e: MatchEvent) => `${e.half}:${e.match_time_seconds}`;
  const free = events.filter((e) => e.event_type === 'opponent_shot_on_target').map(key);
  return events.filter((e) => {
    if (e.event_type !== 'opponent_goal') return false;
    const i = free.indexOf(key(e));
    if (i >= 0) free.splice(i, 1);
    return i < 0;
  });
}

function totalsOf(events: MatchEvent[]): Totals {
  const count = (type: string) => events.filter((e) => e.event_type === type).length;
  const themOn = count('opponent_shot_on_target') + unpairedOpponentGoals(events).length;
  return {
    us: { shots: count('shot') + count('shot_on_target'), onTarget: count('shot_on_target'), goals: count('goal') },
    them: { shots: count('opponent_shot') + themOn, onTarget: themOn, goals: count('opponent_goal') },
    recoveries: count('recovery'),
    losses: count('ball_loss'),
  };
}

function matchPlayers(match: Match): { id: string; time_played?: number }[] {
  const raw: unknown = typeof match.players === 'string' ? JSON.parse(match.players || '[]') : match.players;
  return Array.isArray(raw) ? raw : [];
}

export const convokedIds = (match: Match): string[] => matchPlayers(match).map((p) => p.id);

export function buildMatchReport(match: Match, rawEvents: MatchEvent[], players: Player[]): MatchReport {
  const events = [...rawEvents].sort(byTime);
  const playerById = new Map(players.map((p) => [p.id, p]));
  const lengthOf = (half: number) => Math.max(0, ...events.filter((e) => e.half === half).map((e) => e.match_time_seconds)) || FALLBACK_HALF_SEC;
  const halfTime = lengthOf(1);
  const duration = halfTime + lengthOf(2);
  const at = (e: MatchEvent) => (e.half === 2 ? halfTime : 0) + e.match_time_seconds;

  // Chaque passe décisive va au but le plus proche dans la même période.
  const assistOf = new Map<string, string>();
  for (const a of events.filter((e) => e.event_type === 'assist' && e.player_id)) {
    const goal = events
      .filter((g) => g.event_type === 'goal' && g.half === a.half && g.player_id !== a.player_id && !assistOf.has(g.id))
      .map((g) => ({ g, gap: Math.abs(g.match_time_seconds - a.match_time_seconds) }))
      .filter(({ gap }) => gap <= ASSIST_GAP_SEC)
      .sort((x, y) => x.gap - y.gap)[0];
    if (goal) assistOf.set(goal.g.id, a.player_id!);
  }

  const marks: FilmMark[] = [];
  const goals: FilmGoal[] = [];
  const score = { us: 0, them: 0 };
  const extraOnTarget = new Set(unpairedOpponentGoals(events).map((e) => e.id));
  for (const e of events) {
    const playerId = e.player_id ?? null;
    const onField = e.players_on_field ?? [];
    const shot = SHOT_TYPES[e.event_type];
    if (shot) marks.push({ id: e.id, at: at(e), kind: shot.on ? 'on' : 'off', side: shot.side, playerId, onField });
    if (extraOnTarget.has(e.id)) marks.push({ id: `${e.id}-on`, at: at(e), kind: 'on', side: 'them', playerId: null, onField });
    if (MARK_TYPES[e.event_type]) marks.push({ id: e.id, at: at(e), kind: MARK_TYPES[e.event_type], side: 'us', playerId, onField });
    if (e.event_type !== 'goal' && e.event_type !== 'opponent_goal') continue;
    const side: Side = e.event_type === 'goal' ? 'us' : 'them';
    score[side]++;
    goals.push({ id: e.id, at: at(e), side, score: `${score.us}-${score.them}`, type: e.goal_type ?? null, scorerId: side === 'us' ? playerId : null, assistId: assistOf.get(e.id) ?? null, onField });
  }

  // ── Joueurs ────────────────────────────────────────────────────────────────
  const stintsByHalf = [1, 2].map((half) => buildStints(events, half));
  const savedTime = new Map(matchPlayers(match).map((p) => [p.id, p.time_played ?? 0]));
  const ids = new Set([
    ...stintsByHalf.flatMap((m) => [...m.keys()]),
    ...events.flatMap((e) => (e.player_id ? [e.player_id] : [])),
    ...[...savedTime].filter(([, t]) => t > 0).map(([id]) => id),
  ]);
  const lines = [...ids].map((id): PlayerLine => {
    const p = playerById.get(id);
    const own = (type: string) => events.filter((e) => e.player_id === id && e.event_type === type).length;
    const on = totalsOf(events.filter((e) => e.players_on_field?.includes(id)));
    const stints = stintsByHalf.flatMap((m, i) => (m.get(id) ?? []).map((s) => ({ start: s.start + i * halfTime, end: s.end + i * halfTime })));
    return {
      id,
      name: p ? `${p.first_name} ${p.last_name}` : 'Joueur retiré',
      number: p?.number ?? null,
      keeper: isKeeper(p),
      stints,
      // Le chrono de la saisie est plus juste que les relais reconstruits.
      seconds: savedTime.get(id) || stints.reduce((sum, s) => sum + s.end - s.start, 0),
      goalsFor: on.us.goals, goalsAgainst: on.them.goals, shotsFor: on.us.shots, shotsAgainst: on.them.shots,
      goals: own('goal'), assists: own('assist'), onTarget: own('shot_on_target'), offTarget: own('shot'),
      recoveries: own('recovery'), losses: own('ball_loss'), yellow: own('yellow_card'), red: own('red_card'),
      faced: on.them.onTarget,
    };
  }).sort((a, b) => Number(b.keeper) - Number(a.keeper) || b.seconds - a.seconds);

  // ── Quatuors ───────────────────────────────────────────────────────────────
  const lineups = new Map<string, Lineup>();
  const lineupOf = (onField: string[] | undefined) => {
    const four = [...new Set(onField ?? [])].filter((id) => !isKeeper(playerById.get(id))).sort();
    if (four.length !== 4) return null;
    const key = four.join('|');
    let row = lineups.get(key);
    if (!row) lineups.set(key, (row = { key, playerIds: four, seconds: 0, goalsFor: 0, goalsAgainst: 0, shotsFor: 0, shotsAgainst: 0 }));
    return row;
  };
  for (const half of [1, 2]) for (const s of buildLineupSegments(events, half)) {
    const row = lineupOf(s.players);
    if (row) row.seconds += s.end - s.start;
  }
  for (const e of events) {
    const row = lineupOf(e.players_on_field);
    if (!row) continue;
    const shot = SHOT_TYPES[e.event_type];
    if (shot) row[shot.side === 'us' ? 'shotsFor' : 'shotsAgainst']++;
    if (extraOnTarget.has(e.id)) row.shotsAgainst++;
    if (e.event_type === 'goal') row.goalsFor++;
    if (e.event_type === 'opponent_goal') row.goalsAgainst++;
  }

  // ── Bascules ───────────────────────────────────────────────────────────────
  const sameHalf = (a: number, b: number) => a <= halfTime === b <= halfTime;
  const after = (kind: FilmMark['kind'], side: Side) => goals.filter((g) => g.side === side && marks.some((m) => m.kind === kind && sameHalf(m.at, g.at) && g.at - m.at >= -ENTRY_LAG_SEC && g.at - m.at <= SWING_SEC));

  // ── Contrôles ──────────────────────────────────────────────────────────────
  const checks: string[] = [];
  if (events.length > 0) {
    if (score.us !== match.score_team || score.them !== match.score_opponent) checks.push(`Score ${match.score_team}-${match.score_opponent}, mais ${score.us}-${score.them} dans les actions saisies`);
    const untyped = goals.filter((g) => !g.type).length;
    if (untyped > 0) checks.push(`${plural(untyped, 'but')} sans type`);
    const alone = goals.filter((g) => g.side === 'us' && !g.assistId).length;
    if (score.us > 0 && alone === score.us) checks.push('Aucun passeur renseigné');
  }

  return {
    tracked: events.length > 0,
    duration, halfTime, marks, goals,
    players: lines,
    lineups: [...lineups.values()].filter((l) => l.seconds > 0).sort((a, b) => b.seconds - a.seconds),
    total: totalsOf(events),
    halves: [totalsOf(events.filter((e) => e.half === 1)), totalsOf(events.filter((e) => e.half === 2))],
    types: REPORT_GOAL_TYPES.map((key) => ({
      key,
      scored: goals.filter((g) => g.side === 'us' && g.type === key).length,
      conceded: goals.filter((g) => g.side === 'them' && g.type === key).length,
    })),
    punished: after('loss', 'them'),
    rewarded: after('recovery', 'us'),
    checks,
  };
}

/** Moyenne par match des matchs suivis en direct, celui du rapport exclu. */
export function seasonAverage(eventsByMatch: MatchEvent[][]): SeasonAverage | null {
  const lists = eventsByMatch.filter((l) => l.length > 0);
  if (lists.length === 0) return null;
  const all = lists.map(totalsOf);
  const mean = (pick: (t: Totals) => number) => all.reduce((sum, t) => sum + pick(t), 0) / all.length;
  const side = (s: Side): SideTotals => ({ shots: mean((t) => t[s].shots), onTarget: mean((t) => t[s].onTarget), goals: mean((t) => t[s].goals) });
  const conceded = (key: GoalType) => lists.flat().filter((e) => e.event_type === 'opponent_goal' && e.goal_type === key).length / lists.length;
  return {
    matches: lists.length, us: side('us'), them: side('them'), recoveries: mean((t) => t.recoveries), losses: mean((t) => t.losses),
    concededByType: { offensive: conceded('offensive'), transition: conceded('transition'), cpa: conceded('cpa'), superiority: conceded('superiority') },
  };
}

// ─── À retenir ────────────────────────────────────────────────────────────────

export interface Takeaway {
  tone: 'alert' | 'strength';
  figure: string;
  title: string;
  body: string;
  /** Même constat, dit au groupe : collectif, sans nom ni reproche. */
  forPlayers: string;
  /** Séance qui y répond. */
  theme?: SessionTheme;
}

/** Séance à préparer quand on encaisse sur ce type de but. */
const THEME_OF: Record<GoalType, SessionTheme> = { offensive: 'Défensif', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };
const RUN_SEC = 3 * 60;
const decimal = (v: number) => v.toFixed(1).replace('.', ',');
const TYPE_PHRASE: Record<GoalType, string> = { offensive: 'sur phase placée', transition: 'en transition', cpa: 'sur coup de pied arrêté', superiority: 'en supériorité' };

/** Constats du match, le plus utile d'abord. Un seul match : des pistes, pas des preuves. */
export function buildTakeaways(r: MatchReport, season: SeasonAverage | null): Takeaway[] {
  if (!r.tracked) return [];
  const alerts: Takeaway[] = [];
  const strengths: Takeaway[] = [];
  const { us, them } = r.total;
  const conceded = r.goals.filter((g) => g.side === 'them');

  // Une seule perte punie, ou un quatuor à +1 : une anecdote, pas un constat.
  if (r.punished.length >= 2) {
    const minutes = r.punished.map((g) => minuteOf(g.at)).join(', ');
    alerts.push({
      tone: 'alert', figure: `${r.punished.length} sur ${conceded.length}`, title: 'Pertes punies',
      body: `Buts encaissés dans les ${SWING_SEC} secondes après une perte (${minutes}).`,
      forPlayers: `Après une perte, réagir ensemble tout de suite : ${r.punished.length} buts encaissés dans la foulée.`, theme: 'Transition',
    });
  }
  const worst = [...r.types].sort((a, b) => b.conceded - a.conceded)[0];
  if (worst.conceded >= 2 && worst.conceded >= conceded.length / 2 && !(worst.key === 'transition' && r.punished.length >= 2)) {
    alerts.push({
      tone: 'alert', figure: `${worst.conceded} sur ${conceded.length}`, title: `Encaissés ${TYPE_PHRASE[worst.key]}`,
      body: season ? `${decimal(season.concededByType[worst.key])} par match sur le reste de la saison.` : 'Le type de but qui nous a coûté le plus.',
      forPlayers: `${worst.conceded} buts encaissés ${TYPE_PHRASE[worst.key]} : c'est notre priorité à l'entraînement.`, theme: THEME_OF[worst.key],
    });
  }
  const run = conceded.find((g, i) => conceded[i + 1] && conceded[i + 1].at - g.at <= RUN_SEC && !r.goals.some((o) => o.side === 'us' && o.at > g.at && o.at < conceded[i + 1].at));
  if (run) {
    alerts.push({
      tone: 'alert', figure: minuteOf(run.at), title: 'Deux buts encaissés de suite',
      body: 'Moins de 3 minutes entre les deux : le moment du temps mort ou du changement.',
      forPlayers: 'Après un but encaissé, se regrouper et calmer le jeu avant de repartir.',
    });
  }
  const themRate = conversionRate(them);
  if (themRate !== null && them.onTarget >= 6 && themRate >= 45) {
    alerts.push({
      tone: 'alert', figure: `${themRate} %`, title: 'Cadrés subis convertis',
      body: season && conversionRate(season.them) !== null ? `${conversionRate(season.them)} % sur le reste de la saison.` : `${them.goals} buts sur ${them.onTarget} tirs cadrés.`,
      forPlayers: 'Mieux gêner le tireur : trop de leurs tirs cadrés ont fini au fond.', theme: 'Défensif',
    });
  }
  const usRate = conversionRate(us);
  if (usRate !== null && us.onTarget >= 8 && usRate <= 15) {
    alerts.push({
      tone: 'alert', figure: `${us.goals} sur ${us.onTarget}`, title: 'Peu de buts pour nos cadrés',
      body: season && conversionRate(season.us) !== null ? `${usRate} % convertis, ${conversionRate(season.us)} % sur le reste de la saison.` : `${usRate} % de nos tirs cadrés convertis.`,
      forPlayers: 'On se crée des occasions : il reste à mieux les finir.', theme: 'Offensif',
    });
  }

  if (r.rewarded.length >= 2) {
    strengths.push({
      tone: 'strength', figure: `${r.rewarded.length} buts`, title: 'Récupérer puis marquer', body: `Marqués dans les ${SWING_SEC} secondes après une récupération.`,
      forPlayers: `${r.rewarded.length} buts marqués juste après une récupération.`,
    });
  }
  if (us.shots >= 10 && us.shots >= them.shots * 1.5) {
    strengths.push({
      tone: 'strength', figure: `${us.shots} à ${them.shots}`, title: 'Domination aux tirs',
      body: season ? `${Math.round(season.us.shots)} à ${Math.round(season.them.shots)} en moyenne sur le reste de la saison.` : 'Nous avons tiré nettement plus que l’adversaire.',
      forPlayers: `${us.shots} tirs à ${them.shots} : on a dominé le match.`,
    });
  }
  if (r.halves[1].us.goals > 0 && r.halves[1].them.goals === 0) {
    strengths.push({
      tone: 'strength', figure: `${r.halves[1].us.goals}-0`, title: '2e période maîtrisée', body: `Après un ${r.halves[0].us.goals}-${r.halves[0].them.goals} à la pause, d'après les actions saisies.`,
      forPlayers: `${r.halves[1].us.goals}-0 en 2e période : on a su hausser le niveau.`,
    });
  }
  const line = r.lineups.filter((l) => l.seconds >= 5 * 60 && l.goalsFor - l.goalsAgainst >= 2).sort((a, b) => b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst))[0];
  if (line) {
    strengths.push({
      tone: 'strength', figure: `${line.goalsFor}-${line.goalsAgainst}`, title: 'Un quatuor efficace', body: `En ${Math.round(line.seconds / 60)} minutes ensemble.`,
      forPlayers: 'De bonnes séquences collectives quand les relais restent ensemble.',
    });
  }
  return [...alerts, ...strengths];
}

/** Trois constats au plus, avec toujours un point fort quand il y en a un. */
export function topTakeaways(all: Takeaway[], max = 3): Takeaway[] {
  const strengths = all.filter((t) => t.tone === 'strength');
  const alerts = all.filter((t) => t.tone === 'alert').slice(0, max - Math.min(1, strengths.length));
  return [...alerts, ...strengths.slice(0, max - alerts.length)];
}
