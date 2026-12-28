import { TaxoBadge, PHASES_DE_JEU, type TaxoStyle } from './taxonomy';
import { CPA_TYPES, type Classification } from '@/lib/tactics/procedureNature';

const CPA_STYLES: TaxoStyle[] = CPA_TYPES.map((t) => ({ value: t, color: '#7c3aed', bg: '#F5F3FF', label: t }));
const ANIMATION_STYLE: TaxoStyle[] = [{ value: 'Animation', color: '#0891b2', bg: '#ECFEFF', label: 'Animation' }];

/** Badges « CPA + type » ou « Animation ». Rien pour un procédé d'entraînement. */
export function NatureBadges({ item }: { item: Classification }) {
  if (item.nature === 'animation') return <TaxoBadge list={ANIMATION_STYLE} value="Animation" />;
  if (item.nature !== 'cpa') return null;
  return (
    <>
      <TaxoBadge list={PHASES_DE_JEU} value="CPA" />
      <TaxoBadge list={CPA_STYLES} value={item.cpaLabel ?? 'Type à préciser'} />
    </>
  );
}
