/** Couleurs de la page Performance, branchées sur le thème clair / sombre (`themeToCssVars`). */

import type { AvailabilityTone } from '@/lib/availability';

export const T = {
  cardBg: 'var(--fh-bg-surface)',
  border: 'var(--fh-border-subtle)',
  text: 'var(--fh-text-primary)',
  textMuted: 'var(--fh-text-secondary)',
  accent: 'var(--fh-accent-fill)',
  rowOdd: 'var(--fh-bg-sunken)',
  good: 'var(--fh-positive)',
  fair: 'var(--fh-warning)',
  bad: 'var(--fh-negative)',
} as const;

/** Teinte légère d'une couleur, variable CSS comprise. */
export const tint = (color: string, percent = 10) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/**
 * Couleurs des statuts de disponibilité.
 *
 * `injury` n'est PAS rouge. `components/training/attendance.ts` a tranché ça
 * côté mobile : un joueur blessé est « une information à traiter et non une
 * erreur ». Le rouge est réservé à `negative`, c'est-à-dire à la suspension,
 * seul statut de la liste qui soit une sanction donc un jugement.
 */
export const TONE_COLORS: Record<AvailabilityTone, { fg: string; bg: string; border: string }> = {
  positive: { fg: '#15803D', bg: 'rgba(22,163,74,0.10)', border: 'rgba(22,163,74,0.30)' },
  warning: { fg: '#B45309', bg: 'rgba(255,176,32,0.12)', border: 'rgba(255,176,32,0.35)' },
  injury: { fg: '#7C3AED', bg: 'rgba(124,58,237,0.10)', border: 'rgba(124,58,237,0.28)' },
  neutral: { fg: '#5B6472', bg: 'rgba(107,114,128,0.10)', border: 'rgba(107,114,128,0.28)' },
  negative: { fg: '#B91C1C', bg: 'rgba(239,68,68,0.10)', border: 'rgba(239,68,68,0.30)' },
};

/** Texte des statuts sur cette page : suit le thème. `TONE_COLORS` reste figé pour le calendrier. */
export const TONE_TEXT: Record<AvailabilityTone, string> = {
  positive: T.good,
  warning: T.fair,
  injury: 'var(--fh-accent)',
  neutral: T.textMuted,
  negative: T.bad,
};

/**
 * Rampe d'intensité de douleur : une MESURE, pas un jugement.
 *
 * Volontairement monochrome et croissante, jamais vert-orange-rouge. Colorer
 * une intensité déclarée comme une note reproduit exactement le bug du RPE
 * coloré en sémantique, et pousse le joueur à sous-déclarer pour éviter le
 * rouge — ce qui détruit la donnée qu'on essaie justement de récolter.
 */
export const INTENSITY_RAMP: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, string> = {
  1: '#E0E7FF',
  2: '#C7D2FE',
  3: '#A5B4FC',
  4: '#818CF8',
  5: '#6366F1',
  6: '#4F46E5',
  7: '#4338CA',
  8: '#3730A3',
  9: '#312E81',
  10: '#1E1B4B',
};
