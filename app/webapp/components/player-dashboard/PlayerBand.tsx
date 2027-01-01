'use client';

/** Bandeau de la fiche joueur, commun au staff et à l'espace joueur. */
import type { ReactNode } from 'react';
import { strongFootLabel } from '@/lib/playerVocabulary';
import type { Player } from '@/types';
import { ClubTrainedMark } from '../ClubTrainedMark';
import { PlayerSwitcher, type PlayerSwitch } from '../PlayerSwitcher';

export type MatchTypeFilter = 'all' | 'Championnat' | 'Coupe' | 'Amical';

export const MATCH_TYPE_TABS: { value: MatchTypeFilter; label: string }[] = [
  { value: 'all',          label: 'Tous' },
  { value: 'Championnat',  label: 'Championnat' },
  { value: 'Coupe',        label: 'Coupe' },
  { value: 'Amical',       label: 'Amical' },
];

const POSITION_MAP: Record<string, { abbr: string; color: string }> = {
  Gardien: { abbr: 'GB',  color: '#d97706' },
  Ailier:  { abbr: 'AIL', color: '#2563eb' },
  Meneur:  { abbr: 'MEN', color: '#059669' },
  Pivot:   { abbr: 'PIV', color: '#ea580c' },
};

function calcAge(birthDate: string): number {
  const today = new Date();
  const birth = new Date(birthDate);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

/** Bandeau de la fiche. Affiché dès le chargement quand on passe d'un joueur à l'autre. */
export function PlayerBand({ badge, lastName, firstName, playerSwitch, meta, children }: {
  badge?: ReactNode;
  lastName: string;
  firstName: string;
  playerSwitch?: PlayerSwitch | null;
  /** Ligne sous le nom : poste, âge, pied. */
  meta?: ReactNode;
  /** À droite : chiffres clés et filtre. */
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl mb-2.5 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3 lg:min-h-[88px]" style={{ background: '#1B2F52' }}>
      <div
        className="w-14 h-14 shrink-0 rounded-full flex items-center justify-center text-xl font-black border-[3px] text-white"
        style={{ borderColor: 'rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.08)' }}
      >
        {badge}
      </div>
      {playerSwitch && <PlayerSwitcher {...playerSwitch} />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xl font-black text-white tracking-wide leading-tight">
          {lastName.toUpperCase()}
          <span className="ml-2 text-base font-medium" style={{ color: 'rgba(255,255,255,0.65)' }}>{firstName}</span>
        </p>
        {meta}
      </div>
      {children}
    </div>
  );
}

/** Ligne sous le nom : poste, âge, pied, statut. */
export function PlayerBandMeta({ player }: { player: Player }) {
  const key = Object.keys(POSITION_MAP).find(k => (player.position || '').toLowerCase().startsWith(k.toLowerCase()));
  const pos = key ? POSITION_MAP[key] : { abbr: (player.position || '?').slice(0, 3).toUpperCase(), color: '#64748b' };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <span className="px-2 py-0.5 rounded-full text-xs font-bold text-white" style={{ background: pos.color }}>
        {pos.abbr}
      </span>
      <span className="text-sm font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
        {player.birth_date ? `${calcAge(player.birth_date)} ans · ` : ''}{strongFootLabel(player.strong_foot)}
      </span>
      {player.club_trained && (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ border: '1px solid #5EEAD4', color: '#5EEAD4' }}>
          <ClubTrainedMark size={13} color="#5EEAD4" /> Formé au club
        </span>
      )}
      {player.status && player.status !== 'Actif' && player.status !== 'active' && (
        <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ border: '1px solid #FBBF24', color: '#FBBF24' }}>
          {player.status}
        </span>
      )}
    </div>
  );
}

export interface PlayerBandStatsProps {
  stats: { matches_played: number; goals: number; assists: number; mvp_count: number; victories: number; draws: number; defeats: number } | null;
  filter: MatchTypeFilter;
  onFilterChange: (filter: MatchTypeFilter) => void;
}

/** Chiffres clés et filtre de compétition. */
export function PlayerBandStats({ stats, filter, onFilterChange }: PlayerBandStatsProps) {
  const played = stats ? stats.victories + stats.draws + stats.defeats : 0;
  const winPct = stats && played > 0 ? Math.round((stats.victories / played) * 100) : null;
  return (
    <div className="flex flex-col items-start gap-1.5 lg:items-end">
      <dl className="m-0 flex gap-4">
        {[
          { label: 'Matchs', value: stats?.matches_played },
          { label: 'Buts', value: stats?.goals },
          { label: 'Passes déc.', value: stats?.assists },
          { label: 'MVP', value: stats?.mvp_count },
          { label: 'Victoires', value: winPct === null ? undefined : `${winPct} %` },
        ].map(kpi => (
          <div key={kpi.label} className="flex flex-col-reverse text-center">
            <dt className="text-xs" style={{ color: 'rgba(255,255,255,0.65)' }}>{kpi.label}</dt>
            <dd className="m-0 text-lg font-bold leading-tight text-white tabular-nums">{kpi.value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div role="group" aria-label="Compétition" className="flex flex-wrap gap-1">
        {MATCH_TYPE_TABS.map(tab => {
          const active = filter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(tab.value)}
              className="rounded-full px-3 py-1 text-xs font-semibold transition-colors"
              style={{ background: active ? '#2563EB' : 'rgba(255,255,255,0.1)', color: active ? '#fff' : 'rgba(255,255,255,0.75)' }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
