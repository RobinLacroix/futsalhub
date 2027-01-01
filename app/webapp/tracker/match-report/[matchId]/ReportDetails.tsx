/** Panneaux de détail du rapport de match, ouverts depuis les briques. Réservés au staff. */
'use client';

import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { conversionRate, type MatchReport, type PlayerLine, type SeasonAverage, type Totals } from '@/lib/matchReport';
import type { MatchEvent } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';
import { PlayerLink } from '../../../components/PlayerLink';
import { useSides } from '../../../manager/analytics/AnalyticsDashboard';
import { abbrevName } from '../../../manager/analytics/playerStats';
import { MatchMomentumChart } from '../../components/MatchMomentumChart';
import { CoachNoteCell } from './CoachNoteCell';

const signed = (v: number) => (v > 0 ? `+${v}` : String(v).replace('-', '−'));
const decimal = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));

function Panel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <section className="min-w-0 rounded-xl border px-4 py-3.5" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      {title && <h3 className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">{title}{hint && <span className="text-xs font-normal" style={{ color: c.text.secondary }}>{hint}</span>}</h3>}
      {children}
    </section>
  );
}

// ─── Joueurs ──────────────────────────────────────────────────────────────────

interface Column { key: string; label: string; title: string; value: (p: PlayerLine) => number | null; cell?: (p: PlayerLine) => ReactNode }

