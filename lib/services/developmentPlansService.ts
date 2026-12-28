import { supabase } from '../supabaseClient';

/** Plan individuel : cycles, plans, avis. Tout passe par RPC, les tables sont fermées. */

export type PlanStatus = 'draft' | 'shared' | 'closed';
export type ReviewMoment = 'midpoint' | 'final';
export type ReviewLevel = 1 | 2 | 3 | 4;
export type ObjectiveOutcome = 'acquired' | 'continued' | 'replaced';

export const PLAN_LIMITS = { withBall: 3, withoutBall: 3, strengths: 2, objectives: 2 } as const;

export const REVIEW_LEVELS: readonly { value: ReviewLevel; label: string }[] = [
  { value: 1, label: 'Pas encore' },
  { value: 2, label: 'Parfois' },
  { value: 3, label: 'Souvent' },
  { value: 4, label: 'Acquis' },
];
export const levelLabel = (level: number | null) => REVIEW_LEVELS.find((l) => l.value === level)?.label ?? '';

export const MOMENT_LABELS: Record<ReviewMoment, string> = {
  midpoint: 'Point à mi-parcours',
  final: 'Bilan',
};

export const OUTCOMES: readonly { value: ObjectiveOutcome; label: string }[] = [
  { value: 'acquired', label: 'Acquis' },
  { value: 'continued', label: 'Poursuivre' },
  { value: 'replaced', label: 'Remplacer' },
];

export interface DevelopmentCycle {
  id: string;
  name: string;
  season: string;
  starts_on: string;
  midpoint_on: string;
  ends_on: string;
  closed_at: string | null;
  team_ids: string[];
}

export interface ObjectiveReview {
  moment: ReviewMoment;
  author_kind: 'player' | 'staff';
  published_at: string | null;
  /** NULL quand `hidden` : le joueur a répondu, le staff pas encore. */
  level: ReviewLevel | null;
  comment: string | null;
  hidden: boolean;
  /** Les deux avis existent, ou le point est publié : plus rien ne se modifie. */
  locked: boolean;
}

export interface PlanObjective {
  id: string;
  position: number;
  title: string;
  principle: string | null;
  criterion: string;
  player_action: string;
  staff_commitment: string;
  outcome: ObjectiveOutcome | null;
  reviews: ObjectiveReview[];
}

interface PlanBase {
  id: string;
  status: PlanStatus;
  role_title: string;
  with_ball: string[];
  without_ball: string[];
  strengths: string[];
  shared_at: string | null;
  updated_at: string;
  acknowledged_at: string | null;
  midpoint_opened_at: string | null;
  final_opened_at: string | null;
  objectives: PlanObjective[];
}

export interface MyPlan extends PlanBase {
  cycle_name: string;
  starts_on: string;
  ends_on: string;
}

export interface StaffPlan extends PlanBase {
  cycle_id: string;
  player_id: string;
  version: number;
  /** Dates propres : joueur décalé seulement. */
  starts_on: string | null;
  ends_on: string | null;
  staff_note: string;
}

export interface MomentProgress {
  player_done: boolean;
  staff_done: boolean;
  published: boolean;
  max_gap: number | null;
}

export interface CycleRow {
  player_id: string;
  first_name: string;
  last_name: string;
  number: number | null;
  position: string | null;
  has_account: boolean;
  plan_id: string | null;
  status: PlanStatus | null;
  shared_at: string | null;
  acknowledged_at: string | null;
  midpoint_opened_at: string | null;
  final_opened_at: string | null;
  starts_on: string | null;
  ends_on: string | null;
  objectives: string[];
  midpoint: MomentProgress;
  final: MomentProgress;
}

export type ObjectiveDraft = Pick<
  PlanObjective,
  'title' | 'principle' | 'criterion' | 'player_action' | 'staff_commitment'
>;

export interface PlanDraft {
  role_title: string;
  with_ball: string[];
  without_ball: string[];
  strengths: string[];
  objectives: ObjectiveDraft[];
  starts_on: string | null;
  ends_on: string | null;
}

/** Les RPC lèvent des messages en français, affichables tels quels. */
export class PlanError extends Error {
  constructor(message: string, readonly conflict: boolean) {
    super(message);
    this.name = 'PlanError';
  }
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new PlanError(error.message, error.code === 'PT409');
  return data as T;
}

// ── Staff ────────────────────────────────────────────────────────────────────

export const getTeamCycles = (teamId: string) =>
  call<DevelopmentCycle[]>('get_team_development_cycles', { p_team_id: teamId });

export const saveCycle = (c: Omit<DevelopmentCycle, 'id' | 'closed_at'> & { id: string | null }) =>
  call<string>('save_development_cycle', {
    p_cycle_id: c.id,
    p_name: c.name,
    p_season: c.season,
    p_starts_on: c.starts_on,
    p_midpoint_on: c.midpoint_on,
    p_ends_on: c.ends_on,
    p_team_ids: c.team_ids,
  });

