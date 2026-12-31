/**
 * Analyse des matchs : toute la saison sur un écran d'ordinateur, sur le même
 * principe que la fiche joueur (squad/[playerId]/PlayerDashboard.tsx). Chaque
 * brique résume une section et l'ouvre en entier au clic (`onOpen`).
 */
'use client';

import { useMemo, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronRight, TrendingUp } from 'lucide-react';
import { dataColor, deltaColor } from '@/lib/design/tokens';
import { SPOT_KEYS, SPOT_LABELS, type LocatedEvent } from '@/lib/shotLocation';
import type { Player } from '@/types';
import { useTheme } from '../../contexts/ThemeContext';
import { ZonePitch } from './ShotZonesView';
import { computeShotZones, type ShotZone } from './shotZones';
import { MIN_COMBO_SEC, comboPicks, type ComboStats } from './combos';
import { GOAL_TYPES, GOAL_TYPE_LABELS, goalTypeColors } from './goalTypes';
import { abbrevName, fmtTime, type PlayerStats } from './playerStats';
import { conversion, type GoalSplit, type GoalTypeRow, type MatchRow, type Signal, type TeamDashboard, type WinRecord } from './teamDashboard';

/** Sections qu'une brique peut ouvrir. */
export const DETAIL_KEYS = ['matches', 'insights', 'periods', 'types', 'efficiency', 'shots', 'players', 'combos', 'scenarios'] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];

export const DETAIL_TITLES: Record<DetailKey, string> = {
  matches: 'Saison match par match',
  insights: 'À retenir',
  periods: 'Quand les buts tombent',
  types: 'Comment les buts viennent',
  efficiency: 'Efficacité et gardiens',
  shots: 'Zones de tir',
  players: 'Joueurs',
  combos: 'Associations',
  scenarios: 'Scénario des matchs',
};

/** Libellés courts : ceux des briques, repris par la barre de sections. */
export const DETAIL_NAV_LABELS: Record<DetailKey, string> = {
  matches: 'Saison', insights: 'À retenir', periods: 'Quand', types: 'Comment', efficiency: 'Efficacité',
  shots: 'Zones de tir', players: 'Joueurs', combos: 'Associations', scenarios: 'Scénario',
};

export const RESULT_LETTER = { W: 'V', D: 'N', L: 'D' } as const;

export const matchReportHref = (id: string) => `/webapp/tracker/match-report/${id}`;
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const signed = (v: number) => (v > 0 ? `+${v}` : String(v).replace('-', '−'));
const decimal = (v: number) => v.toFixed(1).replace('.', ',');
const percent = (v: number | null) => (v === null ? '—' : `${v} %`);

const KEY_PLAYERS = 5;
const MAX_SIGNALS = 4;

/** Nos couleurs et celles de l'adversaire, les mêmes que sur « Moments du match ». */
export function useSides() {
  const c = useTheme().theme.colors;
  return { us: c.chartSeries[0], them: c.chartSeries[3] };
}

// ─── Briques ──────────────────────────────────────────────────────────────────

const TILE = 'border border-[var(--edge)] flex w-full min-w-0 flex-col gap-1 rounded-xl px-3.5 py-2.5 text-left';

function useTileStyle(): CSSProperties {
  const c = useTheme().theme.colors;
  return { background: c.bg.surface, color: c.text.primary, '--edge': c.border.subtle, '--edge-hover': c.accent.default, '--accent': c.accent.default } as CSSProperties;
}

function TileHead({ title, hint }: { title: string; hint?: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <span className="flex w-full items-center gap-2">
      <span className="truncate text-sm font-semibold transition-colors group-hover:text-[var(--accent)]">{title}</span>
      <span className="ml-auto shrink-0 text-xs" style={{ color: c.text.secondary }}>{hint}</span>
      <ChevronRight size={14} className="shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" style={{ color: c.text.tertiary }} aria-hidden />
    </span>
  );
}

