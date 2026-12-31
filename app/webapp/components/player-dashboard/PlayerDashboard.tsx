'use client';

/**
 * Fiche joueur, staff et espace joueur : tout sur un écran d'ordinateur. Miroir de
 * mobile/components/players/PlayerDashboard.tsx (iPad).
 *
 * Le profil prend la place principale. Chaque brique résume une section de la
 * page et l'ouvre en entier au clic (`onOpen`). Les couleurs viennent de
 * `DashboardThemeContext`. Les briques du staff (suivi, infos) dépendent de `staff`.
 */
import { useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ChevronRight } from 'lucide-react';
import type { PerformanceData } from '@/lib/performanceProfile';
import { INTENSITY_COLORS, zoneLabel } from '@/lib/painMap';
import { formatTestValueWithUnit } from '@/lib/physicalTests';
import { currentCycle, getPlayerPlan, getTeamCycles, type StaffPlan } from '@/lib/services/developmentPlansService';
import { formatCards, formatPlayTime, type PlayerMatchStat } from '@/lib/services/playerMatchStatsService';
import type { PlayerTrainingFeedbackRow } from '@/lib/services/trainingFeedbackService';
import type { PainReportGroup, PlayerEvent } from '@/types';
import PlayerPerformanceProfile from '../PlayerPerformanceProfile';
import { usePlayerTests } from '../../player/profile/PlayerTestsPanel';
import { DashboardThemeContext, ratingColor, type DashboardTheme, type TrainingSessionStatus } from './playerTheme';

/** Sections de la fiche qu'une brique peut ouvrir. */
export type DetailKey = 'performance' | 'matches' | 'attendance' | 'feedback' | 'pain' | 'events' | 'tests' | 'infos';

/** Du plus récent au plus ancien. `null` : chargement. */
export type MatchesState = PlayerMatchStat[] | 'error' | null;

const RECENT_MATCHES = 10;
const RECENT_FEEDBACK = 5;
const RECENT_SESSIONS = 28;

const shortDate = (iso: string) => format(new Date(iso), 'd MMM', { locale: fr });
const decimal = (v: number) => v.toFixed(1).replace('.', ',');

const EVENT_LABELS: Record<string, string> = {
  interview: 'Entretien', injury: 'Blessure', suspension: 'Suspension', feedback: 'Commentaire',
};

// ─── Brique ───────────────────────────────────────────────────────────────────

const TILE = 'group flex w-full min-w-0 flex-1 flex-col gap-1.5 rounded-xl px-3.5 py-3 text-left transition-colors hover:border-[#3B82F6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3B82F6]';
const useDashboardTheme = () => useContext(DashboardThemeContext);
const tileStyle = (T: DashboardTheme['T']) => ({ background: T.cardBg, border: `1px solid ${T.border}` });

function TileHead({ title, hint }: { title: string; hint?: string }) {
  const { T } = useDashboardTheme();
  return (
    <span className="flex w-full items-center gap-2">
      <span className="truncate text-sm font-semibold" style={{ color: T.text }}>{title}</span>
      <span className="ml-auto shrink-0 text-xs" style={{ color: T.textMuted }}>{hint}</span>
      <ChevronRight size={14} className="shrink-0" style={{ color: T.textMuted }} aria-hidden />
    </span>
  );
}

