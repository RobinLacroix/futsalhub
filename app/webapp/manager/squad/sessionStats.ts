/** Chiffres de séance de l'Effectif : présence, forme et thèmes. Calcul pur. */
import { format, parseISO } from 'date-fns';
import type { TeamFeedbackRow } from '@/lib/services';
import type { Training } from '@/types';

/** Séances retenues pour la forme physique d'un joueur. */
export const FORM_SESSIONS = 5;

export interface PlayerSessionStats {
  /** Séances suivies, retards compris. */
  sessions: number;
  /** Part des séances où le joueur a un statut (0 à 100), `null` sans aucune. */
  attendance: number | null;
  /** Forme physique moyenne sur les dernières séances, `null` sans réponse. */
  form: number | null;
  absent: number;
  late: number;
}

export interface SessionPoint { id: string; label: string; count: number }

export interface SquadSessions {
  byPlayer: Map<string, PlayerSessionStats>;
  /** Joueurs présents par séance, invités compris, de la plus ancienne à la plus récente. */
  history: SessionPoint[];
  average: number | null;
  /** Thèmes de séance, du plus travaillé au moins travaillé. */
  themes: { label: string; count: number }[];
}

const attended = (status: string) => status === 'present' || status === 'late';
const iso = (date: Training['date']) => (typeof date === 'string' ? date : date.toISOString());

export function buildSquadSessions(playerIds: string[], trainings: Training[], feedback: TeamFeedbackRow[], now = new Date()): SquadSessions {
  const limit = now.toISOString();
  const past = trainings.filter((t) => iso(t.date) <= limit).sort((a, b) => iso(a.date).localeCompare(iso(b.date)));
  const recent = new Set(past.slice(-FORM_SESSIONS).map((t) => t.id));

  const byPlayer = new Map<string, PlayerSessionStats>();
  for (const id of playerIds) {
    const statuses = past.map((t) => t.attendance?.[id]).filter((s): s is NonNullable<typeof s> => !!s);
    const sessions = statuses.filter(attended).length;
    const forms = feedback
      .filter((f) => f.player_id === id && recent.has(f.training_id) && f.physical_form != null)
      .map((f) => f.physical_form as number);
    byPlayer.set(id, {
      sessions,
      attendance: statuses.length > 0 ? Math.round((sessions / statuses.length) * 100) : null,
      form: forms.length > 0 ? forms.reduce((a, b) => a + b, 0) / forms.length : null,
      absent: statuses.filter((s) => s === 'absent').length,
      late: statuses.filter((s) => s === 'late').length,
    });
  }

  const history = past
    .filter((t) => t.attendance && Object.keys(t.attendance).length > 0)
    .map((t) => ({
      id: t.id,
      label: format(parseISO(iso(t.date)), 'd/MM'),
      count: Object.values(t.attendance ?? {}).filter((s) => attended(String(s))).length,
    }));

  const themeCount = new Map<string, number>();
  for (const t of past) if (t.theme) themeCount.set(t.theme, (themeCount.get(t.theme) ?? 0) + 1);

  return {
    byPlayer,
    history,
    average: history.length > 0 ? history.reduce((sum, s) => sum + s.count, 0) / history.length : null,
    themes: Array.from(themeCount, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
  };
}
