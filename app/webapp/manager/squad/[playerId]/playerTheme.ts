/** Couleurs de la fiche joueur (thème clair fixe), communes à la page et au tableau de bord. */
import type { ProfileColors } from '../../../components/PlayerPerformanceProfile';

export const T = {
  pageBg:     '#EEF0F5',
  cardBg:     '#FFFFFF',
  border:     '#DDE1EA',
  text:       '#1A2332',
  textMuted:  '#697585',
  accent:     '#3B82F6',
  accentAmber:'#FFB020',
};

export const PROFILE_COLORS: ProfileColors = {
  surface: T.cardBg, track: T.pageBg, border: T.border, text: T.text, textMuted: T.textMuted, accent: T.accent,
  tones: {
    low: '#DC2626', mid: '#F59E0B', good: '#16A34A', elite: '#2563EB',
    Finition: '#2563EB', But: '#2563EB', Création: '#A855F7', Ballon: '#0D9488', Impact: '#F59E0B',
  },
};

export type TrainingSessionStatus = 'present' | 'late' | 'absent' | 'injured' | 'not_recorded';

export const SESSION_COLORS: Record<TrainingSessionStatus, string> = {
  present:      '#16a34a',
  late:         '#f59e0b',
  absent:       '#dc2626',
  injured:      '#7c3aed',
  not_recorded: '#DDE1EA',
};

/** Couleur d'une note /10 : rouge sous 5, gris autour de 5, vert au-dessus. */
export function ratingColor(rating: number): string {
  if (rating >= 6.5) return '#059669';
  if (rating >= 5.5) return '#16A34A';
  if (rating > 4.5)  return '#697585';
  if (rating > 3.5)  return '#F97316';
  return '#DC2626';
}