export function Tile({ title, hint, onClick, className = '', children }: {
  title: string;
  hint?: string;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { T } = useDashboardTheme();
  return (
    <button type="button" aria-haspopup="dialog" onClick={onClick} className={`${TILE} ${className}`} style={tileStyle(T)}>
      <TileHead title={title} hint={hint} />
      {children}
    </button>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  const { T } = useDashboardTheme();
  return <span className="block max-w-full truncate text-xs" style={{ color: T.textMuted }}>{children}</span>;
}

// ─── Tableau de bord ──────────────────────────────────────────────────────────

export interface PlayerDashboardProps {
  playerId: string;
  /** Brique du plan de l'espace joueur. Absente : celle du staff. */
  planTile?: ReactNode;
  /** Équipe dont on lit le plan. Absent : lecture seule, la brique reste un simple lien. */
  planTeamId?: string;
  isGoalkeeper: boolean;
  profile: PerformanceData | null;
  profileLoading: boolean;
  matches: MatchesState;
  ratingByMatch: ReadonlyMap<string, number>;
  attendance: { pct: number; attended: number; recorded: number };
  /** Séances passées où le joueur est convoqué, par date croissante. */
  sessions: { date: string; status: TrainingSessionStatus }[];
  /** Du plus ancien au plus récent. */
  feedbackRows: PlayerTrainingFeedbackRow[];
  painReports: PainReportGroup[];
  /** STAFF-ONLY : jamais passé depuis l'espace joueur. */
  staff?: { events: PlayerEvent[]; teamNames: string[]; accountLinked: boolean };
  onOpen: (key: DetailKey) => void;
}

export function PlayerDashboard(props: PlayerDashboardProps) {
  const { onOpen, staff, planTile } = props;
  const { T } = useDashboardTheme();
  return (
    // Hauteur de l'écran moins l'en-tête de l'application, le bandeau de la fiche et ce que la page réserve en bas.
    <div className="flex flex-col gap-2.5 xl:min-h-[calc(100dvh-var(--dashboard-offset,13.25rem))]">
      <div className="flex flex-col gap-2.5 xl:flex-1 xl:flex-row">
        <ProfileCard {...props} />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:flex xl:w-60 xl:shrink-0 xl:flex-col">
          <AttendanceTile {...props} />
          <FeedbackTile {...props} />
          <PainTile {...props} />
          {planTile ?? <PlanTile {...props} />}
        </div>
      </div>
      <div className="flex flex-col gap-2.5 xl:flex-row">
        <MatchesTile {...props} />
        <div className={staff ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-3 xl:flex-1' : 'flex xl:w-60 xl:shrink-0'}>
          {staff && <EventsTile events={staff.events} onOpen={onOpen} />}
          <TestsTile {...props} />
          {staff && (
            <Tile title="Infos" onClick={() => onOpen('infos')}>
              <span className="block max-w-full truncate text-sm" style={{ color: T.text }}>
                {staff.teamNames.join(', ') || 'Aucune équipe'}
              </span>
              <Muted>{staff.accountLinked ? 'Compte lié' : 'Compte non lié'}</Muted>
            </Tile>
          )}
        </div>
      </div>
    </div>
  );
}

function ProfileCard({ profile, profileLoading, isGoalkeeper, onOpen }: PlayerDashboardProps) {
  const { T, profile: profileColors } = useDashboardTheme();
  const title = (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => onOpen('performance')}
      className="flex items-center gap-1 text-sm font-semibold hover:underline"
      style={{ color: T.text }}
    >
      Profil de performance
      <ChevronRight size={14} style={{ color: T.textMuted }} aria-hidden />
    </button>
  );
  return (
    <section className="flex min-w-0 flex-1 flex-col rounded-xl px-3.5 py-3" style={tileStyle(T)}>
      {!profileLoading && profile && profile.matchCount > 0 ? (
        <PlayerPerformanceProfile
          data={profile}
          isGoalkeeper={isGoalkeeper}
          colors={profileColors}
          dashboard={{ title, onOpen: () => onOpen('performance') }}
        />
      ) : (
        <>
          <div>{title}</div>
          <p className="m-auto py-16 text-center text-sm" style={{ color: T.textMuted }}>
            {profileLoading ? 'Chargement…' : 'Pas encore de données. Le profil se remplit à partir des matchs suivis en direct.'}
          </p>
        </>
      )}
    </section>
  );
}

function AttendanceTile({ attendance: a, sessions, onOpen }: PlayerDashboardProps) {
  const { T, sessions: colors } = useDashboardTheme();
  return (
    <Tile title="Présence" hint={a.recorded > 0 ? `${a.attended} sur ${a.recorded}` : undefined} onClick={() => onOpen('attendance')}>
      {a.recorded === 0 ? (
        <Muted>Aucune séance cette saison</Muted>
      ) : (
        <>
          <span className="text-xl font-bold leading-none tabular-nums" style={{ color: T.text }}>{a.pct} %</span>
          <span className="flex flex-wrap gap-[3px]" aria-hidden>
            {sessions.slice(-RECENT_SESSIONS).map((s, i) => (
              <span key={i} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: colors[s.status] }} />
            ))}
          </span>
        </>
      )}
    </Tile>
  );
}

