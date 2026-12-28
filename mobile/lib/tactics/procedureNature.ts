/**
 * Nature d'une carte de bibliothèque (procédé / CPA / animation) et type de CPA.
 * Fichier IDENTIQUE en web (`lib/tactics/procedureNature.ts`) et en mobile
 * (`mobile/lib/tactics/procedureNature.ts`) : modifier les deux ensemble, ainsi
 * que CPA_TYPES / CPA_LEGACY dans `public/tools/tactics/editor.js`.
 *
 * Où vit l'information :
 * - schéma : `schematics.data.meta.category` (entrainement | cpa | animation) et
 *   `.subcategory` (type de CPA ou d'animation), réglés dans l'éditeur ;
 * - fiche : `training_procedures.theme = 'CPA'` et `.phase_cible` (type de CPA).
 * Un schéma CPA l'emporte sur la phase de jeu de sa fiche : jusqu'au 2026-12-28
 * l'éditeur créait la fiche d'un CPA en « Exercice / Offensif ».
 */
export const CPA_TYPES = ['Corner', 'Touche offensive', 'Touche sortie de pression', 'Coup franc', 'Relance gardien'] as const;
export type CpaType = (typeof CPA_TYPES)[number];

export type ProcedureNature = 'entrainement' | 'cpa' | 'animation';
export type NatureFilterValue = ProcedureNature | 'all';

export const NATURE_OPTIONS: { value: NatureFilterValue; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'entrainement', label: 'Procédés' },
  { value: 'cpa', label: 'CPA' },
  { value: 'animation', label: 'Animations' },
];

/** Filtre « type de CPA » : un des cinq types, les CPA sans type, ou tous (''). */
export const CPA_UNTYPED = 'none';
export type CpaTypeFilterValue = CpaType | typeof CPA_UNTYPED | '';

/** Anciennes sous-catégories de l'éditeur. « Touche Milieu » n'a pas d'équivalent : reste à préciser. */
const CPA_LEGACY: Record<string, CpaType> = {
  'Corner off': 'Corner',
  'Touche Off': 'Touche offensive',
  'Sortie de pression GB': 'Relance gardien',
};

export function normalizeCpaType(raw: unknown): CpaType | null {
  if (typeof raw !== 'string') return null;
  return CPA_TYPES.find((t) => t === raw) ?? CPA_LEGACY[raw] ?? null;
}

function drillMeta(drill: unknown): { category?: unknown; subcategory?: unknown } {
  const meta = (drill as { meta?: unknown } | null | undefined)?.meta;
  return meta && typeof meta === 'object' ? meta : {};
}

export interface Classification {
  nature: ProcedureNature;
  /** Le schéma lui-même est un CPA : sa nature se change dans l'éditeur, pas sur la fiche. */
  drillIsCpa: boolean;
  cpaType: CpaType | null;
  /** Ce qu'on affiche : le type, sinon l'ancien libellé non repris, sinon null. */
  cpaLabel: string | null;
}

/** `drill` = schematics.data (ou null), `procedure` = la fiche liée (ou null). */
export function classify(
  procedure: { theme?: string | null; phase_cible?: string | null } | null | undefined,
  drill: unknown,
): Classification {
  const { category, subcategory } = drillMeta(drill);
  const drillIsCpa = category === 'cpa';
  if (drillIsCpa || procedure?.theme === 'CPA') {
    const cpaType = normalizeCpaType(procedure?.phase_cible) ?? normalizeCpaType(subcategory);
    const legacy = drillIsCpa && typeof subcategory === 'string' && subcategory ? subcategory : null;
    return { nature: 'cpa', drillIsCpa, cpaType, cpaLabel: cpaType ?? legacy };
  }
  return { nature: category === 'animation' ? 'animation' : 'entrainement', drillIsCpa: false, cpaType: null, cpaLabel: null };
}

export function matchesNature(
  card: { nature: ProcedureNature; cpaType: CpaType | null },
  nature: NatureFilterValue,
  cpaType: CpaTypeFilterValue,
): boolean {
  if (nature === 'all') return true;
  if (card.nature !== nature) return false;
  if (nature !== 'cpa' || cpaType === '') return true;
  return cpaType === CPA_UNTYPED ? card.cpaType === null : card.cpaType === cpaType;
}

/** Valeur de `phase_cible` à enregistrer : le type si CPA, sinon on retire un type de CPA devenu faux sans toucher à un autre texte. */
export function phaseCibleFor(isCpa: boolean, cpaType: CpaType | null, previous: string | null | undefined): string | null {
  if (isCpa) return cpaType ?? previous ?? null;
  return normalizeCpaType(previous) ? null : previous ?? null;
}