export function PlayersDetail({ report, ratings, notes, onNote }: {
  report: MatchReport; ratings: Record<string, number>; notes: Record<string, number>; onNote: (playerId: string, note: number | null) => void;
}) {
  const c = useTheme().theme.colors;
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: 'seconds', desc: true });
  const columns: Column[] = [
    { key: 'seconds', label: 'Min', title: 'Temps de jeu', value: (p) => p.seconds, cell: (p) => Math.round(p.seconds / 60) },
    { key: 'goals', label: 'B', title: 'Buts', value: (p) => p.goals },
    { key: 'assists', label: 'PD', title: 'Passes décisives', value: (p) => p.assists },
    { key: 'onTarget', label: 'TC', title: 'Tirs cadrés', value: (p) => p.onTarget },
    { key: 'offTarget', label: 'TNC', title: 'Tirs non cadrés', value: (p) => p.offTarget },
    { key: 'recoveries', label: 'Réc', title: 'Récupérations', value: (p) => p.recoveries },
    { key: 'losses', label: 'Prt', title: 'Pertes de balle', value: (p) => p.losses },
    { key: 'goalsFor', label: 'B+', title: 'Buts marqués, joueur sur le terrain', value: (p) => p.goalsFor },
    { key: 'goalsAgainst', label: 'B-', title: 'Buts encaissés, joueur sur le terrain', value: (p) => p.goalsAgainst },
    { key: 'plusMinus', label: '+/-', title: 'Différence de buts, joueur sur le terrain', value: (p) => p.goalsFor - p.goalsAgainst, cell: (p) => signed(p.goalsFor - p.goalsAgainst) },
    { key: 'cards', label: 'Cart', title: 'Cartons', value: (p) => p.yellow + p.red },
    { key: 'rating', label: 'Note', title: 'Note calculée, joueurs de champ', value: (p) => ratings[p.id] ?? null, cell: (p) => (ratings[p.id] === undefined ? '–' : ratings[p.id].toFixed(1).replace('.', ',')) },
  ];
  const active = columns.find((x) => x.key === sort.key)!;
  const rows = [...report.players].sort((a, b) => {
    const [x, y] = [active.value(a), active.value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sort.desc ? y - x : x - y;
  });
  return (
    <Panel title="Statistiques et notes" hint="Notes du staff : jamais visibles par les joueurs">
      <div className="overflow-x-auto pb-36">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <thead>
            <tr style={{ borderBottom: `1px solid ${c.border.strong}` }}>
              <th scope="col" className="py-1.5 text-left font-semibold">Joueur</th>
              {columns.map((col) => (
                <th key={col.key} scope="col" aria-sort={col.key === sort.key ? (sort.desc ? 'descending' : 'ascending') : 'none'} className="px-1 text-right">
                  <button type="button" title={col.title} onClick={() => setSort((s) => ({ key: col.key, desc: s.key === col.key ? !s.desc : true }))} className="inline-flex min-h-8 items-center gap-0.5 font-semibold hover:underline" style={{ color: col.key === sort.key ? c.accent.default : undefined }}>
                    {col.label}{col.key === sort.key && (sort.desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}
                  </button>
                </th>
              ))}
              <th scope="col" className="py-1.5 pl-2 text-right font-semibold">Staff</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} style={{ borderBottom: `1px solid ${c.border.subtle}` }}>
                <th scope="row" className="py-1.5 pr-2 text-left font-medium"><PlayerLink playerId={p.id}>{p.name}</PlayerLink></th>
                {columns.map((col) => <td key={col.key} className="px-1 text-right">{col.cell ? col.cell(p) : col.value(p)}</td>)}
                <td className="pl-2 text-right"><CoachNoteCell value={notes[p.id] ?? null} onChange={(n) => onNote(p.id, n)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Match non suivi en direct : il reste les notes du staff sur les convoqués. */
export function NotesOnly({ players, notes, onNote }: { players: { id: string; name: string }[]; notes: Record<string, number>; onNote: (playerId: string, note: number | null) => void }) {
  const c = useTheme().theme.colors;
  return (
    <Panel title="Notes du staff" hint="Jamais visibles par les joueurs">
      {players.length === 0 ? <p className="text-sm" style={{ color: c.text.secondary }}>Aucun joueur convoqué sur ce match.</p> : (
        <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-1.5 text-sm" style={{ borderBottom: `1px solid ${c.border.subtle}` }}>
              <PlayerLink playerId={p.id}>{p.name}</PlayerLink>
              <CoachNoteCell value={notes[p.id] ?? null} onChange={(n) => onNote(p.id, n)} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ─── Quatuors ─────────────────────────────────────────────────────────────────

export function LineupsDetail({ report }: { report: MatchReport }) {
  const c = useTheme().theme.colors;
  const nameById = new Map(report.players.map((p) => [p.id, abbrevName(p.name)]));
  return (
    <Panel title="Quatuors alignés" hint="Un seul match : des pistes à confirmer sur la saison">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm tabular-nums">
          <thead>
            <tr style={{ borderBottom: `1px solid ${c.border.strong}` }}>
              {['Quatuor', 'Min', 'Buts', 'Tirs pour', 'Tirs contre'].map((h, i) => <th key={h} scope="col" className={`py-1.5 font-semibold ${i === 0 ? 'text-left' : 'px-2 text-right'}`}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {report.lineups.map((l) => (
              <tr key={l.key} style={{ borderBottom: `1px solid ${c.border.subtle}` }}>
                <th scope="row" className="py-1.5 text-left font-medium">{l.playerIds.map((id) => nameById.get(id) ?? '?').join(', ')}</th>
                <td className="px-2 text-right">{decimal(Math.round(l.seconds / 6) / 10)}</td>
                <td className="px-2 text-right font-semibold" style={{ color: l.goalsFor === l.goalsAgainst ? undefined : l.goalsFor > l.goalsAgainst ? c.positive.default : c.negative.default }}>{l.goalsFor}-{l.goalsAgainst}</td>
                <td className="px-2 text-right">{l.shotsFor}</td>
                <td className="px-2 text-right">{l.shotsAgainst}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ─── Déroulé et efficacité ────────────────────────────────────────────────────

export function FlowDetail({ report, season, events, opponent }: { report: MatchReport; season: SeasonAverage | null; events: MatchEvent[]; opponent: string }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const columns: [string, Totals | null][] = [['1re période', report.halves[0]], ['2e période', report.halves[1]], ['Match', report.total], [season ? `Saison (${season.matches})` : 'Saison', season]];
  const pct = (v: number | null) => (v === null ? '–' : `${v} %`);
  const n = (v: number) => decimal(Math.round(v * 10) / 10);
  const rows: [string, (t: Totals) => string][] = [
    ['Nos tirs', (t) => n(t.us.shots)], ['Nos cadrés', (t) => n(t.us.onTarget)], ['Nos buts', (t) => n(t.us.goals)], ['Cadrés convertis', (t) => pct(conversionRate(t.us))],
    ['Tirs adverses', (t) => n(t.them.shots)], ['Cadrés adverses', (t) => n(t.them.onTarget)], ['Buts adverses', (t) => n(t.them.goals)], ['Cadrés adverses convertis', (t) => pct(conversionRate(t.them))],
    ['Récupérations', (t) => n(t.recoveries)], ['Pertes', (t) => n(t.losses)],
  ];
  return (
    <div className="grid gap-3">
      <Panel title="Temps forts" hint="Qui pousse, minute par minute">
        <MatchMomentumChart events={events} teamName="Nous" opponentName={opponent} usColor={us} opponentColor={them} gridColor={c.chartGrid} textColor={c.text.secondary} height={170} />
      </Panel>
      <Panel title="Par période et face à la saison" hint={season ? 'Saison : moyenne des autres matchs suivis en direct' : undefined}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm tabular-nums">
            <thead><tr style={{ borderBottom: `1px solid ${c.border.strong}` }}><th /><>{columns.map(([h]) => <th key={h} scope="col" className="px-2 py-1.5 text-right font-semibold">{h}</th>)}</></tr></thead>
            <tbody>
              {rows.map(([label, cell], i) => (
                <tr key={label} style={{ borderBottom: `1px solid ${i === 3 || i === 7 ? c.border.strong : c.border.subtle}` }}>
                  <th scope="row" className="py-1.5 text-left font-medium">{label}</th>
                  {columns.map(([h, t], k) => <td key={h} className={`px-2 text-right ${k === 2 ? 'font-bold' : ''}`}>{t ? cell(t) : '–'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