const FEEDBACK_KEYS = [
  { key: 'physical_form', label: 'Forme' },
  { key: 'rpe', label: 'Intensité' },
  { key: 'pleasure', label: 'Plaisir' },
] as const;

function FeedbackTile({ feedbackRows, onOpen }: PlayerDashboardProps) {
  const { T } = useDashboardTheme();
  const recent = feedbackRows.slice(-RECENT_FEEDBACK);
  const last = recent[recent.length - 1];
  return (
    <Tile title="Ressenti sur 10" hint={last ? `${recent.length} rép.` : undefined} onClick={() => onOpen('feedback')}>
      {!last ? (
        <Muted>Aucun questionnaire rempli</Muted>
      ) : (
        <>
          <span className="grid w-full grid-cols-3">
            {FEEDBACK_KEYS.map(({ key, label }) => {
              const values = recent.map((r) => r[key]).filter((v): v is number => v != null);
              const mean = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null;
              return (
                <span key={key} className="flex flex-col">
                  <span className="text-lg font-bold leading-tight tabular-nums" style={{ color: T.text }}>
                    {mean === null ? '—' : decimal(mean)}
                  </span>
                  <span className="text-xs" style={{ color: T.textMuted }}>{label}</span>
                </span>
              );
            })}
          </span>
          <Muted>Dernière réponse le {shortDate(last.date)}</Muted>
        </>
      )}
    </Tile>
  );
}

function PainTile({ painReports, onOpen }: PlayerDashboardProps) {
  const { T } = useDashboardTheme();
  const last = painReports[0];
  return (
    <Tile title="Douleurs" hint={last ? shortDate(last.reported_at) : undefined} onClick={() => onOpen('pain')}>
      {!last ? (
        <Muted>Aucune douleur signalée</Muted>
      ) : (
        <>
          <span className="flex w-full items-center gap-2 text-sm" style={{ color: T.text }}>
            <span className="truncate">{last.zones.map((z) => zoneLabel(z.zone)).join(', ')}</span>
            <span className="ml-auto shrink-0 font-bold tabular-nums" style={{ color: INTENSITY_COLORS[last.max_intensity] }}>
              {last.max_intensity}/10
            </span>
          </span>
          <Muted>{painReports.length} signalement{painReports.length > 1 ? 's' : ''}</Muted>
        </>
      )}
    </Tile>
  );
}

