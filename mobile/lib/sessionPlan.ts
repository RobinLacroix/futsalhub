/**
 * Miroir de lib/sessionPlan.ts (web) : toute règle modifiée ici doit l'être aussi là-bas.
 * Règles communes à la préparation d'une séance : durée, contenu, thème, charge prévue.
 * Aucune donnée n'est lue ici, seulement calculée.
 */
import type { SessionBlock, SessionBlockType, TrainingSessionRecord } from './services/sessionsService';
import type { TrainingProcedureRecord, TrainingProcedureTheme, TrainingProcedureType } from './services/trainingProceduresService';
import type { Training } from '../types';

/** Les valeurs acceptées par `trainings_theme_check`. */
export const TRAINING_THEMES = ['Offensif', 'Défensif', 'Transition', 'Supériorité', 'CPA'] as const;
export type SessionTheme = (typeof TRAINING_THEMES)[number];

export const asTheme = (value: string | null | undefined): SessionTheme | null =>
  (TRAINING_THEMES as readonly string[]).includes(value ?? '') ? (value as SessionTheme) : null;

/** La bibliothèque de procédés nomme deux thèmes autrement que le calendrier. */
const PROCEDURE_THEME: Record<TrainingProcedureTheme, SessionTheme> = {
  Offensif: 'Offensif', Defensif: 'Défensif', Transition: 'Transition', CPA: 'CPA', Powerplay: 'Supériorité',
};
export const procedureTheme = (p: Pick<TrainingProcedureRecord, 'theme'>): SessionTheme | null => PROCEDURE_THEME[p.theme] ?? null;

/** Formats de procédé proposés d'abord pour chaque bloc. */
export const SUGGESTED_TYPES: Record<SessionBlockType, TrainingProcedureType[]> = {
  Echauffement: ['Echauffement', 'Rondo/Toro'],
  Problematisation: ['Situation', 'Jeu'],
  Situation: ['Situation'],
  Analytique: ['Exercice'],
  JeuOriente: ['Jeu', 'Situation'],
  MatchLibre: ['Jeu'],
};

export const DEFAULT_SLOT = 90;

export const sessionMinutes = (blocks: SessionBlock[]) => Math.round(blocks.reduce((sum, b) => sum + (b.duration || 0), 0));

/** Durée que `trainings.session_duration` accepte (45 à 150 min). `null` : elle n'est pas transmise. */
export const recordableDuration = (minutes: number): number | null => (minutes >= 45 && minutes <= 150 ? Math.round(minutes) : null);

/** Un match libre se joue sans procédé ; ailleurs, un bloc sans procédé ni intention reste à préparer. */
export const isBlockEmpty = (b: SessionBlock) => b.type !== 'MatchLibre' && !b.procedureId && !b.intentionPedagogique.trim();

/** Charge prévue (Foster) : durée × milieu de l'intensité visée. */
export function plannedLoad(minutes: number, rpeMin?: number | null, rpeMax?: number | null): number | null {
  const bounds = [rpeMin, rpeMax].filter((v): v is number => typeof v === 'number');
  if (bounds.length === 0 || minutes <= 0) return null;
  return Math.round(minutes * (bounds.reduce((a, b) => a + b, 0) / bounds.length));
}

const TRAINING_LENGTH = 2 * 60 * 60 * 1000;
export const isTrainingOver = (t: Pick<Training, 'date'>, now = Date.now()) => new Date(t.date).getTime() + TRAINING_LENGTH < now;

/** Dernière date à laquelle chaque procédé a été travaillé. */
export function lastUseByProcedure(trainings: Training[], sessions: TrainingSessionRecord[]): Map<string, Date> {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const last = new Map<string, Date>();
  for (const t of trainings) {
    if (!t.session_id || !isTrainingOver(t)) continue;
    const date = new Date(t.date);
    for (const b of byId.get(t.session_id)?.blocks ?? []) {
      if (!b.procedureId) continue;
      const known = last.get(b.procedureId);
      if (!known || known < date) last.set(b.procedureId, date);
    }
  }
  return last;
}