function Tile({ detail, title, hint, onOpen, className = '', children }: { detail: DetailKey; title: string; hint?: ReactNode; onOpen: (key: DetailKey) => void; className?: string; children: ReactNode }) {
  const style = useTileStyle();
  return (
    <button
      type="button"
      data-detail={detail}
      onClick={() => onOpen(detail)}
      className={`${TILE} group cursor-pointer transition-[box-shadow,border-color] hover:border-[var(--edge-hover)] hover:shadow-md focus-visible:outline focus-visible:outline-2 ${className}`}
      style={style}
    >
      <TileHead title={title} hint={hint} />
      {children}
    </button>
  );
}

function Muted({ children, className = '' }: { children: ReactNode; className?: string }) {
  const c = useTheme().theme.colors;
  return <span className={`text-xs ${className}`} style={{ color: c.text.secondary }}>{children}</span>;
}

export function SidesLegend({ short = false }: { short?: boolean }) {
  const { us, them } = useSides();
  return (
    <span className="inline-flex items-center gap-3">
      {[{ label: short ? 'Pour' : 'Marqués', color: us }, { label: short ? 'Contre' : 'Encaissés', color: them }].map((s) => (
        <span key={s.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </span>
  );
}

// ─── Tableau de bord ──────────────────────────────────────────────────────────

export interface AnalyticsDashboardProps {
  data: TeamDashboard;
  signals: Signal[];
  goalsByType: GoalTypeRow[];
  /** Joueurs de champ. */
  players: PlayerStats[];
  combos: ReadonlyMap<string, ComboStats>;
  playerById: ReadonlyMap<string, Player>;
  /** Actions de tous les matchs de la sélection. */
  events: LocatedEvent[];
  onOpen: (key: DetailKey) => void;
}

export function AnalyticsDashboard(props: AnalyticsDashboardProps) {
  return (
    // Hauteur de l'écran moins l'en-tête, le choix Séance / Matchs et le bandeau.
    <div className="flex flex-col gap-2 xl:min-h-[calc(100dvh-14.5rem)]">
      <div className="grid grid-cols-1 gap-2 xl:flex-1 xl:grid-cols-[1.2fr_1fr_1fr_0.95fr]">
        <SeasonTile {...props} />
        <SignalsTile {...props} />
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_0.95fr]">
        <PeriodsTile {...props} />
        <TypesTile {...props} />
        <EfficiencyTile {...props} />
        <PlayersTile {...props} />
        <CombosTile {...props} />
        <ScenariosTile {...props} />
        <ShotZonesTile {...props} />
      </div>
    </div>
  );
}

// ─── Saison ───────────────────────────────────────────────────────────────────

function SeasonTile({ data, onOpen }: AnalyticsDashboardProps) {
  const c = useTheme().theme.colors;
  const style = useTileStyle();
  const { value, below, above } = data.threshold;
  const buts = `encaissé${value > 1 ? 's' : ''}`;
  return (
    <section className={`${TILE} xl:col-span-3`} style={style}>
      <button type="button" data-detail="matches" onClick={() => onOpen('matches')} className="group w-full cursor-pointer text-left">
        <TileHead title="Saison match par match" hint={<GoalTypesLegend matches={data.matches} className="hidden sm:flex" />} />
      </button>
      {data.matches.length === 0 ? (
        <Muted className="m-auto py-10">Aucun match joué sur cette sélection</Muted>
      ) : (
        <>
          <GoalTypesLegend matches={data.matches} className="flex sm:hidden" />
          <SeasonChart matches={data.matches} threshold={value} />
          <div className="flex flex-wrap gap-2 text-xs">
            {below.total > 0 && (
              <span className="rounded-md px-2.5 py-1" style={{ background: c.positive.subtle, color: c.positive.default }}>
                <b>{below.wins} V sur {below.total}</b> avec {value} {buts} ou moins
              </span>
            )}
            {above.total > 0 && (
              <span className="rounded-md px-2.5 py-1" style={{ background: c.negative.subtle, color: c.negative.default }}>
                <b>{above.wins} V sur {above.total}</b> avec {value + 1} encaissés ou plus
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const SPLIT_KEYS = [...GOAL_TYPES, 'unknown'] as const;

function useSplit(): { key: keyof GoalSplit; label: string; color: string }[] {
  const c = useTheme().theme.colors;
  const colors = goalTypeColors(c);
  return SPLIT_KEYS.map((key) => (key === 'unknown'
    ? { key, label: 'Non renseigné', color: c.neutralData }
    : { key, label: GOAL_TYPE_LABELS[key], color: colors[key] }));
}

export function GoalTypesLegend({ matches, className }: { matches: MatchRow[]; className: string }) {
  const present = useSplit().filter(({ key }) => matches.some((m) => m.scoredByType[key] + m.concededByType[key] > 0));
  return (
    <span className={`flex-wrap items-center gap-x-3 gap-y-1 text-xs ${className}`}>
      {present.map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: t.color }} />
          {t.label}
        </span>
      ))}
    </span>
  );
}

const TICK_STEP = 5;
const ticksUpTo = (max: number) => Array.from({ length: Math.floor(max / TICK_STEP) }, (_, i) => (i + 1) * TICK_STEP);

/** Buts marqués vers le haut, encaissés vers le bas, même échelle, empilés par type. Une colonne mène au rapport du match.
 * `detailed` : version du panneau de détail, assez haute pour écrire le nombre dans chaque segment. */
export function SeasonChart({ matches, threshold, detailed = false }: { matches: MatchRow[]; threshold: number; detailed?: boolean }) {
  const c = useTheme().theme.colors;
  const split = useSplit();
  const maxFor = Math.max(1, ...matches.map((m) => m.scored));
  const maxAgainst = Math.max(threshold, 1, ...matches.map((m) => m.conceded));
  const resultColor = { W: c.positive.default, D: c.warning.default, L: c.negative.default };
  const bar = 'relative flex w-full max-w-7 gap-px';
  const count = 'absolute inset-x-0 text-center text-xs font-semibold leading-none tabular-nums';

  const segments = (goals: GoalSplit) => split.filter(({ key }) => goals[key] > 0).map(({ key, color }) => (
    <span key={key} className="flex min-h-0 w-full items-center justify-center text-[11px] font-semibold leading-none tabular-nums" style={{ flex: `${goals[key]} 1 0`, background: color, color: c.bg.surface }}>
      {detailed && goals[key]}
    </span>
  ));
  const describe = (goals: GoalSplit) =>
    split.filter(({ key }) => goals[key] > 0).map(({ key, label }) => `${goals[key]} ${label}`).join(', ') || 'aucun';

  const tick = (value: number, max: number, side: 'top' | 'bottom') => (
    <span key={value} className="absolute inset-x-0 flex items-center gap-1.5" style={{ [side]: `${(value / max) * 100}%`, height: 0 }}>
      <span className="w-4 text-right text-[11px] leading-none tabular-nums" style={{ color: c.text.secondary }}>{value}</span>
      <span className="flex-1" style={{ borderTop: `1px solid ${c.chartGrid}` }} />
    </span>
  );
  const sideLabel = (text: string) => (
    <span className="absolute inset-y-0 -left-5 flex w-4 items-center justify-center text-[11px] leading-none" style={{ color: c.text.secondary }}>
      <span className="whitespace-nowrap" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>{text}</span>
    </span>
  );

  return (
    <div className={`relative flex flex-1 gap-1 pl-10 ${detailed ? 'min-h-[300px]' : 'min-h-[152px]'}`}>
      {/* Échelle : mêmes hauteurs et mêmes marges que les colonnes. */}
      <div aria-hidden className="absolute inset-y-0 left-5 right-0 flex flex-col">
        <span className="flex pt-4" style={{ flex: `${maxFor} 1 0` }}>
          <span className="relative flex-1">{sideLabel('Marqués')}{ticksUpTo(maxFor).map((v) => tick(v, maxFor, 'bottom'))}</span>
        </span>
        <span className="relative mt-0.5" style={{ flex: `${maxAgainst} 1 0` }}>
          {sideLabel('Encaissés')}
          {[0, ...ticksUpTo(maxAgainst)].map((v) => tick(v, maxAgainst, 'top'))}
        </span>
        <span className="invisible pt-5 text-xs leading-none">V</span>
      </div>
      {matches.map((m, index) => (
        <Link
          key={m.id}
          href={matchReportHref(m.id)}
          prefetch={false}
          aria-label={`${m.title}, ${shortDate(m.date)} : ${m.scored}-${m.conceded}. Marqués : ${describe(m.scoredByType)}. Encaissés : ${describe(m.concededByType)}`}
          className="group/match relative flex min-w-0 flex-1 flex-col items-center rounded hover:bg-black/5 focus-visible:outline focus-visible:outline-2"
        >
          <span className="flex w-full items-end justify-center pt-4" style={{ flex: `${maxFor} 1 0` }}>
            <span className={`${bar} flex-col-reverse`} style={{ height: `${(m.scored / maxFor) * 100}%` }}>
              {segments(m.scoredByType)}
              <span className={`${count} bottom-full mb-1`}>{m.scored}</span>
            </span>
          </span>
          <span className="relative mt-0.5 flex w-full items-start justify-center" style={{ flex: `${maxAgainst} 1 0` }}>
            <span className={`${bar} flex-col`} style={{ height: `${(m.conceded / maxAgainst) * 100}%` }}>
              {segments(m.concededByType)}
              <span className={`${count} top-full z-10 mx-auto mt-0.5 w-fit px-0.5 py-0.5`} style={{ background: c.bg.surface }}>{m.conceded}</span>
            </span>
            <span aria-hidden className="absolute -inset-x-0.5 border-t border-dashed" style={{ top: `${(threshold / maxAgainst) * 100}%`, borderColor: c.text.secondary }} />
          </span>
          <span className="pt-5 text-xs font-bold leading-none" style={{ color: resultColor[m.result] }}>{RESULT_LETTER[m.result]}</span>
          <span
            aria-hidden
            className={`pointer-events-none invisible absolute top-2 z-20 w-52 rounded-lg p-3 text-left text-xs leading-normal opacity-0 shadow-lg transition-opacity group-hover/match:visible group-hover/match:opacity-100 group-focus-visible/match:visible group-focus-visible/match:opacity-100 ${index < matches.length / 2 ? 'left-full' : 'right-full'}`}
            style={{ background: c.bg.elevated, border: `1px solid ${c.border.strong}`, color: c.text.primary }}
          >
            <b className="block text-sm">{m.title}</b>
            <span className="block" style={{ color: c.text.secondary }}>{[shortDate(m.date), m.competition, m.location].filter(Boolean).join(', ')}</span>
            <b className="my-1 block text-sm tabular-nums" style={{ color: resultColor[m.result] }}>{RESULT_LETTER[m.result]} {m.scored}-{m.conceded}</b>
            <span className="block">Marqués : {describe(m.scoredByType)}</span>
            <span className="block">Encaissés : {describe(m.concededByType)}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

// ─── À retenir ────────────────────────────────────────────────────────────────

function SignalsTile({ signals, onOpen }: AnalyticsDashboardProps) {
  const c = useTheme().theme.colors;
  // Au moins un point fort reste visible, même quand les alertes s'accumulent.
  const strengths = signals.filter((s) => s.tone === 'strength');
  const alerts = signals.filter((s) => s.tone === 'alert').slice(0, MAX_SIGNALS - Math.min(1, strengths.length));
  const visible = [...alerts, ...strengths.slice(0, MAX_SIGNALS - alerts.length)];
  return (
    <Tile title="À retenir" detail="insights" onOpen={onOpen}>
      {visible.length === 0 ? (
        <Muted>Rien de marquant, ou pas encore assez de matchs suivis</Muted>
      ) : (
        <span className="flex flex-1 flex-col justify-evenly gap-1.5">
          {visible.map((s) => {
            const color = s.tone === 'alert' ? c.negative.default : c.positive.default;
            const Icon = s.tone === 'alert' ? AlertTriangle : TrendingUp;
            return (
              <span key={s.title} className="flex gap-2.5">
                <Icon size={16} className="mt-0.5 shrink-0" style={{ color }} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold" style={{ color }}>{s.title}</span>
                  <Muted className="block">{s.body}</Muted>
                </span>
              </span>
            );
          })}
        </span>
      )}
    </Tile>
  );
}

// ─── Quand, comment, efficacité ───────────────────────────────────────────────

/** Buts par quart de mi-temps. Partagé avec le détail (`height`). */
export function PeriodsChart({ periods, height }: { periods: TeamDashboard['periods']; height: number }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const max = Math.max(1, ...periods.flatMap((p) => [p.scored, p.conceded]));
  return (
    <span className="grid w-full grid-cols-2 gap-x-3">
      {[0, 1].map((half) => (
        <span key={half} className="flex flex-col">
          <span className="flex items-end gap-1.5" style={{ height, borderBottom: `1px solid ${c.border.subtle}` }}>
            {periods.slice(half * 4, half * 4 + 4).map((p, i) => (
              <span key={i} className="flex h-full flex-1 items-end justify-center gap-0.5">
                {[{ v: p.scored, color: us }, { v: p.conceded, color: them }].map((b, k) => (
                  <span key={k} className="flex max-w-5 flex-1 flex-col items-center justify-end text-[11px] leading-none tabular-nums" style={{ height: '100%' }}>
                    {b.v}
                    <span className="mt-0.5 w-full rounded-t-sm" style={{ height: `${(b.v / max) * (height - 16)}px`, background: b.color }} />
                  </span>
                ))}
              </span>
            ))}
          </span>
          <Muted className="pt-1 text-center">{half === 0 ? '1re période' : '2e période'}</Muted>
        </span>
      ))}
    </span>
  );
}

function PeriodsTile({ data, onOpen }: AnalyticsDashboardProps) {
  return (
    <Tile title="Quand" hint={<SidesLegend short />} detail="periods" onOpen={onOpen}>
      {data.trackedCount === 0 ? <Muted>Aucun match suivi en direct</Muted> : <PeriodsChart periods={data.periods} height={90} />}
    </Tile>
  );
}

function TypesTile({ goalsByType, onOpen }: AnalyticsDashboardProps) {
  const { theme } = useTheme();
  const { us, them } = useSides();
  const max = Math.max(1, ...goalsByType.flatMap((g) => [g.scored, g.conceded]));
  const hasData = goalsByType.some((g) => g.scored + g.conceded > 0);
  return (
    <Tile title="Comment" hint="pour, contre, écart" detail="types" onOpen={onOpen}>
      {!hasData ? <Muted>Aucun type de but relevé</Muted> : (
        <span className="flex w-full flex-1 flex-col justify-evenly gap-1">
          {goalsByType.map((g) => (
            <span key={g.key} className="grid grid-cols-[5rem_1fr_1.4rem_1.4rem_1.9rem] items-center gap-1.5 text-sm tabular-nums">
              <span className="truncate" title={g.label}>{GOAL_TYPE_LABELS[g.key]}</span>
              <span className="flex flex-col gap-0.5">
                <span className="h-1.5 rounded-sm" style={{ width: `${(g.scored / max) * 100}%`, background: us }} />
                <span className="h-1.5 rounded-sm" style={{ width: `${(g.conceded / max) * 100}%`, background: them }} />
              </span>
              <span className="text-right">{g.scored}</span>
              <span className="text-right">{g.conceded}</span>
              <span className="text-right font-bold" style={{ color: deltaColor(theme, g.scored - g.conceded) }}>{signed(g.scored - g.conceded)}</span>
            </span>
          ))}
        </span>
      )}
    </Tile>
  );
}

function EfficiencyTile({ data, onOpen }: AnalyticsDashboardProps) {
  const c = useTheme().theme.colors;
  const e = data.efficiency;
  const perMatch = (v: number) => decimal(v / Math.max(1, data.trackedCount));
  const ourRate = conversion(e.goals, e.shotsOnTarget);
  const theirRate = conversion(e.opponentGoals, e.opponentShotsOnTarget);
  // Libellé, nous, adversaire, écart : le meilleur des deux ressort en gras.
  const rows: [string, string, string, number][] = [
    ['Tirs', perMatch(e.shots), perMatch(e.opponentShots), e.shots - e.opponentShots],
    ['Tirs cadrés', perMatch(e.shotsOnTarget), perMatch(e.opponentShotsOnTarget), e.shotsOnTarget - e.opponentShotsOnTarget],
    ['Cadrés convertis', percent(ourRate), percent(theirRate), (ourRate ?? 0) - (theirRate ?? 0)],
    ['Récupérations', perMatch(e.recoveries), '—', 0],
    ['Pertes de balle', perMatch(e.ballLosses), '—', 0],
  ];
  return (
    <Tile title="Efficacité" hint="par match suivi" detail="efficiency" onOpen={onOpen}>
      {data.trackedCount === 0 ? <Muted>Aucun match suivi en direct</Muted> : (
        <span className="grid w-full flex-1 grid-cols-[1fr_auto_auto] content-evenly gap-x-3 whitespace-nowrap text-sm tabular-nums">
          <Muted>{' '}</Muted><Muted className="text-right">Nous</Muted><Muted className="text-right">Adv.</Muted>
          {rows.map(([label, ours, theirs, edge]) => (
            <span key={label} className="contents">
              <span>{label}</span>
              <span className={`text-right ${edge < 0 ? '' : 'font-bold'}`}>{ours}</span>
              <span className={`text-right ${edge < 0 ? 'font-bold' : ''}`} style={{ color: theirs === '—' ? c.text.tertiary : undefined }}>{theirs}</span>
            </span>
          ))}
        </span>
      )}
    </Tile>
  );
}

// ─── Joueurs, associations, scénario ──────────────────────────────────────────

/** Les mieux notés parmi ceux qui jouent vraiment : un quart du temps du joueur le plus utilisé. */
function keyPlayers(players: PlayerStats[]): PlayerStats[] {
  const minTime = Math.max(0, ...players.map((p) => p.totalTimeSeconds)) / 4;
  const impact = (p: PlayerStats) => p.goals + p.assist;
  return players
    .filter((p) => p.matchesPlayed > 0 && p.totalTimeSeconds >= minTime)
    .sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || impact(b) - impact(a))
    .slice(0, KEY_PLAYERS);
}

function PlayersTile({ players, onOpen }: AnalyticsDashboardProps) {
  const { theme } = useTheme();
  const rows = keyPlayers(players);
  return (
    <Tile title="Joueurs clés" detail="players" onOpen={onOpen}>
      {rows.length === 0 ? <Muted>Aucune statistique de joueur</Muted> : (
        <span className="grid w-full flex-1 grid-cols-[1fr_auto_auto_auto_auto] content-evenly gap-x-2.5 text-sm tabular-nums">
          <Muted>{' '}</Muted>
          {['Buts', 'PD', '+/-', 'Note'].map((h) => <Muted key={h} className="text-right">{h}</Muted>)}
          {rows.map((p) => (
            <span key={p.playerId} className="contents">
              <span className="truncate">{abbrevName(p.playerName)}</span>
              <span className="text-right">{p.goals}</span>
              <span className="text-right">{p.assist}</span>
              <span className="text-right font-bold" style={{ color: deltaColor(theme, p.plusMinusGoals) }}>{signed(p.plusMinusGoals)}</span>
              <span className="text-right font-bold" style={{ color: p.avgRating === null ? undefined : dataColor(theme, p.avgRating, 5, 1.5) }}>
                {p.avgRating === null ? '—' : decimal(p.avgRating)}
              </span>
            </span>
          ))}
        </span>
      )}
    </Tile>
  );
}

function CombosTile({ combos, playerById, onOpen }: AnalyticsDashboardProps) {
  const { theme } = useTheme();
  const best = comboPicks(combos);
  const picks = [
    { label: 'Meilleur trio', combo: best.trio },
    { label: 'Meilleur duo', combo: best.duo },
    { label: 'Duo à surveiller', combo: best.weakDuo },
  ];
  const lastName = (id: string) => playerById.get(id)?.last_name ?? '?';
  return (
    <Tile title="Associations" hint={`${MIN_COMBO_SEC / 60} min et plus`} detail="combos" onOpen={onOpen}>
      {picks.every((p) => !p.combo) ? <Muted>Pas assez de temps partagé</Muted> : (
        <span className="flex w-full flex-1 flex-col justify-evenly gap-1">
          {picks.map(({ label, combo }) => combo && (
            <span key={label} className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{combo.playerIds.map(lastName).join(', ')}</span>
                <Muted className="block">{label}, {fmtTime(combo.sharedTimeSec)} ensemble</Muted>
              </span>
              <span className="text-sm font-bold tabular-nums" style={{ color: deltaColor(theme, combo.pmGoals) }}>{signed(combo.pmGoals)}</span>
            </span>
          ))}
        </span>
      )}
    </Tile>
  );
}

/** Les tirs que le demi-terrain ne montre pas. */
const SPOT_ROWS: { key: ShotZone; label: string }[] = SPOT_KEYS.map((key) => ({ key, label: SPOT_LABELS[key] }));

function ShotZonesTile({ events, onOpen }: AnalyticsDashboardProps) {
  const sides = useSides();
  const { ours, theirs } = useMemo(
    () => ({ ours: computeShotZones(events, false), theirs: computeShotZones(events, true) }),
    [events],
  );
  const panels = [
    { title: 'Nos tirs', stats: ours, color: sides.us },
    { title: 'Concédés', stats: theirs, color: sides.them },
  ];
  return (
    <Tile
      title="Zones de tir" hint="buts / tirs" detail="shots" onOpen={onOpen}
      className="md:col-span-2 xl:col-span-1 xl:col-start-4 xl:row-span-2 xl:row-start-1"
    >
      {ours.located + theirs.located === 0 ? <Muted>Aucun tir placé sur le terrain</Muted> : (
        <span className="flex w-full flex-1 flex-col justify-evenly gap-2">
          <span className="mx-auto grid w-full max-w-md grid-cols-2 gap-3">
            {panels.map((p) => (
              <span key={p.title} className="flex min-w-0 flex-col gap-1">
                <span className="text-xs font-semibold">{p.title}</span>
                <ZonePitch stats={p.stats} color={p.color} label={p.title} />
                <Muted>{p.stats.located} placés sur {p.stats.total}</Muted>
              </span>
            ))}
          </span>
          <span className="grid w-full grid-cols-[1fr_auto_auto] gap-x-4 gap-y-0.5 text-sm tabular-nums">
            <Muted>{' '}</Muted><Muted className="text-right">Nous</Muted><Muted className="text-right">Adversaire</Muted>
            {SPOT_ROWS.map(({ key, label }) => (
              <span key={key} className="contents">
                <span>{label}</span>
                {[ours, theirs].map((s, i) => (
                  <span key={i} className="text-right font-bold">{s.zones[key].shots > 0 ? `${s.zones[key].goals}/${s.zones[key].shots}` : '—'}</span>
                ))}
              </span>
            ))}
          </span>
        </span>
      )}
    </Tile>
  );
}

export const SCENARIOS: { label: string; pick: (s: TeamDashboard['scenarios']) => WinRecord }[] = [
  { label: '1er but pour nous', pick: (s) => s.first.us },
  { label: '1er but adverse', pick: (s) => s.first.them },
  { label: 'Devant à la pause', pick: (s) => s.halfTime.lead },
  { label: 'À égalité à la pause', pick: (s) => s.halfTime.tie },
  { label: 'Menés à la pause', pick: (s) => s.halfTime.trail },
];

function ScenariosTile({ data, onOpen }: AnalyticsDashboardProps) {
  const c = useTheme().theme.colors;
  const { scenarios } = data;
  return (
    <Tile title="Scénario" hint={scenarios.known > 0 ? `${scenarios.known} matchs` : undefined} detail="scenarios" onOpen={onOpen}>
      {scenarios.known === 0 ? <Muted>Aucun match dont tous les buts sont suivis</Muted> : (
        <span className="flex w-full flex-1 flex-col justify-evenly text-sm tabular-nums">
          {SCENARIOS.map(({ label, pick }) => {
            const r = pick(scenarios);
            return (
              <span key={label} className="flex justify-between gap-2" style={{ color: r.total === 0 ? c.text.tertiary : undefined }}>
                <span className="truncate">{label}</span>
                <span className="shrink-0 font-bold">{r.total === 0 ? '—' : `${r.wins} V sur ${r.total}`}</span>
              </span>
            );
          })}
        </span>
      )}
    </Tile>
  );
}
