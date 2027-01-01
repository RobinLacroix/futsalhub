/** Liste de l'Effectif : mêmes joueurs, deux jeux de colonnes (séances ou matchs). */
'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { lightColors } from '@/lib/design/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { ClubTrainedMark } from '../../components/ClubTrainedMark';
import { PlayerLink } from '../../components/PlayerLink';
import type { PlayerSessionStats } from './sessionStats';

export type Columns = 'seances' | 'matchs';
export type SortKey =
  | 'name' | 'position'
  | 'seances' | 'attendance' | 'form' | 'absent' | 'late'
  | 'matches' | 'goals' | 'assists' | 'mvp_count' | 'plus_minus';
export type SortDir = 'asc' | 'desc';

export const COLUMN_SETS: Record<Columns, { key: SortKey; label: string; full: string }[]> = {
  seances: [
    { key: 'seances', label: 'Séances', full: 'Séances suivies avec cette équipe, retards compris' },
    { key: 'attendance', label: 'Prés.', full: 'Part des séances suivies avec cette équipe' },
    { key: 'form', label: 'Forme', full: 'Forme physique sur 10, 5 dernières séances' },
    { key: 'absent', label: 'Abs.', full: 'Absences' },
    { key: 'late', label: 'Ret.', full: 'Retards' },
  ],
  matchs: [
    { key: 'matches', label: 'Matchs', full: 'Matchs joués' },
    { key: 'goals', label: 'Buts', full: 'Buts' },
    { key: 'assists', label: 'PD', full: 'Passes décisives' },
    { key: 'mvp_count', label: 'MVP', full: 'Titres de MVP' },
    { key: 'plus_minus', label: '+/−', full: 'Buts pour moins buts contre, joueur sur le terrain' },
  ],
};

export interface SquadRow {
  id: string;
  lastName: string;
  firstName: string;
  clubTrained: boolean;
  position: { abbr: string; color: string; bg: string };
  /** Statut à signaler (muté, blessé…), `null` pour un joueur actif. */
  status: { label: string; color: string; bg: string } | null;
  session: PlayerSessionStats | undefined;
  matches: number;
  goals: number;
  assists: number;
  mvp: number;
  /** `undefined` tant que les événements ne sont pas chargés. */
  plusMinus: number | undefined;
}