export const closeCycle = (cycleId: string) => call<void>('close_development_cycle', { p_cycle_id: cycleId });

export const getCycleOverview = (cycleId: string) => call<CycleRow[]>('get_cycle_overview', { p_cycle_id: cycleId });

export const startPlan = (cycleId: string, playerId: string, copyPrevious: boolean) =>
  call<string>('start_player_plan', { p_cycle_id: cycleId, p_player_id: playerId, p_copy_previous: copyPrevious });

export const getPlayerPlan = (playerId: string, cycleId: string) =>
  call<StaffPlan | null>('get_player_plan', { p_player_id: playerId, p_cycle_id: cycleId });

export const savePlan = (planId: string, version: number, draft: PlanDraft) =>
  call<number>('save_player_plan', { p_plan_id: planId, p_version: version, p_payload: draft });

export const saveStaffNote = (planId: string, note: string) =>
  call<void>('save_plan_staff_note', { p_plan_id: planId, p_note: note });

export const sharePlan = (planId: string) => call<void>('share_player_plan', { p_plan_id: planId });

/** Renvoie le nombre de plans ouverts. Sans `planId` : tout le cycle, hors joueurs décalés. */
export const openReview = (cycleId: string, moment: ReviewMoment, planId?: string) =>
  call<number>('open_plan_review', { p_cycle_id: cycleId, p_moment: moment, p_plan_id: planId ?? null });

export const submitStaffReview = (objectiveId: string, moment: ReviewMoment, level: ReviewLevel, comment: string) =>
  call<void>('submit_staff_objective_review', {
    p_objective_id: objectiveId, p_moment: moment, p_level: level, p_comment: comment,
  });

export const publishReview = (planId: string, moment: ReviewMoment) =>
  call<void>('publish_plan_review', { p_plan_id: planId, p_moment: moment });

/** `outcomes` absent : clôture sans bilan (joueur parti). */
export const closePlan = (planId: string, outcomes?: Record<number, ObjectiveOutcome>) =>
  call<void>('close_player_plan', { p_plan_id: planId, p_outcomes: outcomes ?? null });

// ── Joueur ───────────────────────────────────────────────────────────────────

export const getMyPlan = () => call<MyPlan | null>('get_my_development_plan');

export const acknowledgeMyPlan = (planId: string) => call<void>('acknowledge_my_plan', { p_plan_id: planId });

export const submitMyReview = (objectiveId: string, moment: ReviewMoment, level: ReviewLevel, comment: string) =>
  call<void>('submit_my_objective_review', {
    p_objective_id: objectiveId, p_moment: moment, p_level: level, p_comment: comment,
  });

// ── Lecture commune ──────────────────────────────────────────────────────────

export function findReview(o: PlanObjective, moment: ReviewMoment, author: 'player' | 'staff') {
  return o.reviews.find((r) => r.moment === moment && r.author_kind === author);
}

/** Le moment ouvert et non publié, le bilan en priorité. */
export function openMoment(plan: PlanBase): ReviewMoment | null {
  if (plan.status !== 'shared') return null;
  const published = (m: ReviewMoment) =>
    plan.objectives.length > 0 && plan.objectives.every((o) => findReview(o, m, 'staff')?.published_at);
  if (plan.final_opened_at && !published('final')) return 'final';
  if (plan.midpoint_opened_at && !published('midpoint')) return 'midpoint';
  return null;
}

/** Ce qui manque pour partager. Mêmes règles que `_assert_plan_complete` en base. */
export function missingForShare(d: PlanDraft): string | null {
  if (!d.role_title.trim()) return 'Il manque le rôle du joueur';
  if (d.objectives.length === 0) return 'Il manque au moins un axe';
  if (d.objectives.some((o) => !o.title.trim() || !o.criterion.trim())) {
    return "Chaque axe a besoin d'un titre et d'un critère observable";
  }
  return null;
}

export function toDraft(p: StaffPlan): PlanDraft {
  return {
    role_title: p.role_title,
    with_ball: p.with_ball,
    without_ball: p.without_ball,
    strengths: p.strengths,
    starts_on: p.starts_on,
    ends_on: p.ends_on,
    objectives: p.objectives.map((o) => ({
      title: o.title,
      principle: o.principle,
      criterion: o.criterion,
      player_action: o.player_action,
      staff_commitment: o.staff_commitment,
    })),
  };
}

/** Le cycle ouvert qui contient aujourd'hui, sinon le dernier à clore, sinon le prochain. */
export function currentCycle(cycles: DevelopmentCycle[], today: string): DevelopmentCycle | null {
  const open = cycles.filter((c) => !c.closed_at).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return (
    open.find((c) => c.starts_on <= today && today <= c.ends_on) ??
    open.filter((c) => c.ends_on < today).pop() ??
    open[0] ??
    null
  );
}
