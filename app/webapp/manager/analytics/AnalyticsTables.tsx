/** Tableaux des panneaux de détail de l'Analyse : matchs, tirs et gardiens, scénarios. */
'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { Player } from '@/types';
import { PlayerLink } from '../../components/PlayerLink';
import { useTheme } from '../../contexts/ThemeContext';
import { RESULT_LETTER, matchReportHref, shortDate } from './AnalyticsDashboard';
import { conversion, type GoalkeeperRow, type HalfTime, type MatchRow } from './teamDashboard';

interface Column<R> {
  head: string;
  cell: (row: R) => ReactNode;
  left?: boolean;
  /** Rend la colonne triable. `null` : valeur inconnue, toujours en dernier. */
  sort?: (row: R) => number | string | null;
}

function sortRows<R>(rows: R[], pick: NonNullable<Column<R>['sort']>, dir: 1 | -1): R[] {
  return [...rows].sort((a, b) => {
    const [x, y] = [pick(a), pick(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return dir * (typeof x === 'string' ? x.localeCompare(String(y), 'fr') : x - Number(y));
  });
}

function DataTable<R>({ rows, columns, rowKey, empty }: {
  rows: R[]; columns: Column<R>[]; rowKey: (row: R) => string; empty: string;
}) {
  const c = useTheme().theme.colors;
  const [sort, setSort] = useState<{ head: string; dir: 1 | -1 } | null>(null);
  const pick = columns.find((col) => col.head === sort?.head)?.sort;
  const sorted = sort && pick ? sortRows(rows, pick, sort.dir) : rows;
  // Premier clic : le plus grand d'abord pour un chiffre, A à Z pour un texte. Second clic : l'inverse.
  const sortBy = (col: Column<R>) => setSort((s) => (s?.head === col.head ? { head: col.head, dir: s.dir === 1 ? -1 : 1 } : { head: col.head, dir: col.left ? 1 : -1 }));
  if (rows.length === 0) return <p className="py-8 text-center text-sm" style={{ color: c.text.secondary }}>{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl px-4 py-2" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}` }}>
      <table className="w-full border-collapse text-sm tabular-nums" style={{ color: c.text.primary }}>
        <thead>
          <tr className="text-xs" style={{ color: c.text.secondary }}>
            {columns.map((col) => (
              <th
                key={col.head} scope="col" className={`whitespace-nowrap px-2 font-medium first:pl-0 ${col.left ? 'text-left' : 'text-right'}`}
                aria-sort={sort?.head === col.head ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
              >
                {col.sort ? (
                  <button type="button" onClick={() => sortBy(col)} className="min-h-9 hover:underline" style={sort?.head === col.head ? { color: c.accent.default, fontWeight: 700 } : undefined}>
                    {col.head}{sort?.head === col.head && (sort.dir === 1 ? ' ▲' : ' ▼')}
                  </button>
                ) : col.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)} style={{ borderTop: `1px solid ${c.border.subtle}` }}>
              {columns.map((col) => (
                <td key={col.head} className={`px-2 py-2 first:pl-0 ${col.left ? 'min-w-40 text-left' : 'whitespace-nowrap text-right'}`}>{col.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const recentFirst = (rows: MatchRow[]) => [...rows].reverse();
const ratio = (goals: number, shots: number) => { const v = conversion(goals, shots); return v === null ? '—' : `${v} %`; };

function useMatchColumns(): Column<MatchRow>[] {
  const c = useTheme().theme.colors;
  const color = { W: c.positive.default, D: c.warning.default, L: c.negative.default };
  return [
    {
      head: 'Match', left: true, sort: (m) => m.title,
      cell: (m) => (
        <>
          <Link href={matchReportHref(m.id)} prefetch={false} className="font-medium underline-offset-2 hover:underline">{m.title}</Link>
          <span className="block text-xs" style={{ color: c.text.secondary }}>
            {[shortDate(m.date), m.competition, m.location].filter(Boolean).join(' · ')}
          </span>
        </>
      ),
    },
    { head: 'Score', sort: (m) => m.scored - m.conceded, cell: (m) => <b style={{ color: color[m.result] }}>{RESULT_LETTER[m.result]} {m.scored}-{m.conceded}</b> },
  ];
}

export function MatchesTable({ matches }: { matches: MatchRow[] }) {
  const base = useMatchColumns();
  const live = (pick: (m: MatchRow) => ReactNode) => (m: MatchRow) => (m.tracked ? pick(m) : '—');
  const known = (pick: (m: MatchRow) => number) => (m: MatchRow) => (m.tracked ? pick(m) : null);
  return (
    <DataTable
      rows={recentFirst(matches)}
      rowKey={(m) => m.id}
      empty="Aucun match joué sur cette sélection."
      columns={[
        ...base,
        { head: 'Tirs (cadrés)', sort: known((m) => m.shots), cell: live((m) => `${m.shots} (${m.shotsOnTarget})`) },
        { head: 'Tirs adv. (cadrés)', sort: known((m) => m.opponentShots), cell: live((m) => `${m.opponentShots} (${m.opponentShotsOnTarget})`) },
        { head: 'Récup.', sort: known((m) => m.recoveries), cell: live((m) => m.recoveries) },
        { head: 'Pertes', sort: known((m) => m.ballLosses), cell: live((m) => m.ballLosses) },
        {
          head: 'Suivi en direct',
          cell: (m) => (
            <Link href={`/webapp/tracker/matchrecorder?matchId=${m.id}`} prefetch={false} className="underline-offset-2 hover:underline">
              {m.tracked ? 'Ouvrir' : 'Non suivi'}
            </Link>
          ),
        },
      ]}
    />
  );
}

export function EfficiencyTable({ matches }: { matches: MatchRow[] }) {
  const base = useMatchColumns();
  return (
    <DataTable
      rows={recentFirst(matches.filter((m) => m.tracked))}
      rowKey={(m) => m.id}
      empty="Aucun match suivi en direct sur cette sélection."
      columns={[
        ...base,
        { head: 'Tirs cadrés', sort: (m) => m.shotsOnTarget, cell: (m) => m.shotsOnTarget },
        { head: 'Convertis', sort: (m) => conversion(m.scored, m.shotsOnTarget), cell: (m) => <b>{ratio(m.scored, m.shotsOnTarget)}</b> },
        { head: 'Cadrés adv.', sort: (m) => m.opponentShotsOnTarget, cell: (m) => m.opponentShotsOnTarget },
        { head: 'Convertis adv.', sort: (m) => conversion(m.conceded, m.opponentShotsOnTarget), cell: (m) => <b>{ratio(m.conceded, m.opponentShotsOnTarget)}</b> },
      ]}
    />
  );
}

export function GoalkeepersTable({ rows, playerById }: { rows: GoalkeeperRow[]; playerById: ReadonlyMap<string, Player> }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.playerId}
      empty="Aucun tir adverse relevé avec un gardien identifié."
      columns={[
        {
          head: 'Gardien', left: true,
          cell: (r) => {
            const p = playerById.get(r.playerId);
            return <PlayerLink playerId={r.playerId}>{p ? `${p.first_name} ${p.last_name}` : 'Gardien'}</PlayerLink>;
          },
        },
        { head: 'Tirs cadrés subis', sort: (r) => r.shotsFaced, cell: (r) => r.shotsFaced },
        { head: 'Buts encaissés', sort: (r) => r.goalsConceded, cell: (r) => r.goalsConceded },
        {
          head: 'Tirs arrêtés',
          sort: (r) => { const v = conversion(r.goalsConceded, r.shotsFaced); return v === null ? null : 100 - v; },
          cell: (r) => { const v = conversion(r.goalsConceded, r.shotsFaced); return <b>{v === null ? '—' : `${100 - v} %`}</b>; },
        },
      ]}
    />
  );
}

const HALF_TIME: Record<HalfTime, string> = { lead: 'Devant', tie: 'Égalité', trail: 'Menés' };

export function ScenariosTable({ matches }: { matches: MatchRow[] }) {
  const base = useMatchColumns();
  return (
    <DataTable
      rows={recentFirst(matches)}
      rowKey={(m) => m.id}
      empty="Aucun match joué sur cette sélection."
      columns={[
        ...base,
        { head: 'Premier but', cell: (m) => (m.scenario?.first == null ? '—' : m.scenario.first === 'us' ? 'Nous' : 'Adversaire') },
        { head: 'À la pause', cell: (m) => (m.scenario ? `${HALF_TIME[m.scenario.halfTime]} ${m.scenario.halfTimeScore}` : '—') },
      ]}
    />
  );
}
