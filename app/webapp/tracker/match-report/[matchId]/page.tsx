/**
 * Rapport de match : film, constats et briques sur un écran, détail au clic.
 * Calculs dans lib/matchReport.ts, données dans useMatchReport.ts.
 */
'use client';

import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowDown, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, FileDown, type LucideIcon } from 'lucide-react';
import { convokedIds, topTakeaways, type MatchReport, type Takeaway, type Totals } from '@/lib/matchReport';
import type { CoachEvaluation } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../hooks/useActiveTeam';
import { useUrlTab } from '../../../hooks/useUrlTab';
import { DashboardTile } from '../../../components/DashboardTile';
import { DetailDialog } from '../../../components/DetailDialog';
import { useSides } from '../../../manager/analytics/AnalyticsDashboard';
import { GOAL_TYPE_LABELS } from '../../../manager/analytics/goalTypes';
import { abbrevName } from '../../../manager/analytics/playerStats';
import { ShotZonesDetail, ZonePitch } from '../../../manager/analytics/ShotZonesView';
import { computeShotZones } from '../../../manager/analytics/shotZones';
import { EfficiencyFunnel } from '../../../manager/analytics/TileVisuals';
import { FilmLegend, MatchFilm } from './MatchFilm';
import { MvpRankingPanel } from './MvpRankingPanel';
import { PlayerPdfDialog } from './PlayerPdfDialog';
import { FlowDetail, LineupsDetail, NotesOnly, PlayersDetail } from './ReportDetails';
import { useMatchReport } from './useMatchReport';

const MUTED = 'rgba(255,255,255,0.75)';
const DETAILS = { joueurs: 'Joueurs et notes', quatuors: 'Quatuors', deroule: 'Déroulé et efficacité', zones: 'Zones de tirs', pdf: 'PDF pour les joueurs' } as const;
type Detail = keyof typeof DETAILS | '';

const EVALUATIONS: { key: CoachEvaluation; label: string; Icon: LucideIcon }[] = [
  { key: 'bad', label: 'Mauvais', Icon: ArrowDown },
  { key: 'poor', label: 'Médiocre', Icon: ArrowDownRight },
  { key: 'neutral', label: 'Équilibré', Icon: ArrowRight },
  { key: 'good', label: 'Bon', Icon: ArrowUpRight },
  { key: 'great', label: 'Très bon', Icon: ArrowUp },
];

function EvaluationPicker({ value, onChange, disabled }: { value: CoachEvaluation | null; onChange: (v: CoachEvaluation) => void; disabled: boolean }) {
  return (
    <div role="group" aria-label="Avis du staff sur le match" className="flex gap-1">
      {EVALUATIONS.map(({ key, label, Icon }) => {
        const active = value === key;
        return (
          <button key={key} type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={() => onChange(key)} className="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold hover:bg-white/20 disabled:cursor-default" style={{ background: active ? '#fff' : 'rgba(255,255,255,0.1)', color: active ? '#1B2F52' : '#fff' }}>
            <Icon size={16} aria-hidden />{active && label}
          </button>
        );
      })}
    </div>
  );
}

function TakeawayCard({ item, canEdit }: { item: Takeaway; canEdit: boolean }) {
  const c = useTheme().theme.colors;
  const color = item.tone === 'alert' ? c.warning.default : c.positive.default;
  return (
    <div className="flex min-w-0 flex-col rounded-xl border px-3.5 py-3 text-[13px]" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <p className="text-xs font-semibold" style={{ color }}>{item.tone === 'alert' ? 'À travailler' : 'À garder'}</p>
      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2"><b className="whitespace-nowrap text-2xl font-extrabold leading-tight tabular-nums">{item.figure}</b><span className="text-sm font-semibold">{item.title}</span></p>
      <p style={{ color: c.text.secondary }}>{item.body}</p>
      {canEdit && item.theme && <Link href={`/webapp/library/sessions/new?theme=${encodeURIComponent(item.theme)}`} className="mt-auto pt-1.5 font-semibold hover:underline" style={{ color: c.accent.default }}>Créer une séance {item.theme}</Link>}
    </div>
  );
}

