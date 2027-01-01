/** Miroir de lib/services/sessionPlanService.ts (web). */
import type { Training } from '../../types';
import { asTheme, isTrainingOver, recordableDuration, sessionMinutes } from '../sessionPlan';
import { getSessionById, saveSession, type SessionBlock, type SessionMeta, type TrainingSessionRecord } from './sessionsService';
import { createPlannedTraining, setTrainingSession, updateTrainingPlan } from './trainings';

export interface NewTrainingPlan {
  teamId: string;
  date: Date;
  location: string;
  /** Joueurs convoqués à la création : chacun reçoit une notification. Vide par défaut. */
  convokedIds: string[];
}

export interface SavePlanInput {
  recordId: string | null;
  clubId: string;
  name: string;
  meta: SessionMeta;
  blocks: SessionBlock[];
  theme: string | null;
  /** Le contenu a changé depuis le dernier enregistrement. */
  changed: boolean;
  /** L'entraînement que l'on prépare : déjà au calendrier, ou à créer. */
  training: Training | null;
  newTraining: NewTrainingPlan | null;
  /** Tous les entraînements du club qui utilisent déjà cette séance. */
  attached: Training[];
  canEditTeam: (teamId: string) => boolean;
}

/**
 * Enregistre une séance et reporte sa durée, son thème et son intensité sur le calendrier.
 *
 * Une séance déjà réalisée ne se réécrit pas : si l'enregistrement la modifiait, le nouveau
 * contenu part dans une nouvelle fiche et l'ancienne reste telle quelle, hors de la bibliothèque
 * (`meta.figee`).
 */
export async function saveSessionPlan(input: SavePlanInput): Promise<{ session: TrainingSessionRecord; trainingId: string | null }> {
  const { training, attached } = input;
  const others = attached.filter((t) => t.id !== training?.id);
  const pastOthers = others.filter((t) => isTrainingOver(t));
  const preparingPast = !!training && isTrainingOver(training);
  const split = input.changed && !!input.recordId && (preparingPast ? others.length > 0 : pastOthers.length > 0);

  const minutes = sessionMinutes(input.blocks);
  const meta: SessionMeta = { ...input.meta, dureeTotaleMin: minutes, ...(split ? { figee: preparingPast } : {}) };
  const session = await saveSession({
    id: split ? null : input.recordId, clubId: input.clubId, name: input.name, meta, blocks: input.blocks,
  });

  const duration = recordableDuration(minutes);
  const plan = { theme: asTheme(input.theme), rpeMin: input.meta.rpeMin ?? null, rpeMax: input.meta.rpeMax ?? null, duration };
  let trainingId = training?.id ?? null;
  if (training) {
    await updateTrainingPlan(training.id, { sessionId: session.id, ...plan });
  } else if (input.newTraining) {
    trainingId = (await createPlannedTraining({ ...input.newTraining, sessionId: session.id, keyPrinciple: input.meta.principe, ...plan })).id;
  }

  // Les autres entraînements à venir gardent le même contenu. Un entraînement passé n'est jamais touché ici.
  if (!preparingPast && input.changed) {
    const upcoming = others.filter((t) => !isTrainingOver(t) && !!t.team_id && input.canEditTeam(t.team_id));
    await Promise.all(upcoming.map((t) => setTrainingSession(t.id, session.id, duration)));
  }

  if (split && !preparingPast) {
    const old = await getSessionById(input.recordId!);
    if (old) await saveSession({ id: old.id, clubId: old.club_id, name: old.name, meta: { ...old.meta, figee: true, modele: false }, blocks: old.blocks });
  }
  return { session, trainingId };
}
