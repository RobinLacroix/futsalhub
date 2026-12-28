import { addDays, format, isValid, parse } from 'date-fns';
import type { CycleRow, DevelopmentCycle, ReviewMoment } from './services/developmentPlansService';

/** Règles de la vue du cycle. Module pur, sans réseau ni React. */

export type CycleFilter = 'all' | 'none' | 'unread' | 'todo';

export const isoToFr = (iso: string) => format(parse(iso, 'yyyy-MM-dd', new Date()), 'dd/MM/yyyy');

/** NULL si la date n'existe pas (31/02) ou n'est pas au format JJ/MM/AAAA. */
export function frToIso(input: string): string | null {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(input.trim())) return null;
  const d = parse(input.trim(), 'dd/MM/yyyy', new Date());
  return isValid(d) ? format(d, 'yyyy-MM-dd') : null;
}

/** 6 semaines : point au début de la 4e, fin le dernier jour de la 6e. */
export function defaultCycleDates(startIso: string) {
  const start = parse(startIso, 'yyyy-MM-dd', new Date());
  return {
    midpoint_on: format(addDays(start, 21), 'yyyy-MM-dd'),
    ends_on: format(addDays(start, 41), 'yyyy-MM-dd'),
  };
}

/** Moment en cours pour ce joueur : ouvert et pas encore publié. */
export function rowMoment(r: CycleRow): ReviewMoment | null {
  if (r.status !== 'shared') return null;
  if (r.final_opened_at && !r.final.published) return 'final';
  if (r.midpoint_opened_at && !r.midpoint.published) return 'midpoint';
  return null;
}

export function matchesFilter(r: CycleRow, f: CycleFilter): boolean {
  if (f === 'none') return !r.plan_id;
  if (f === 'unread') return r.status === 'shared' && !r.acknowledged_at && r.has_account;
  if (f === 'todo') return rowMoment(r) !== null;
  return true;
}

/** Ordre de ce qui reste à faire. Jamais par niveau : ce n'est pas un classement. */
export function urgency(r: CycleRow): number {
  if (!r.plan_id) return 0;
  if (r.status === 'draft') return 1;
  if (matchesFilter(r, 'unread')) return 2;
  if (rowMoment(r)) return 3;
  return r.status === 'closed' ? 5 : 4;
}

export function rowStatus(r: CycleRow): string {
  if (!r.plan_id) return 'Aucun plan';
  if (r.status === 'draft') return 'Brouillon';
  if (r.status === 'closed') return 'Terminé';
  const m = rowMoment(r);
  if (m) {
    const p = r[m];
    if (p.staff_done && p.player_done) return 'Prêt à publier';
    if (p.staff_done) return 'Avis du joueur attendu';
    return p.player_done ? 'Avis du joueur reçu, le tien manque' : 'Deux avis attendus';
  }
  if (!r.has_account) return 'Sans compte, à lire avec lui';
  return r.acknowledged_at ? 'Lu' : 'Non lu';
}

/** Prochain point à ouvrir pour le groupe. */
export function nextGroupMoment(rows: CycleRow[]): ReviewMoment | null {
  const shared = rows.filter((r) => r.status === 'shared' && !r.starts_on);
  if (shared.some((r) => !r.midpoint_opened_at && !r.final_opened_at)) return 'midpoint';
  // Pas de bilan proposé tant qu'un point à mi-parcours attend sa publication.
  if (shared.some((r) => rowMoment(r) === 'midpoint')) return null;
  if (shared.some((r) => !r.final_opened_at)) return 'final';
  return null;
}

export const cyclePeriod = (c: DevelopmentCycle) => `du ${isoToFr(c.starts_on)} au ${isoToFr(c.ends_on)}`;
