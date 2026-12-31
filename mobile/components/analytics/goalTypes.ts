/** Miroir de app/webapp/manager/analytics/goalTypes.ts : toute règle modifiée ici doit l'être aussi là-bas. */
/** Types de but : libellés et couleurs, communs à tous les graphiques de l'Analyse. */
import type { ThemeColors } from '../../lib/design/tokens';
import type { GoalType } from '../../types';

export const GOAL_TYPES: readonly GoalType[] = ['offensive', 'transition', 'cpa', 'superiority'];

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  offensive: 'Phase off.',
  transition: 'Transition',
  cpa: 'CPA',
  superiority: 'Supériorité',
};

/** Couleur de chaque type (tokens `goalTypes`). */
export function goalTypeColors(c: ThemeColors): Record<GoalType, string> {
  const t = c.goalTypes;
  return { offensive: t.offensive.fill, transition: t.transition.fill, cpa: t.cpa.fill, superiority: t.superiority.fill };
}