/** Texte blanc sur violet pour le choix actif, texte plein sur le fond de page pour l'autre. */
export function ColumnSwitch({ value, onChange }: { value: Columns; onChange: (next: Columns) => void }) {
  const c = useTheme().theme.colors;
  return (
    <div role="group" aria-label="Colonnes affichées" className="inline-flex shrink-0 gap-0.5 rounded-lg p-0.5" style={{ background: c.bg.canvas, border: `1px solid ${c.text.tertiary}` }}>
      {([['seances', 'Séances'], ['matchs', 'Matchs']] as const).map(([key, label]) => {
        const active = key === value;
        return (
          <button
            key={key} type="button" aria-pressed={active} onClick={() => onChange(key)}
            className="h-8 cursor-pointer rounded-md px-4 text-sm font-semibold"
            style={{ background: active ? lightColors.accent.default : c.bg.canvas, color: active ? c.text.onFill : c.text.primary }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function SquadTable({ rows, columns, sortKey, sortDir, onSort, canEdit, onEdit, onDelete, emptyLabel }: {
  rows: SquadRow[];
  columns: Columns;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
  canEdit: boolean;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  emptyLabel: string;
}) {
  const router = useRouter();
  const c = useTheme().theme.colors;
  const level = (v: number, good: number, fair: number) => (v >= good ? c.positive.default : v >= fair ? c.warning.default : c.negative.default);

  const cell = (row: SquadRow, key: SortKey): ReactNode => {
    const s = row.session;
    const none = <span style={{ color: c.text.tertiary }}>—</span>;
    const count = (v: number) => <span style={{ color: v > 0 ? c.text.primary : c.text.tertiary }}>{v}</span>;
    switch (key) {
      case 'seances': return s ? count(s.sessions) : none;
      case 'attendance': return s?.attendance == null ? none : <span style={{ color: level(s.attendance, 80, 60) }}>{s.attendance} %</span>;
      case 'form': return s?.form == null ? none : <span style={{ color: level(s.form, 7, 5) }}>{s.form.toFixed(1).replace('.', ',')}</span>;
      case 'absent': return s ? count(s.absent) : none;
      case 'late': return s ? count(s.late) : none;
      case 'matches': return count(row.matches);
      case 'goals': return count(row.goals);
      case 'assists': return count(row.assists);
      case 'mvp_count': return count(row.mvp);
      case 'plus_minus': {
        const v = row.plusMinus;
        if (v === undefined) return none;
        return <span style={{ color: v > 0 ? c.positive.default : v < 0 ? c.negative.default : c.text.secondary }}>{v > 0 ? `+${v}` : String(v).replace('-', '−')}</span>;
      }
      default: return null;
    }
  };

  const header = (key: SortKey, label: string, full: string, className: string) => {
    const active = key === sortKey;
    const Arrow = sortDir === 'asc' ? ChevronUp : ChevronDown;
    return (
      <th key={key} scope="col" aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined} className={`p-0 ${className}`}>
        <button
          type="button" title={full} onClick={() => onSort(key)}
          className={`inline-flex h-9 w-full cursor-pointer items-center gap-0.5 px-0.5 text-[11px] font-semibold sm:px-1 sm:text-xs ${className.includes('text-left') ? 'justify-start' : 'justify-center'}`}
          style={{ color: active ? c.accent.default : c.text.secondary }}
        >
          {label}{active && <Arrow size={12} aria-hidden />}
        </button>
      </th>
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr style={{ borderBottom: `1px solid ${c.border.strong}` }}>
            {header('position', 'Pos.', 'Poste', 'w-11 sm:w-14')}
            {header('name', 'Nom', 'Nom', 'text-left')}
            {COLUMN_SETS[columns].map((col) => header(col.key, col.label, col.full, 'w-[42px] sm:w-[72px]'))}
            {canEdit && <th scope="col" className="hidden w-16 sm:table-cell"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={8} className="px-4 py-12 text-center text-sm" style={{ color: c.text.secondary }}>{emptyLabel}</td></tr>
          )}
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={() => router.push(`/webapp/manager/squad/${row.id}`)}
              className="h-[34px] cursor-pointer transition-colors hover:bg-[var(--hover)]"
              style={{ borderBottom: `1px solid ${c.border.subtle}`, '--hover': c.accent.subtle } as React.CSSProperties}
            >
              <td className="text-center" style={{ boxShadow: `inset 3px 0 0 ${row.position.color}` }}>
                <span className="inline-block rounded px-1.5 py-0.5 text-[11px] font-bold" style={{ background: row.position.bg, color: row.position.color }}>{row.position.abbr}</span>
              </td>
              <td className="px-1">
                <span className="flex items-center gap-1.5">
                  <PlayerLink playerId={row.id} style={{ color: c.text.primary }}>
                    <span className="font-bold">{row.lastName.toUpperCase()}</span>{' '}
                    <span className="block sm:inline" style={{ color: c.text.secondary }}>{row.firstName}</span>
                  </PlayerLink>
                  {row.clubTrained && <ClubTrainedMark color={c.positive.default} />}
                  {row.status && (
                    <span className="hidden whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold sm:inline" style={{ background: row.status.bg, color: row.status.color }}>{row.status.label}</span>
                  )}
                </span>
              </td>
              {COLUMN_SETS[columns].map((col) => (
                <td key={col.key} className="whitespace-nowrap text-center font-semibold tabular-nums">{cell(row, col.key)}</td>
              ))}
              {canEdit && (
                <td className="hidden pr-2 text-right sm:table-cell" onClick={(e) => e.stopPropagation()}>
                  <span className="inline-flex gap-1">
                    <button type="button" onClick={() => onEdit(row.id)} aria-label={`Modifier ${row.firstName} ${row.lastName}`} title="Modifier" className="cursor-pointer rounded p-1" style={{ color: c.text.secondary }}><Pencil size={14} /></button>
                    <button type="button" onClick={() => onDelete(row.id)} aria-label={`Retirer ${row.firstName} ${row.lastName} de l'effectif`} title="Retirer de l'effectif" className="cursor-pointer rounded p-1" style={{ color: c.negative.default }}><Trash2 size={14} /></button>
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
