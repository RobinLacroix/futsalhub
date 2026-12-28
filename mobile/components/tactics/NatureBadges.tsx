import { Badge } from '../ui';
import type { Classification } from '../../lib/tactics/procedureNature';

/** Badges « CPA + type » ou « Animation ». Rien pour un procédé d'entraînement. */
export function NatureBadges({ item, size }: { item: Classification; size?: 'sm' }) {
  if (item.nature === 'animation') return <Badge label="Animation" tone="accent" size={size} />;
  if (item.nature !== 'cpa') return null;
  return (
    <>
      <Badge label="CPA" tone="accent" size={size} />
      <Badge label={item.cpaLabel ?? 'Type à préciser'} tone={item.cpaLabel ? 'neutral' : 'warning'} size={size} />
    </>
  );
}
