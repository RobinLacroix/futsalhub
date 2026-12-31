/** Types de but : libellés et couleurs, communs à tous les graphiques de l'Analyse. */
import type { ThemeColors } from '@/lib/design/tokens';
import type { GoalType } from '@/types';

export const GOAL_TYPES: readonly GoalType[] = ['offensive', 'transition', 'cpa', 'superiority'];

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  offensive: 'Phase off.',
  transition: 'Transition',
  cpa: 'CPA',
  superiority: 'Supériorité',
};

/** Teintes éloignées entre elles : les segments empilés se touchent. */
export function goalTypeColors(c: ThemeColors): Record<GoalType, string> {
  return {
    offensive: c.chartSeries[4],
    transition: c.chartSeries[2],
    cpa: c.chartSeries[1],
    superiority: c.chartSeries[5],
  };
}
