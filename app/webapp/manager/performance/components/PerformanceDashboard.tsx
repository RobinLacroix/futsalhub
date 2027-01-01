/**
 * Tableau de bord Performance : tout sur une page, chaque brique ouvre son détail.
 * Affichage seul, les données viennent de `page.tsx`.
 */
'use client';

import { useMemo, type ReactNode } from 'react';
import {
  GROUP_LABELS, GROUP_ORDER, SIDE_LABELS, AVAILABILITY_META, groupOf, returnLabel, sinceLabel,
  type AvailabilityGroup, type PainSignalRow, type ResolvedPlayer,
} from '@/lib/availability';
import { zoneLabel } from '@/lib/painMap';
import { bestFirstComparator, carriesJudgement, formatTestValueWithUnit, mean, sortTestTypes, type PhysicalTestResult, type PhysicalTestSession, type PhysicalTestType } from '@/lib/physicalTests';
import {
  MIN_RESPONSE_RATE, buildPlayerMatrix, buildSessionLoads, buildWeeklyLoads, formatLoad, formatMonotony, formatRate, isReliable,
  judgementBand, responseRate, rpeAbsoluteBand, sessionLabel, weekLabel,
  type MatrixRow, type RpeAbsoluteBand, type TrainingLoadRow,
} from '@/lib/trainingLoad';
import type { ClubPainReportGroup, Player } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';
import { DashboardTile } from '../../../components/DashboardTile';

export type PerformanceDetail = 'disponibilite' | 'charge' | 'douleurs' | 'tests';

const SESSIONS = 6;
/** Colonnes de la grille d'intensité. */
const COLUMNS = 5;
/** Au-delà, une déclaration isolée n'est plus une actualité de la semaine. */
const RECENT_PAIN_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/** La base renvoie séances et matchs ensemble : un match n'a pas de durée et son thème commence par « Match ». */
const isMatch = (r: { theme: string | null; session_duration: number | null }) => r.session_duration === null && /^Match( vs |$)/.test(r.theme ?? '');

const decimal = (v: number) => v.toFixed(1).replace('.', ',');
const place = (zone: string, side: 'L' | 'R' | 'C') => `${zoneLabel(zone)}${side === 'C' ? '' : ` ${SIDE_LABELS[side]}`}`;

export interface PerformanceDashboardProps {
  subtitle: string;
  hasTeam: boolean;
  groupCounts: Record<AvailabilityGroup, number>;
  outList: ResolvedPlayer[];
  signals: PainSignalRow[];
  windowDays: number;
  reports: ClubPainReportGroup[];
  loadRows: TrainingLoadRow[];
  matrixRows: MatrixRow[];
  players: Player[];
  testTypes: PhysicalTestType[];
  testSessions: PhysicalTestSession[];
  testResults: PhysicalTestResult[];
  onOpen: (detail: PerformanceDetail) => void;
}

export function PerformanceDashboard(props: PerformanceDashboardProps) {
  const { onOpen } = props;
  return (
    <>
      <Band {...props} />
      <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)]">
        <div className="grid min-w-0 gap-2">
          <LoadTile rows={props.loadRows} onOpen={() => onOpen('charge')} />
          <IntensityTile rows={props.matrixRows} hasTeam={props.hasTeam} onOpen={() => onOpen('charge')} />
        </div>
        <div className="grid min-w-0 gap-2 md:grid-cols-2 lg:grid-cols-1">
          <InfirmaryTile list={props.outList} onOpen={() => onOpen('disponibilite')} />
          <PainTile signals={props.signals} windowDays={props.windowDays} reports={props.reports} onOpen={() => onOpen('douleurs')} />
          <WellnessTile rows={props.loadRows} onOpen={() => onOpen('charge')} />
          <TestsTile testTypes={props.testTypes} testSessions={props.testSessions} testResults={props.testResults} players={props.players} onOpen={() => onOpen('tests')} />
        </div>
      </div>
    </>
  );
}

