/**
 * Stats d'un joueur, match par match (espace joueur).
 *
 * Équivalent mobile : `mobile/lib/services/playerMatchStats.ts`. Toute règle
 * de calcul changée ici se reporte là-bas.
 */

import { supabase } from '../supabaseClient';

export type PlayerMatchFilter = 'all' | 'Championnat' | 'Coupe' | 'Amical';

/** Les chiffres d'un joueur sur un match. Jamais ceux d'un coéquipier. */
export interface PlayerMatchStat {
  matchId: string;
  date: string;
  opponent: string;
  competition: string | null;
  /** `null` : score non saisi. */
  scoreTeam: number | null;
  scoreOpponent: number | null;
  /** Secondes. `null` : personne n'a de temps relevé sur ce match, à ne pas lire comme « 0 minute ». */
  timePlayed: number | null;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  mvp: boolean;
  /** Relevé du match en direct. `null` : match jamais suivi, donc rien de mesuré. */
  live: {
    shots: number;
    shotsOnTarget: number;
    recoveries: number;
    ballLosses: number;
    plusMinus: number;
  } | null;
}

type SheetRow = {
  id: string;
  goals?: number;
  assists?: number;
  yellow_cards?: number;
  red_cards?: number;
  time_played?: number;
};

type MatchRow = {
  id: string;
  date: string;
  title: string | null;
  opponent_team: string | null;
  competition: string | null;
  players: unknown;
  score_team: number | null;
  score_opponent: number | null;
  mvp_player_ids: string[] | null;
  match_events: { id: string }[] | null;
};

type EventRow = { match_id: string; event_type: string };

const PAGE = 1000;

/** L'API plafonne une réponse à 1000 lignes, sans le signaler. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}

function parseSheet(players: unknown): SheetRow[] {
  if (Array.isArray(players)) return players as SheetRow[];
  if (typeof players !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(players);
    return Array.isArray(parsed) ? (parsed as SheetRow[]) : [];
  } catch {
    return [];
  }
}

/**
 * Matchs passés où le joueur figure sur la feuille, du plus récent au plus ancien.
 *
 * Mêmes sources que `getPlayerStats`, pour que la somme des lignes retombe sur
 * le total affiché au-dessus : buts sur la feuille, passes décisives dans
 * `match_events` dès que le match a été suivi, sur la feuille sinon. Les cartons
 * suivent la règle des passes.
 */
export async function getPlayerMatchStats(
  playerId: string,
  teamId: string,
  filter: PlayerMatchFilter = 'all',
  season?: string,
): Promise<PlayerMatchStat[]> {
  let query = supabase
    .from('matches')
    .select(
      'id, date, title, opponent_team, competition, players, score_team, score_opponent, mvp_player_ids, match_events(id)',
    )
    .eq('team_id', teamId)
    .lte('date', new Date().toISOString())
    .order('date', { ascending: false })
    // Un seul événement suffit à savoir que le match a été suivi en direct.
    .limit(1, { referencedTable: 'match_events' });
  if (season) query = query.eq('season', season);
  const { data, error } = await query;
  if (error) throw error;

  const played = ((data ?? []) as unknown as MatchRow[])
    .filter((m) => filter === 'all' || (m.competition ?? '').trim().toLowerCase() === filter.toLowerCase())
    .map((match) => {
      const sheet = parseSheet(match.players);
      return { match, sheet, own: sheet.find((row) => row.id === playerId) };
    })
    .filter((m): m is typeof m & { own: SheetRow } => m.own !== undefined);

  const trackedIds = played.filter((m) => (m.match.match_events ?? []).length > 0).map((m) => m.match.id);
  const [ownEvents, goalsOnField] =
    trackedIds.length === 0
      ? [[], []]
      : await Promise.all([
          readAll<EventRow>((from, to) =>
            supabase
              .from('match_events')
              .select('match_id, event_type')
              .in('match_id', trackedIds)
              .eq('player_id', playerId)
              .order('id')
              .range(from, to),
          ),
          readAll<EventRow>((from, to) =>
            supabase
              .from('match_events')
              .select('match_id, event_type')
              .in('match_id', trackedIds)
              .in('event_type', ['goal', 'opponent_goal'])
              // Colonne jsonb : passer du JSON, un tableau serait envoyé au format array Postgres.
              .contains('players_on_field', JSON.stringify([playerId]))
              .order('id')
              .range(from, to),
          ),
        ]);

  const tally = (rows: EventRow[]) => {
    const counts = new Map<string, number>();
    for (const e of rows) {
      const key = `${e.match_id}:${e.event_type}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return (matchId: string, type: string) => counts.get(`${matchId}:${type}`) ?? 0;
  };
  const own = tally(ownEvents);
  const onField = tally(goalsOnField);
  const tracked = new Set(trackedIds);

  return played.map(({ match, sheet, own: row }) => {
    const id = match.id;
    const isTracked = tracked.has(id);
    const hasTimes = sheet.some((r) => Number(r.time_played) > 0);
    // Chaque but écrit déjà son tir cadré : ne pas l'ajouter une seconde fois.
    const onTarget = own(id, 'shot_on_target');
    return {
      matchId: id,
      date: match.date,
      opponent: match.opponent_team || match.title || 'Match',
      competition: match.competition,
      scoreTeam: match.score_team,
      scoreOpponent: match.score_opponent,
      timePlayed: hasTimes ? Number(row.time_played) || 0 : null,
      goals: Number(row.goals) || 0,
      assists: isTracked ? own(id, 'assist') : Number(row.assists) || 0,
      yellowCards: isTracked ? own(id, 'yellow_card') : Number(row.yellow_cards) || 0,
      redCards: isTracked ? own(id, 'red_card') : Number(row.red_cards) || 0,
      mvp: (match.mvp_player_ids ?? []).includes(playerId),
      live: isTracked
        ? {
            shots: onTarget + own(id, 'shot'),
            shotsOnTarget: onTarget,
            recoveries: own(id, 'recovery'),
            ballLosses: own(id, 'ball_loss'),
            plusMinus: onField(id, 'goal') - onField(id, 'opponent_goal'),
          }
        : null,
    };
  });
}

const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function formatPlayTime(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds === 0) return '0 min';
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function formatCards(m: PlayerMatchStat): string {
  const parts = [
    m.yellowCards > 0 && count(m.yellowCards, 'jaune', 'jaunes'),
    m.redCards > 0 && count(m.redCards, 'rouge', 'rouges'),
  ].filter(Boolean);
  return parts.join(', ') || '0';
}

/** Une ligne, sans les zéros : un zéro peut vouloir dire « non relevé » en saisie simple. */
export function formatLiveDetail(m: PlayerMatchStat): string | null {
  if (!m.live) return null;
  const { shots, shotsOnTarget, recoveries, ballLosses, plusMinus } = m.live;
  const parts = [
    shots > 0 && `${count(shots, 'tir', 'tirs')} (${count(shotsOnTarget, 'cadré', 'cadrés')})`,
    recoveries > 0 && count(recoveries, 'récupération', 'récupérations'),
    ballLosses > 0 && count(ballLosses, 'perte', 'pertes'),
    plusMinus !== 0 && `+/- : ${plusMinus > 0 ? '+' : '−'}${Math.abs(plusMinus)}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
