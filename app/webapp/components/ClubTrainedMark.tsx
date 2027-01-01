import { Sprout } from 'lucide-react';

/** Repère « formé au club » posé à côté du nom d'un joueur. */
export function ClubTrainedMark({ size = 14, color, className = '' }: { size?: number; color: string; className?: string }) {
  return (
    <span role="img" aria-label="Formé au club" title="Formé au club" className={`inline-flex shrink-0 align-middle ${className}`} style={{ color }}>
      <Sprout size={size} strokeWidth={2.5} aria-hidden />
    </span>
  );
}
