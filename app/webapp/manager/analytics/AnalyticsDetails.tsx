/** Contenu des sections de l'Analyse (hors joueurs, cf. PlayersDetail) : l'essentiel d'abord, puis le détail. */
'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { ChevronRight, Sparkles } from 'lucide-react';
import { deltaColor } from '@/lib/design/tokens';
import type { Match, MatchEvent, Player } from '@/types';
import { useTheme } from '../../contexts/ThemeContext';
import {
  DETAIL_NAV_LABELS, GoalTypesLegend, PeriodsChart, SCENARIOS, SeasonChart, SidesLegend,
  matchReportHref, shortDate, signed, useSides, type DetailKey,
} from './AnalyticsDashboard';
import { EfficiencyTable, GoalkeepersTable, MatchesTable, ScenariosTable } from './AnalyticsTables';
import { ComboRankingTable } from './ComboRankingTable';
import type { Insight } from './coachInsights';
import { comboPicks, type ComboStats } from './combos';
import { Facts, Panel, type Fact } from './DetailShell';
import { MatchMomentsView } from './MatchMomentsView';
import { fmtTime } from './playerStats';
import { PERIOD_LABELS, conversion, type GoalTypeRow, type MatchRow, type TeamDashboard, type WinRecord } from './teamDashboard';
import { EmptyState } from './ui';

const wins = (r: WinRecord) => (r.total === 0 ? '—' : `${r.wins} V sur ${r.total}`);
const winRatio = (r: WinRecord) => (r.total === 0 ? 0 : r.wins / r.total);
const recordOf = (rows: MatchRow[]): WinRecord => ({ wins: rows.filter((m) => m.result === 'W').length, total: rows.length });
const pct = (v: number | null) => (v === null ? '—' : `${v} %`);

// ─── Saison ───────────────────────────────────────────────────────────────────

export function SeasonDetail({ data }: { data: TeamDashboard }) {
  const { matches, threshold } = data;
  const isHome = (m: MatchRow) => m.location.toLowerCase().includes('dom');
  const records: [string, WinRecord][] = [
    ['À domicile', recordOf(matches.filter(isHome))],
    ['À l’extérieur', recordOf(matches.filter((m) => !isHome(m)))],
    [`${threshold.value} encaissé${threshold.value > 1 ? 's' : ''} ou moins`, threshold.below],
    [`${threshold.value + 1} encaissés ou plus`, threshold.above],
  ];
  return (
    <div className="flex flex-col gap-3">
      <Facts items={records.filter(([, r]) => r.total > 0).map(([label, r]) => ({ label, value: wins(r), ratio: winRatio(r) }))} />
      {matches.length > 0 && (
        <Panel title="Buts par match" hint={<GoalTypesLegend matches={matches} className="flex" />}>
          <SeasonChart matches={matches} threshold={threshold.value} detailed />
        </Panel>
      )}
      <MatchesTable matches={matches} />
    </div>
  );
}

// ─── À retenir ────────────────────────────────────────────────────────────────

const INSIGHT_GROUPS: { title: string; levels: Insight['level'][] }[] = [
  { title: 'À travailler', levels: ['alert', 'warning'] },
  { title: 'Points forts', levels: ['positive'] },
  { title: 'Pistes', levels: ['info'] },
];