/** Marqués à gauche, encaissés à droite : un carré par but. */
function GoalOrigins({ types }: { types: MatchReport['types'] }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const squares = (n: number, color: string, className: string) => (
    <span className={`flex flex-1 flex-wrap gap-0.5 ${className}`}>{Array.from({ length: n }, (_, i) => <span key={i} className="h-3.5 w-3.5 rounded-[3px]" style={{ background: color }} />)}</span>
  );
  return (
    <span className="flex w-full flex-1 flex-col justify-evenly gap-1 text-[13px] tabular-nums">
      <span className="flex justify-between text-xs" style={{ color: c.text.secondary }}><span>Marqués</span><span>Encaissés</span></span>
      {types.map((t) => (
        <span key={t.key} className="flex items-center gap-2">
          <b className="w-3">{t.scored}</b>{squares(t.scored, us, 'justify-end')}
          <span className="w-20 shrink-0 text-center">{GOAL_TYPE_LABELS[t.key]}</span>
          {squares(t.conceded, them, '')}<b className="w-3 text-right">{t.conceded}</b>
        </span>
      ))}
    </span>
  );
}

function ReportPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const { writableTeamIds } = useActiveTeam();
  const { data, report, season, takeaways, evaluation, chooseEvaluation, notes, setNote, error, saveError } = useMatchReport(matchId);
  const [detail, setDetail] = useUrlTab<Detail>('detail', Object.keys(DETAILS) as Detail[], '', { history: true });

  if (error) return <p role="alert" className="py-12 text-center text-sm" style={{ color: c.negative.default }}>{error}</p>;
  if (!data || !report) return <p role="status" className="py-12 text-center text-sm" style={{ color: c.text.secondary }}>Chargement…</p>;

  const { match } = data;
  const canEdit = !!match.team_id && writableTeamIds.includes(match.team_id);
  const nameById = new Map(data.players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const convoked = convokedIds(match).flatMap((id) => (nameById.has(id) ? [{ id, name: nameById.get(id)! }] : [])).sort((a, b) => a.name.localeCompare(b.name));
  const date = new Date(match.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const top = topTakeaways(takeaways);
  const efficiencyOf = ({ us: s, them: o, recoveries, losses }: Totals) => ({ recoveries, ballLosses: losses, shots: s.shots, shotsOnTarget: s.onTarget, goals: s.goals, opponentShots: o.shots, opponentShotsOnTarget: o.onTarget, opponentGoals: o.goals });
  const zones = computeShotZones(data.events, false);
  const opponentZones = computeShotZones(data.events, true);
  const located = zones.located + opponentZones.located;
  const rated = Object.entries(data.ratings).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const mainLineups = report.lineups.slice(0, 3);
  const noted = Object.keys(notes).length;
  const panel = { background: c.bg.surface, borderColor: c.border.subtle };
  const empty = (text: string) => <span className="flex flex-1 items-center text-[13px]" style={{ color: c.text.secondary }}>{text}</span>;
  const correctHref = `/webapp/tracker/matchrecorder?matchId=${match.id}`;
  const correct = canEdit && <Link href={correctHref} className="font-semibold underline underline-offset-2">Corriger la saisie</Link>;

  const details: Record<Exclude<Detail, ''>, () => ReactNode> = {
    joueurs: () => (
      <>
        <PlayersDetail report={report} ratings={data.ratings} notes={notes} onNote={setNote} />
        <MvpRankingPanel matchId={match.id} />
      </>
    ),
    quatuors: () => <LineupsDetail report={report} />,
    deroule: () => <FlowDetail report={report} season={season} events={data.events} opponent={match.opponent_team || 'Adversaire'} />,
    zones: () => <ShotZonesDetail events={data.events} />,
    pdf: () => <PlayerPdfDialog match={match} report={report} season={season} takeaways={top} team={data.team} club={data.club} canShare={canEdit} />,
  };

  return (
    <div className="grid gap-2" style={{ color: c.text.primary }}>
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl px-4 py-3 text-white" style={{ background: '#1B2F52' }}>
        <div className="min-w-0 flex-1 basis-56">
          <Link href="/webapp/tracker/matchrecorder" className="mb-0.5 inline-flex items-center gap-1 text-xs hover:underline" style={{ color: MUTED }}><ArrowLeft size={13} aria-hidden />Matchs</Link>
          <h1 className="text-xl font-black leading-tight">{match.title}</h1>
          <p className="text-sm" style={{ color: MUTED }}>{[match.competition, date].filter(Boolean).join(', ')}</p>
        </div>
        <p className="whitespace-nowrap text-4xl font-black leading-none tabular-nums" aria-label={`Score ${match.score_team} à ${match.score_opponent}`}>{match.score_team} - {match.score_opponent}</p>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <EvaluationPicker value={evaluation} onChange={chooseEvaluation} disabled={!canEdit} />
          <button type="button" onClick={() => setDetail('pdf')} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold hover:opacity-85" style={{ background: c.accent.fill, color: c.text.onFill }}><FileDown size={16} aria-hidden />PDF joueurs</button>
        </div>
      </header>
      {saveError && <p role="alert" className="rounded-lg border px-3 py-2 text-[13px]" style={{ ...panel, borderColor: c.negative.default, color: c.negative.default }}>{saveError}</p>}
      {report.checks.length > 0 && <p className="rounded-lg border px-3 py-2 text-[13px]" style={{ ...panel, borderColor: c.warning.default }}>{report.checks.join('. ')}. {correct}</p>}

      {!report.tracked ? (
        <div className="grid gap-2">
          <p className="rounded-xl border px-4 py-6 text-center text-sm" style={panel}>Ce match n&apos;a pas été suivi en direct : il n&apos;y a pas d&apos;action à analyser. {correct}</p>
          <NotesOnly players={convoked} notes={notes} onNote={setNote} />
          <MvpRankingPanel matchId={match.id} />
        </div>
      ) : (
        <>
          <div className="grid items-stretch gap-2 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <section aria-label="Film du match" className="min-w-0 rounded-xl border px-3.5 py-3" style={panel}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Film du match</h2><FilmLegend /></div>
              <MatchFilm report={report} />
            </section>
            <section aria-label="À retenir" className="grid auto-rows-fr gap-2 md:grid-cols-3 xl:grid-cols-1">
              {top.length === 0 ? <p className="rounded-xl border px-3.5 py-3 text-[13px]" style={{ ...panel, color: c.text.secondary }}>Rien ne ressort nettement de ce match.</p> : top.map((t) => <TakeawayCard key={t.title} item={t} canEdit={canEdit} />)}
            </section>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
            <DashboardTile title="Efficacité" hint={season ? `saison ${season.matches} matchs` : undefined} onOpen={() => setDetail('deroule')}>
              <EfficiencyFunnel efficiency={efficiencyOf(report.total)} matchCount={1} us={us} them={them} />
              <span className="flex w-full justify-between border-t pt-1.5 text-xs" style={{ borderColor: c.border.subtle }}>
                <span>Récupérations <b className="tabular-nums">{report.total.recoveries}</b></span><span>Pertes <b className="tabular-nums">{report.total.losses}</b></span>
              </span>
            </DashboardTile>
            <DashboardTile title="Origine des buts" onOpen={() => setDetail('deroule')}><GoalOrigins types={report.types} /></DashboardTile>
            <DashboardTile title="Zones de tirs" hint={located > 0 ? `${located} placés` : undefined} onOpen={() => setDetail('zones')}>
              {located === 0 ? empty('Aucun tir placé sur le terrain pendant ce match.') : (
                <span className="flex gap-2"><span className="min-w-0 flex-1"><ZonePitch stats={zones} color={us} label="Nos tirs" /></span><span className="min-w-0 flex-1"><ZonePitch stats={opponentZones} color={them} label="Tirs adverses" /></span></span>
              )}
            </DashboardTile>
            <DashboardTile title="Quatuors" hint="min, buts" onOpen={() => setDetail('quatuors')}>
              {mainLineups.length === 0 ? empty('Compositions non saisies pendant ce match.') : mainLineups.map((l) => (
                <span key={l.key} className="flex w-full items-center gap-2 text-[13px] leading-tight">
                  <span className="min-w-0 flex-1">{l.playerIds.map((id) => abbrevName(nameById.get(id) ?? '?').split(' ').slice(1).join(' ')).join(', ')}</span>
                  <span className="tabular-nums" style={{ color: c.text.secondary }}>{Math.round(l.seconds / 60)}</span>
                  <b className="whitespace-nowrap tabular-nums">{l.goalsFor}-{l.goalsAgainst}</b>
                </span>
              ))}
            </DashboardTile>
            <DashboardTile title="Joueurs et notes" hint={noted > 0 ? `${noted} noté${noted > 1 ? 's' : ''}` : 'à noter'} onOpen={() => setDetail('joueurs')}>
              {rated.length === 0 ? empty('Notes calculées indisponibles.') : rated.map(([id, rating]) => (
                <span key={id} className="flex w-full justify-between gap-2 text-[13px]"><span className="truncate">{abbrevName(nameById.get(id) ?? '?')}</span><b className="tabular-nums">{rating.toFixed(1).replace('.', ',')}</b></span>
              ))}
            </DashboardTile>
          </div>
        </>
      )}

      {detail && (
        <DetailDialog title={DETAILS[detail]} colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={() => setDetail('')}>
          {details[detail]()}
        </DetailDialog>
      )}
    </div>
  );
}

export default function MatchReportPage() {
  return <Suspense><ReportPage /></Suspense>;
}