function PlanTile({ playerId, planTeamId }: PlayerDashboardProps) {
  const { T } = useDashboardTheme();
  const [plan, setPlan] = useState<StaffPlan | null>(null);
  const [state, setState] = useState<'loading' | 'none' | 'noCycle' | 'ready' | 'error'>('loading');

  useEffect(() => {
    if (!planTeamId) return;
    let cancelled = false;
    (async () => {
      try {
        const cycle = currentCycle(await getTeamCycles(planTeamId), format(new Date(), 'yyyy-MM-dd'));
        const found = cycle ? await getPlayerPlan(playerId, cycle.id) : null;
        if (cancelled) return;
        setPlan(found);
        setState(!cycle ? 'noCycle' : found ? 'ready' : 'none');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [playerId, planTeamId]);

  return (
    <Link href={`/webapp/manager/squad/${playerId}/plan`} className={TILE} style={tileStyle(T)}>
      <TileHead title="Plan individuel" />
      {state === 'ready' && plan ? (
        <>
          <span className="block max-w-full truncate text-sm font-semibold" style={{ color: T.text }}>{plan.role_title || 'Rôle à définir'}</span>
          {plan.objectives.slice(0, 2).map((o) => (
            <Muted key={o.id}>Axe {o.position} : {o.title || 'à compléter'}</Muted>
          ))}
        </>
      ) : (
        <Muted>
          {!planTeamId ? 'Ouvrir le plan'
            : { loading: 'Chargement…', noCycle: 'Aucun cycle en cours', none: 'Aucun plan sur ce cycle', error: 'Le plan ne se charge pas', ready: '' }[state]}
        </Muted>
      )}
    </Link>
  );
}

const resultColor = (m: PlayerMatchStat, { T, sessions }: DashboardTheme) => {
  if (m.scoreTeam === null || m.scoreOpponent === null || m.scoreTeam === m.scoreOpponent) return T.textMuted;
  return m.scoreTeam > m.scoreOpponent ? sessions.present : sessions.absent;
};
const scoreOf = (m: PlayerMatchStat) =>
  m.scoreTeam !== null && m.scoreOpponent !== null ? `${m.scoreTeam}-${m.scoreOpponent}` : '—';

function MatchesTile({ matches, ratingByMatch, onOpen }: PlayerDashboardProps) {
  const theme = useDashboardTheme();
  const { T } = theme;
  const recent = Array.isArray(matches) ? matches.slice(0, RECENT_MATCHES).reverse() : [];
  // Un gardien n'a pas de note : pas de barres vides.
  const rated = recent.some((m) => ratingByMatch.has(m.matchId));
  return (
    <Tile
      title="Derniers matchs"
      hint={recent.length > 0 ? `${rated ? 'note, ' : ''}score, temps de jeu` : undefined}
      onClick={() => onOpen('matches')}
      className="xl:flex-[1.3]"
    >
      {recent.length === 0 ? (
        <Muted>{matches === null ? 'Chargement…' : matches === 'error' ? 'Les matchs ne se chargent pas' : 'Aucun match'}</Muted>
      ) : (
        <span className="flex w-full gap-1.5">
          {recent.map((m) => {
            const rating = ratingByMatch.get(m.matchId);
            return (
              <span
                key={m.matchId}
                title={`${m.opponent}, ${shortDate(m.date)}`}
                className="flex min-w-0 max-w-20 flex-1 flex-col items-center text-xs tabular-nums"
              >
                {rated && (
                  <>
                    <span className="font-bold" style={{ color: T.text }}>{rating === undefined ? '—' : decimal(rating)}</span>
                    <span className="my-0.5 flex h-6 w-4 items-end overflow-hidden rounded" style={{ background: T.pageBg }}>
                      {rating !== undefined && (
                        <span className="w-full" style={{ height: `${Math.min(100, rating * 10)}%`, background: ratingColor(rating) }} />
                      )}
                    </span>
                  </>
                )}
                <span className="whitespace-nowrap font-bold" style={{ color: resultColor(m, theme) }}>{scoreOf(m)}</span>
                <span className="whitespace-nowrap" style={{ color: T.textMuted }}>{formatPlayTime(m.timePlayed).replace(' min', '′')}</span>
              </span>
            );
          })}
        </span>
      )}
    </Tile>
  );
}

function EventsTile({ events, onOpen }: { events: PlayerEvent[]; onOpen: PlayerDashboardProps['onOpen'] }) {
  const { T } = useDashboardTheme();
  return (
    <Tile title="Suivi" hint={events.length > 0 ? String(events.length) : undefined} onClick={() => onOpen('events')}>
      {events.length === 0 ? (
        <Muted>Aucun événement</Muted>
      ) : (
        events.slice(0, 2).map((e) => (
          <span key={e.id} className="block max-w-full">
            <span className="block truncate text-sm" style={{ color: T.text }}>{EVENT_LABELS[e.event_type] ?? 'Événement'}</span>
            <Muted>{shortDate(e.event_date)}</Muted>
          </span>
        ))
      )}
    </Tile>
  );
}

function TestsTile({ playerId, onOpen }: PlayerDashboardProps) {
  const { T } = useDashboardTheme();
  const { series, loading } = usePlayerTests(playerId, false);
  return (
    <Tile title="Tests" onClick={() => onOpen('tests')}>
      {series.length === 0 ? (
        <Muted>{loading ? 'Chargement…' : 'Aucun test physique'}</Muted>
      ) : (
        series.slice(0, 2).map((s) => (
          <span key={s.type.id} className="block max-w-full">
            <span className="block truncate text-sm font-semibold tabular-nums" style={{ color: T.text }}>
              {formatTestValueWithUnit(s.latest.value, s.type)}
            </span>
            <Muted>{s.type.label}</Muted>
          </span>
        ))
      )}
    </Tile>
  );
}

// ─── Détail ───────────────────────────────────────────────────────────────────

/** Détail de la brique « Derniers matchs » : une ligne par match. */
export function MatchTable({ matches, ratingByMatch }: { matches: MatchesState; ratingByMatch: ReadonlyMap<string, number> }) {
  const theme = useDashboardTheme();
  const { T } = theme;
  if (!Array.isArray(matches) || matches.length === 0) {
    return (
      <p className="py-12 text-center text-sm" style={{ color: T.textMuted }}>
        {matches === null ? 'Chargement…' : matches === 'error' ? 'Les matchs ne se chargent pas.' : 'Aucun match sur la période.'}
      </p>
    );
  }
  const rated = matches.some((m) => ratingByMatch.has(m.matchId));
  const head = ['Score', ...(rated ? ['Note'] : []), 'Temps', 'Buts', 'Passes déc.', 'Tirs (cadrés)', 'Récup.', 'Pertes', '+/-', 'Cartons'];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm tabular-nums" style={{ color: T.text }}>
        <thead>
          <tr className="text-xs" style={{ color: T.textMuted }}>
            <th scope="col" className="py-2 pr-3 text-left font-medium">Match</th>
            {head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-2 py-2 text-right font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {matches.map((m) => {
            const rating = ratingByMatch.get(m.matchId);
            const live = m.live;
            return (
              <tr key={m.matchId} style={{ borderTop: `1px solid ${T.border}` }}>
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {m.opponent}
                  {m.mvp && <span className="ml-2 rounded px-1.5 py-0.5 text-xs font-bold" style={{ border: `1px solid ${theme.sessions.present}`, color: theme.sessions.present }}>MVP</span>}
                  <span className="block text-xs font-normal" style={{ color: T.textMuted }}>
                    {format(new Date(m.date), 'd MMM yyyy', { locale: fr })}{m.competition ? ` · ${m.competition}` : ''}
                  </span>
                </th>
                <td className="whitespace-nowrap px-2 text-right font-bold" style={{ color: resultColor(m, theme) }}>{scoreOf(m)}</td>
                {rated && (
                  <td className="px-2 text-right font-bold" style={{ color: rating === undefined ? T.textMuted : ratingColor(rating) }}>
                    {rating === undefined ? '—' : decimal(rating)}
                  </td>
                )}
                <td className="whitespace-nowrap px-2 text-right">{formatPlayTime(m.timePlayed)}</td>
                <td className="px-2 text-right">{m.goals}</td>
                <td className="px-2 text-right">{m.assists}</td>
                <td className="whitespace-nowrap px-2 text-right">{live ? `${live.shots} (${live.shotsOnTarget})` : '—'}</td>
                <td className="px-2 text-right">{live ? live.recoveries : '—'}</td>
                <td className="px-2 text-right">{live ? live.ballLosses : '—'}</td>
                <td className="px-2 text-right">{live ? (live.plusMinus > 0 ? `+${live.plusMinus}` : live.plusMinus) : '—'}</td>
                <td className="whitespace-nowrap px-2 text-right">{formatCards(m)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