export function InsightsDetail({ insights, onOpen }: { insights: Insight[]; onOpen: (key: DetailKey) => void }) {
  const c = useTheme().theme.colors;
  const color = { alert: c.negative.default, warning: c.warning.default, positive: c.positive.default, info: c.accent.default };
  if (insights.length === 0) {
    return <EmptyState icon={Sparkles} title="Pas assez de données" description="Suivez davantage de matchs en direct pour faire ressortir des tendances." compact />;
  }
  const groups = INSIGHT_GROUPS
    .map((g) => ({ title: g.title, items: insights.filter((i) => g.levels.includes(i.level)) }))
    .filter((g) => g.items.length > 0);
  return (
    <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))]">
      {groups.map((g) => (
        <Panel key={g.title} title={g.title} hint={String(g.items.length)}>
          <ul className="m-0 flex list-none flex-col p-0">
            {g.items.map((i, index) => {
              const { target } = i;
              const body = (
                <>
                  <i.Icon size={18} className="mt-0.5 shrink-0" style={{ color: color[i.level] }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold" style={{ color: c.text.primary }}>{i.title}</span>
                    <span className="block text-sm" style={{ color: c.text.secondary }}>{i.body}</span>
                  </span>
                </>
              );
              const row = 'flex w-full gap-3 rounded-lg px-2 py-2.5 text-left';
              return (
                <li key={i.title} style={{ borderTop: index > 0 ? `1px solid ${c.border.subtle}` : undefined }}>
                  {target ? (
                    <button type="button" onClick={() => onOpen(target)} title={`Voir ${DETAIL_NAV_LABELS[target]}`} className={`${row} cursor-pointer transition-colors hover:bg-[var(--hover)]`} style={{ '--hover': c.bg.sunken } as CSSProperties}>
                      {body}
                      <ChevronRight size={16} className="mt-0.5 shrink-0" style={{ color: c.text.tertiary }} aria-hidden />
                    </button>
                  ) : <div className={row}>{body}</div>}
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}

// ─── Quand ────────────────────────────────────────────────────────────────────

export function PeriodsDetail({ data, matches, eventsByMatch, filteredMatchIds }: {
  data: TeamDashboard; matches: Match[]; eventsByMatch: Record<string, MatchEvent[]>; filteredMatchIds: Set<string>;
}) {
  const c = useTheme().theme.colors;
  const gap = (p: { scored: number; conceded: number }) => p.scored - p.conceded;
  const sorted = data.periods.map((p, i) => ({ ...p, label: PERIOD_LABELS[i] })).sort((a, b) => gap(b) - gap(a));
  const half = (from: number) => data.periods.slice(from, from + 4)
    .reduce((s, p) => ({ scored: s.scored + p.scored, conceded: s.conceded + p.conceded }), { scored: 0, conceded: 0 });
  const fact = (label: string, p: { scored: number; conceded: number }, sub?: string): Fact => ({
    label, value: `${p.scored}-${p.conceded}`, sub, tone: gap(p) > 0 ? 'good' : gap(p) < 0 ? 'bad' : undefined,
  });
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  return (
    <div className="flex flex-col gap-3">
      {data.trackedCount > 0 && (
        <Facts items={[
          fact('Meilleur moment', best, best.label),
          fact('Moment le plus fragile', worst, worst.label),
          fact('1re période', half(0), 'marqués, encaissés'),
          fact('2e période', half(4), 'marqués, encaissés'),
        ]} />
      )}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Panel title="Buts par quart de mi-temps" hint={<SidesLegend />}>
          <PeriodsChart periods={data.periods} height={200} />
          <p className="m-0 text-xs" style={{ color: c.text.secondary }}>
            Chaque mi-temps est coupée en quatre parts égales, de son début à son dernier événement relevé.
          </p>
        </Panel>
        <Panel title="Qui domine, minute par minute">
          <MatchMomentsView matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} bare />
        </Panel>
      </div>
    </div>
  );
}

// ─── Comment ──────────────────────────────────────────────────────────────────

/** Une carte par type de but : le total, puis son évolution match par match. */
export function TypesDetail({ data, goalsByType }: { data: TeamDashboard; goalsByType: GoalTypeRow[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { us, them } = useSides();
  // Même échelle sur les quatre cartes, sinon elles ne se comparent pas.
  const all = goalsByType.flatMap((g) => data.matches.flatMap((m) => [m.scoredByType[g.key], m.concededByType[g.key]]));
  const max = Math.max(1, ...all);
  const total = { scored: goalsByType.reduce((s, g) => s + g.scored, 0), conceded: goalsByType.reduce((s, g) => s + g.conceded, 0) };
  const share = (v: number, sum: number) => (sum > 0 ? `${Math.round((v / sum) * 100)} %` : '—');
  const unknown = data.matches.reduce((s, m) => s + m.scoredByType.unknown + m.concededByType.unknown, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end text-xs" style={{ color: c.text.secondary }}><SidesLegend /></div>
      <div className="grid gap-3 lg:grid-cols-2">
        {goalsByType.map((g) => (
          <Panel
            key={g.key} title={g.label}
            hint={<b className="text-lg tabular-nums" style={{ color: deltaColor(theme, g.scored - g.conceded) }}>{signed(g.scored - g.conceded)}</b>}
          >
            <p className="m-0 text-sm" style={{ color: c.text.secondary }}>
              <b style={{ color: c.text.primary }}>{g.scored}</b> marqués ({share(g.scored, total.scored)} des nôtres),{' '}
              <b style={{ color: c.text.primary }}>{g.conceded}</b> encaissés ({share(g.conceded, total.conceded)})
            </p>
            <div className="flex h-28 gap-1">
              {data.matches.map((m) => {
                const bars = [{ v: m.scoredByType[g.key], color: us, up: true }, { v: m.concededByType[g.key], color: them, up: false }];
                return (
                  <Link
                    key={m.id} href={matchReportHref(m.id)} prefetch={false}
                    title={`${m.title}, ${shortDate(m.date)} : ${bars[0].v} marqués, ${bars[1].v} encaissés`}
                    className="flex min-w-0 flex-1 flex-col items-center rounded hover:bg-black/5"
                  >
                    {bars.map((b) => (
                      <span
                        key={String(b.up)} className={`flex w-full flex-1 items-center gap-0.5 text-[11px] leading-none tabular-nums ${b.up ? 'flex-col-reverse' : 'flex-col'}`}
                        style={b.up ? { borderBottom: `1px solid ${c.border.strong}` } : undefined}
                      >
                        <span className={`w-full max-w-5 ${b.up ? 'rounded-t-sm' : 'rounded-b-sm'}`} style={{ height: `${(b.v / max) * 76}%`, background: b.color }} />
                        {b.v > 0 && b.v}
                      </span>
                    ))}
                  </Link>
                );
              })}
            </div>
          </Panel>
        ))}
      </div>
      <p className="m-0 text-xs" style={{ color: c.text.secondary }}>
        Une colonne par match, du plus ancien au plus récent, à la même échelle sur les quatre cartes.
        {unknown > 0 && ` ${unknown} buts au score n’ont pas de type relevé et n’apparaissent pas ici.`}
      </p>
    </div>
  );
}

// ─── Efficacité ───────────────────────────────────────────────────────────────

export function EfficiencyDetail({ data, playerById }: { data: TeamDashboard; playerById: ReadonlyMap<string, Player> }) {
  const e = data.efficiency;
  const ours = conversion(e.goals, e.shotsOnTarget);
  const theirs = conversion(e.opponentGoals, e.opponentShotsOnTarget);
  const perMatch = (v: number) => (v / Math.max(1, data.trackedCount)).toFixed(1).replace('.', ',');
  const perGoal = (shots: number, goals: number) => (goals > 0 ? (shots / goals).toFixed(1).replace('.', ',') : '—');
  const better = ours !== null && theirs !== null && ours !== theirs ? (ours > theirs ? 'good' : 'bad') : undefined;
  return (
    <div className="flex flex-col gap-3">
      {data.trackedCount > 0 && (
        <Facts items={[
          { label: 'Nos tirs cadrés convertis', value: pct(ours), sub: `${e.goals} buts sur ${e.shotsOnTarget} cadrés`, tone: better },
          { label: 'Ceux de l’adversaire', value: pct(theirs), sub: `${e.opponentGoals} buts sur ${e.opponentShotsOnTarget} cadrés` },
          { label: 'Tirs pour marquer un but', value: perGoal(e.shots, e.goals), sub: `${perGoal(e.opponentShots, e.opponentGoals)} pour l’adversaire` },
          { label: 'Tirs cadrés arrêtés', value: theirs === null ? '—' : `${100 - theirs} %`, sub: 'tous gardiens' },
          { label: 'Récupérations par match', value: perMatch(e.recoveries), sub: `${perMatch(e.ballLosses)} pertes de balle` },
        ]} />
      )}
      <GoalkeepersTable rows={data.goalkeepers} playerById={playerById} />
      <EfficiencyTable matches={data.matches} />
    </div>
  );
}

// ─── Associations ─────────────────────────────────────────────────────────────

export function CombosDetail({ combos, playerById }: { combos: Map<string, ComboStats>; playerById: Map<string, Player> }) {
  const picks = comboPicks(combos);
  const names = (x: ComboStats) => x.playerIds.map((id) => playerById.get(id)?.last_name ?? '?').join(', ');
  const fact = (label: string, x: ComboStats | undefined, tone: Fact['tone']): Fact[] =>
    (x ? [{ label: `${label}, ${fmtTime(x.sharedTimeSec)} ensemble`, value: signed(x.pmGoals), sub: names(x), tone }] : []);
  return (
    <div className="flex flex-col gap-3">
      <Facts items={[
        ...fact('Meilleure ligne', picks.line, 'good'),
        ...fact('Meilleur trio', picks.trio, 'good'),
        ...fact('Meilleur duo', picks.duo, 'good'),
        ...fact('Duo à surveiller', picks.weakDuo, 'bad'),
      ]} />
      <ComboRankingTable allStats={combos} playerById={playerById} />
    </div>
  );
}

// ─── Scénario ─────────────────────────────────────────────────────────────────

export function ScenariosDetail({ data }: { data: TeamDashboard }) {
  const c = useTheme().theme.colors;
  return (
    <div className="flex flex-col gap-3">
      <Facts items={SCENARIOS.map(({ label, pick }) => {
        const r = pick(data.scenarios);
        return { label, value: wins(r), ratio: winRatio(r) };
      })} />
      <ScenariosTable matches={data.matches} />
      <p className="m-0 text-xs" style={{ color: c.text.secondary }}>
        Un tiret signale un match sans suivi en direct, ou dont les buts suivis ne correspondent pas au score : il n&apos;entre pas dans les totaux.
      </p>
    </div>
  );
}