const isLate = (entry: ResolvedPlayer) => (entry.row?.days_until_return ?? 0) < 0 && !!entry.row?.expected_return_date;

/** Bandeau : qui est alignable, et ce qui demande une action. */
function Band({ subtitle, hasTeam, groupCounts, outList, signals, onOpen }: PerformanceDashboardProps) {
  const tones: Record<AvailabilityGroup, string> = { apte: '#5EEAD4', reprise: '#FFC766', absent: '#C4B5FD' };
  const late = outList.filter(isLate).length;
  const alerts: [PerformanceDetail, string][] = [];
  if (late > 0) alerts.push(['disponibilite', `${late} retour${late > 1 ? 's' : ''} en retard`]);
  if (signals.length > 0) alerts.push(['douleurs', `${signals.length} ${signals.length > 1 ? 'signaux' : 'signal'} de douleur`]);
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl px-4 py-3 text-white" style={{ background: '#1B2F52' }}>
      <div className="min-w-0">
        <h1 className="text-xl font-black leading-tight">Performance</h1>
        <p className="text-sm" style={{ color: 'rgba(255,255,255,0.75)' }}>{subtitle}</p>
      </div>
      {alerts.length > 0 && (
        <div className="order-last flex flex-wrap gap-2 md:order-none">
          {alerts.map(([detail, label]) => (
            <button key={detail} type="button" onClick={() => onOpen(detail)} className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold" style={{ background: '#4A3510', color: '#FFC766' }}>{label}</button>
          ))}
        </div>
      )}
      {hasTeam && (
        <button
          type="button" onClick={() => onOpen('disponibilite')} className="flex cursor-pointer gap-6 rounded-lg px-2 py-1 text-center hover:bg-white/10 md:ml-auto"
          title="Un joueur sans statut saisi est compté comme disponible"
        >
          {GROUP_ORDER.map((group) => (
            <span key={group}>
              <b className="block text-2xl leading-tight tabular-nums" style={{ color: tones[group] }}>{groupCounts[group]}</b>
              <span className="text-xs" style={{ color: 'rgba(255,255,255,0.75)' }}>{GROUP_LABELS[group]}</span>
            </span>
          ))}
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const c = useTheme().theme.colors;
  return <span className="py-3 text-[13px]" style={{ color: c.text.secondary }}>{children}</span>;
}

/** Charge des dernières séances : une mesure, seul le pic est signalé. Barre pâle = trop peu de réponses. */
function LoadTile({ rows, onOpen }: { rows: TrainingLoadRow[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  // Un match n'a pas de durée, donc pas de charge : seules les séances ont leur barre.
  const trainings = useMemo(() => rows.filter((r) => !isMatch(r)), [rows]);
  const points = useMemo(() => buildSessionLoads(trainings).slice(-SESSIONS), [trainings]);
  const shownIds = new Set(points.map((p) => p.training_id));
  const withoutDuration = trainings.filter((r) => shownIds.has(r.training_id) && r.session_duration === null).length;
  const lastAnswered = trainings.filter((r) => r.response_count > 0).map((r) => r.session_date).sort().at(-1);
  const week = useMemo(() => buildWeeklyLoads(rows).at(-1) ?? null, [rows]);
  const max = Math.max(1, ...points.map((p) => Math.max(p.load ?? 0, p.targetLoadMax ?? 0)));
  const H = 130;
  const px = (v: number) => (v / max) * H;
  const measured = points.some((p) => p.load !== null);
  const pale = points.some((p) => p.load !== null && !isReliable(p.responseRate));
  const target = points.some((p) => p.targetLoadMin !== null && p.targetLoadMax !== null);
  const notes = [
    target && 'Cadre pointillé : cible.',
    points.some((p) => p.isPeak) && 'Orange : pic.',
    pale && `Barre pâle : moins de ${Math.round(MIN_RESPONSE_RATE * 100)} % de réponses.`,
  ].filter(Boolean).join(' ');

  return (
    <DashboardTile title="Charge d'entraînement" hint={points.length > 0 ? `${points.length} dernière${points.length > 1 ? 's' : ''} séance${points.length > 1 ? 's' : ''}` : undefined} onOpen={onOpen}>
      {points.length === 0 ? <Empty>Aucune séance sur les 12 dernières semaines.</Empty> : !measured && !target ? (
        <Empty>
          Pas calculable : il faut l&apos;intensité déclarée par les joueurs et la durée de la séance.
          <span className="mt-1.5 block">{lastAnswered ? `Dernier questionnaire rempli après une séance : ${sessionLabel(lastAnswered)}` : 'Aucun questionnaire rempli après une séance depuis 12 semaines'}</span>
          {withoutDuration > 0 && <span className="block">Durée non renseignée : {withoutDuration} séance{withoutDuration > 1 ? 's' : ''} sur {points.length}</span>}
        </Empty>
      ) : (
        <>
          <span className="flex w-full flex-wrap gap-x-5 gap-y-3">
            <span className="flex min-w-[240px] flex-1 items-end gap-2 sm:gap-4">
              {points.map((p) => (
                <span key={p.training_id} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-[11px] tabular-nums">
                  <b>{formatLoad(p.load)}</b>
                  <span className="relative block w-full max-w-14" style={{ height: H }}>
                    {p.load !== null && (
                      <span aria-hidden className="absolute inset-x-1 bottom-0 rounded-t" style={{ height: Math.max(3, px(p.load)), background: p.isPeak ? c.warning.default : c.chartSeries[0], opacity: isReliable(p.responseRate) ? 1 : 0.4 }} />
                    )}
                    {p.targetLoadMin !== null && p.targetLoadMax !== null && (
                      <span aria-hidden className="absolute inset-x-0 rounded-sm border border-dashed" style={{ bottom: px(p.targetLoadMin), height: Math.max(3, px(p.targetLoadMax - p.targetLoadMin)), borderColor: c.text.secondary }} />
                    )}
                  </span>
                  <span className="whitespace-nowrap" style={{ color: c.text.secondary }}>{sessionLabel(p.session_date)}</span>
                </span>
              ))}
            </span>
            {week && (
              <span className="grid w-full grid-cols-3 content-center gap-3 sm:w-auto sm:grid-cols-1">
                <Figure value={formatLoad(week.load)} label={`Charge, ${weekLabel(week.weekStart)}`} />
                <Figure value={formatMonotony(week.monotony).replace('.', ',')} label="Monotonie" />
                <Figure value={formatLoad(week.strain)} label="Contrainte" />
              </span>
            )}
          </span>
          {notes && <span className="text-xs" style={{ color: c.text.secondary }}>{notes}</span>}
        </>
      )}
    </DashboardTile>
  );
}

export function Figure({ value, label, color }: { value: string; label: string; color?: string }) {
  const c = useTheme().theme.colors;
  return (
    <span className="block">
      <b className="block text-xl leading-tight tabular-nums" style={{ color }}>{value}</b>
      <span className="text-xs" style={{ color: c.text.secondary }}>{label}</span>
    </span>
  );
}

const BAND_LABELS: Record<RpeAbsoluteBand, string> = { faible: 'moins de 4', optimal: '4 à 7', eleve: '7 à 8,5', surmenage: 'plus de 8,5' };

/** Intensité déclarée, joueur par joueur. Écran staff : la couleur juge (cf. `rpeAbsoluteBand`). */
function IntensityTile({ rows, hasTeam, onOpen }: { rows: MatrixRow[]; hasTeam: boolean; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  // Les derniers rendez-vous qui ont reçu des réponses : une colonne vide n'apprend rien ici.
  const matrix = useMemo(() => {
    const dates = new Map(rows.filter((r) => r.rpe !== null).map((r) => [r.training_id, r.session_date]));
    const kept = new Set(Array.from(dates).sort((a, b) => a[1].localeCompare(b[1])).slice(-COLUMNS).map(([id]) => id));
    return buildPlayerMatrix(rows.filter((r) => kept.has(r.training_id)), 'rpe');
  }, [rows]);
  const matches = useMemo(() => new Set(rows.filter(isMatch).map((r) => r.training_id)), [rows]);
  const answered = matrix.players.filter((p) => p.cells.some((cell) => cell.value !== null));
  const silent = matrix.players.length - answered.length;
  const tones: Record<RpeAbsoluteBand, { bg: string; fg: string }> = {
    faible: { bg: `${c.chartSeries[4]}26`, fg: c.chartSeries[4] },
    optimal: { bg: c.positive.subtle, fg: c.positive.default },
    eleve: { bg: c.warning.subtle, fg: c.warning.default },
    surmenage: { bg: c.negative.subtle, fg: c.negative.default },
  };
  const n = matrix.sessions.length;

  return (
    <DashboardTile title="Intensité par joueur" hint={n > 0 ? 'derniers questionnaires' : undefined} onOpen={onOpen}>
      {!hasTeam ? <Empty>Choisis une équipe pour voir ses joueurs.</Empty>
        : answered.length === 0 ? <Empty>Aucun joueur n&apos;a répondu au questionnaire récemment.</Empty> : (
          <>
            <span className="grid w-full items-center gap-[3px] text-center text-xs tabular-nums" style={{ gridTemplateColumns: `minmax(96px,1fr) repeat(${n + 1}, minmax(0, 64px))` }}>
              <span />
              {matrix.sessions.map((s) => (
                <span key={s.training_id} className="min-w-0 text-[11px] leading-tight sm:text-xs" title={s.theme ?? undefined} style={{ color: c.text.secondary }}>
                  <span className="block">{s.session_date.slice(8, 10)}/{s.session_date.slice(5, 7)}</span>
                  <span className="block text-[10px] sm:text-[11px]">{matches.has(s.training_id) ? 'match' : 'séance'}</span>
                </span>
              ))}
              <span style={{ color: c.text.secondary }}>Moy.</span>
              {answered.map((p) => (
                <span key={p.player_id} className="contents">
                  <span className="truncate text-left text-[13px]">{p.first_name} {p.last_name}</span>
                  {p.cells.map((cell, i) => {
                    const tone = cell.value === null ? null : tones[rpeAbsoluteBand(cell.value)];
                    return (
                      <span
                        key={matrix.sessions[i].training_id} className="rounded py-1 font-semibold"
                        title={!cell.convoked ? 'Absent ou repos' : cell.value === null ? 'Sans réponse' : `Intensité ${cell.value} sur 10`}
                        style={{ background: tone?.bg ?? (cell.convoked ? 'transparent' : c.bg.sunken), color: tone?.fg ?? c.text.tertiary }}
                      >
                        {cell.value ?? (cell.convoked ? '–' : '\u00a0')}
                      </span>
                    );
                  })}
                  <b>{p.average.value === null ? '–' : decimal(p.average.value)}</b>
                </span>
              ))}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: c.text.secondary }}>
              {(Object.keys(BAND_LABELS) as RpeAbsoluteBand[]).map((band) => (
                <span key={band} className="inline-flex items-center gap-1"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: tones[band].fg }} />{BAND_LABELS[band]}</span>
              ))}
              {silent > 0 && <span className="sm:ml-auto">{silent} joueur{silent > 1 ? 's' : ''} sans aucune réponse</span>}
            </span>
          </>
        )}
    </DashboardTile>
  );
}

function Line({ name, value, valueColor, note, noteColor }: { name: string; value: string; valueColor?: string; note: string; noteColor?: string }) {
  const c = useTheme().theme.colors;
  return (
    <span className="block w-full">
      <span className="flex justify-between gap-2 text-[13px]"><span className="truncate font-semibold">{name}</span><b className="shrink-0 tabular-nums" style={{ color: valueColor }}>{value}</b></span>
      <span className="block truncate text-xs" style={{ color: noteColor ?? c.text.secondary }}>{note}</span>
    </span>
  );
}

const MAX_OUT = 5;

function InfirmaryTile({ list, onOpen }: { list: ResolvedPlayer[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  return (
    <DashboardTile title="Infirmerie" hint={list.length > MAX_OUT ? `${MAX_OUT} sur ${list.length}` : list.length || undefined} highlight={list.some(isLate)} onOpen={onOpen}>
      {list.length === 0 ? <Empty>Aucun joueur indisponible. Ouvre pour déclarer un statut.</Empty> : list.slice(0, MAX_OUT).map((entry) => {
        const row = entry.row!;
        const late = isLate(entry);
        return (
          <Line
            key={entry.player.id} name={`${entry.player.first_name} ${entry.player.last_name}`}
            value={AVAILABILITY_META[entry.status].label}
            valueColor={groupOf(entry.status) === 'reprise' ? c.warning.default : entry.status === 'suspendu' ? c.negative.default : c.accent.default}
            note={late ? returnLabel(row) : [row.zone && zoneLabel(row.zone), sinceLabel(row.days_out), returnLabel(row)].filter(Boolean).join(' · ')}
            noteColor={late ? c.warning.default : undefined}
          />
        );
      })}
    </DashboardTile>
  );
}

const MAX_PAIN = 3;

/** Les répétitions d'abord, puis les déclarations isolées récentes. L'intensité est une mesure : pas de couleur. */
function PainTile({ signals, windowDays, reports, onOpen }: { signals: PainSignalRow[]; windowDays: number; reports: ClubPainReportGroup[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const shown = signals.slice(0, MAX_PAIN);
  const flagged = new Set(signals.map((s) => s.player_id));
  const since = Date.now() - RECENT_PAIN_DAYS * DAY;
  // Une même douleur est souvent déclarée plusieurs fois : la plus récente par joueur suffit ici.
  const seen = new Set<string>();
  const recent = reports.filter((r) => {
    if (new Date(r.reported_at).getTime() < since || flagged.has(r.player_id) || seen.has(r.player_id)) return false;
    seen.add(r.player_id);
    return true;
  }).slice(0, MAX_PAIN - shown.length);
  const last = reports[0];
  const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return (
    <DashboardTile title="Signaux et douleurs" hint={signals.length > 0 ? `${windowDays} jours` : `${RECENT_PAIN_DAYS} jours`} highlight={signals.length > 0} onOpen={onOpen}>
      {shown.map((s) => (
        <Line
          key={`${s.player_id}${s.zone}${s.side}`} name={`${s.first_name} ${s.last_name}`} value={`${decimal(s.avg_intensity)}/10`}
          note={`${place(s.zone, s.side)}, ${s.report_count} signalements`} noteColor={c.warning.default}
        />
      ))}
      {recent.map((r) => (
        <Line
          key={r.report_group} name={`${r.first_name} ${r.last_name}`} value={`${r.max_intensity}/10`}
          note={`${r.zones.map((z) => place(z.zone, z.side)).join(', ')}, ${day(r.reported_at)}`}
        />
      ))}
      {shown.length + recent.length === 0 && (
        <Empty>Rien depuis {RECENT_PAIN_DAYS} jours.{last ? ` Dernière déclaration : ${last.first_name} ${last.last_name}, ${day(last.reported_at)}` : ''}</Empty>
      )}
    </DashboardTile>
  );
}

/** Ressenti du dernier rendez-vous (séance ou match) qui a reçu des réponses. */
export function WellnessTile({ rows, onOpen }: { rows: TrainingLoadRow[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const last = [...rows].sort((a, b) => a.session_date.localeCompare(b.session_date)).filter((r) => r.response_count > 0).at(-1);
  const judge = (v: number | null) => {
    if (v === null) return undefined;
    const band = judgementBand(v);
    return band === 'bon' ? c.positive.default : band === 'moyen' ? c.warning.default : c.negative.default;
  };
  const show = (v: number | null) => (v === null ? '—' : decimal(v));
  return (
    <DashboardTile title="Ressenti sur 10" hint={last ? `${isMatch(last) ? 'match' : 'séance'} du ${sessionLabel(last.session_date)}` : undefined} onOpen={onOpen}>
      {!last ? <Empty>Aucune réponse au questionnaire sur les 12 dernières semaines.</Empty> : (
        <>
          <span className="flex w-full justify-between gap-3">
            <Figure value={show(last.physical_form_mean)} label="Forme" color={judge(last.physical_form_mean)} />
            <Figure value={show(last.rpe_mean)} label="Intensité" />
            <Figure value={show(last.pleasure_mean)} label="Plaisir" color={judge(last.pleasure_mean)} />
          </span>
          <span className="text-xs" style={{ color: c.text.secondary }}>{last.response_count} réponse{last.response_count > 1 ? 's' : ''} sur {last.convoked_count} ({formatRate(responseRate(last))})</span>
        </>
      )}
    </DashboardTile>
  );
}

const MAX_TESTS = 3;

/** Dernière mesure de chaque test : moyenne du groupe et meilleur joueur. Chaque test a sa propre campagne. */
function TestsTile({ testTypes, testSessions, testResults, players, onOpen }: Pick<PerformanceDashboardProps, 'testTypes' | 'testSessions' | 'testResults' | 'players'> & { onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const tests = useMemo(() => {
    const dates = new Map(testSessions.map((s) => [s.id, s.date]));
    const names = new Map(players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
    return sortTestTypes(testTypes.filter((t) => carriesJudgement(t.direction))).flatMap((type) => {
      const results = testResults.filter((r) => r.test_type_id === type.id && dates.has(r.session_id));
      const session = results.map((r) => r.session_id).sort((x, y) => dates.get(y)!.localeCompare(dates.get(x)!))[0];
      if (!session) return [];
      // Un test « moyenne » retient plusieurs essais par joueur : une valeur par joueur d'abord.
      const byPlayer = new Map<string, number[]>();
      for (const r of results) if (r.session_id === session) byPlayer.set(r.player_id, [...(byPlayer.get(r.player_id) ?? []), r.value]);
      const values = Array.from(byPlayer, ([id, list]) => ({ id, value: mean(list)! }));
      const order = bestFirstComparator(type.direction);
      const best = [...values].sort((x, y) => order(x.value, y.value))[0];
      return [{ type, date: dates.get(session)!, average: mean(values.map((v) => v.value)), best: { name: names.get(best.id) ?? 'Hors effectif', value: best.value } }];
    });
  }, [testTypes, testSessions, testResults, players]);

  const latest = [...testSessions].sort((a, b) => b.date.localeCompare(a.date))[0];
  const pending = latest && !testResults.some((r) => r.session_id === latest.id) ? latest : null;
  const more = tests.length - MAX_TESTS;
  const show = (value: number | null, type: PhysicalTestType) => formatTestValueWithUnit(value, type).replace('.', ',');
  return (
    <DashboardTile title="Tests physiques" hint={tests.length > 0 ? 'moyenne du groupe' : undefined} onOpen={onOpen}>
      {tests.length === 0 && !pending && <Empty>Aucun résultat cette saison. Ouvre pour créer une campagne.</Empty>}
      {tests.slice(0, MAX_TESTS).map(({ type, date, average, best }) => (
        <Line key={type.id} name={type.label} value={show(average, type)} note={`${sessionLabel(date)}, 1er : ${best.name} (${show(best.value, type)})`} />
      ))}
      {more > 0 && <span className="text-xs" style={{ color: c.text.secondary }}>{more} autre{more > 1 ? 's' : ''} test{more > 1 ? 's' : ''} dans le détail</span>}
      {pending && <span className="text-xs" style={{ color: c.warning.default }}>Campagne du {sessionLabel(pending.date)} : aucun résultat saisi</span>}
    </DashboardTile>
  );
}
