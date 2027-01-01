/**
 * Tableau de bord Performance : tout sur une page, chaque brique ouvre sa section.
 * Affichage seul, les données viennent de `app/(tabs)/performance.tsx`.
 * Jumeau web : `app/webapp/manager/performance/components/PerformanceDashboard.tsx`.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import {
  AVAILABILITY_META, GROUP_LABELS, GROUP_ORDER, SIDE_LABELS, groupOf, returnLabel, sinceLabel,
  type AvailabilityGroup, type PainSignalRow, type ResolvedPlayer,
} from '../../lib/availability';
import { zoneLabel } from '../../lib/painMap';
import { bestFirstComparator, carriesJudgement, formatTestValueWithUnit, mean, sortTestTypes, type PhysicalTestResult, type PhysicalTestSession, type PhysicalTestType } from '../../lib/physicalTests';
import {
  MIN_RESPONSE_RATE, buildPlayerMatrix, buildSessionLoads, buildWeeklyLoads, formatLoad, formatMonotony, formatRate, isReliable,
  judgementBand, responseRate, rpeAbsoluteBand, sessionLabel, weekLabel,
  type MatrixRow, type RpeAbsoluteBand, type TrainingLoadRow,
} from '../../lib/trainingLoad';
import type { ClubPainReportGroup, Player } from '../../types';
import { BAND_MUTED, BandFigure, BandFrame, Brick, Figure, Line, Muted, useBandColors, type LayoutSize } from '../dashboard/bricks';
import { Text } from '../ui';

export const PERFORMANCE_DETAILS = ['disponibilite', 'charge', 'douleurs', 'tests'] as const;
export type PerformanceDetail = (typeof PERFORMANCE_DETAILS)[number];

const SESSIONS = 6;
/** Colonnes de la grille d'intensité. */
const COLUMNS = 5;
/** Au-delà, une déclaration isolée n'est plus une actualité de la semaine. */
const RECENT_PAIN_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/** La base renvoie séances et matchs ensemble : un match n'a pas de durée et son thème commence par « Match ». */
const isMatch = (r: { theme: string | null; session_duration: number | null }) => r.session_duration === null && /^Match( vs |$)/.test(r.theme ?? '');
const isLate = (entry: ResolvedPlayer) => (entry.row?.days_until_return ?? 0) < 0 && !!entry.row?.expected_return_date;

const decimal = (v: number) => v.toFixed(1).replace('.', ',');
const s = (n: number) => (n > 1 ? 's' : '');
const place = (zone: string, side: 'L' | 'R' | 'C') => `${zoneLabel(zone)}${side === 'C' ? '' : ` ${SIDE_LABELS[side]}`}`;

export interface PerformanceDashboardProps {
  size: LayoutSize;
  hasTeam: boolean;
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
  const { size, onOpen } = props;
  const load = <LoadTile rows={props.loadRows} size={size} onOpen={() => onOpen('charge')} />;
  const intensity = <IntensityTile rows={props.matrixRows} hasTeam={props.hasTeam} onOpen={() => onOpen('charge')} />;
  const infirmary = <InfirmaryTile list={props.outList} onOpen={() => onOpen('disponibilite')} />;
  const pain = <PainTile signals={props.signals} windowDays={props.windowDays} reports={props.reports} onOpen={() => onOpen('douleurs')} />;
  const wellness = <WellnessTile rows={props.loadRows} onOpen={() => onOpen('charge')} />;
  const tests = <TestsTile testTypes={props.testTypes} testSessions={props.testSessions} testResults={props.testResults} players={props.players} onOpen={() => onOpen('tests')} />;

  if (size === 'wide') {
    return (
      <View style={styles.row}>
        <View style={styles.main}>{load}{intensity}</View>
        <View style={styles.aside}>{infirmary}{pain}{wellness}{tests}</View>
      </View>
    );
  }
  if (size === 'medium') {
    return (
      <View style={styles.stack}>
        <View style={styles.row}><View style={styles.share}>{infirmary}{wellness}</View><View style={styles.share}>{pain}{tests}</View></View>
        {load}
        {intensity}
      </View>
    );
  }
  return <View style={styles.stack}>{infirmary}{pain}{wellness}{load}{intensity}{tests}</View>;
}

/** Bandeau : qui est alignable, et ce qui demande une action. */
export function PerformanceBand({ size, title, subtitle, hasTeam, groupCounts, outList, signals, onOpen }: {
  size: LayoutSize; title: string; subtitle: string; hasTeam: boolean; groupCounts: Record<AvailabilityGroup, number>;
  outList: ResolvedPlayer[]; signals: PainSignalRow[]; onOpen: (detail: PerformanceDetail) => void;
}) {
  const bp = useBandColors();
  const tones: Record<AvailabilityGroup, string> = { apte: '#5EEAD4', reprise: '#FFC766', absent: '#C4B5FD' };
  const late = outList.filter(isLate).length;
  const alerts: [PerformanceDetail, string][] = [];
  if (late > 0) alerts.push(['disponibilite', `${late} retour${s(late)} en retard`]);
  if (signals.length > 0) alerts.push(['douleurs', `${signals.length} ${signals.length > 1 ? 'signaux' : 'signal'} de douleur`]);
  return (
    <BandFrame size={size}>
      <View style={styles.shrink}>
        <Text variant="title" color={bp.onBrand}>{title}</Text>
        <Text variant="callout" color={BAND_MUTED}>{subtitle}</Text>
      </View>
      {hasTeam && (
        <Pressable
          onPress={() => onOpen('disponibilite')} accessibilityRole="button" accessibilityHint="Ouvre la disponibilité"
          accessibilityLabel={GROUP_ORDER.map((g) => `${GROUP_LABELS[g]} : ${groupCounts[g]}`).join(', ')}
          style={({ pressed }) => [styles.bandFigures, size !== 'phone' && styles.bandFiguresWide, pressed && { opacity: 0.6 }]}
        >
          {GROUP_ORDER.map((g) => <BandFigure key={g} value={String(groupCounts[g])} label={GROUP_LABELS[g]} color={tones[g]} />)}
        </Pressable>
      )}
      {alerts.length > 0 && (
        <View style={styles.alerts}>
          {alerts.map(([detail, label]) => (
            <Pressable key={detail} onPress={() => onOpen(detail)} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.alert, pressed && { opacity: 0.6 }]}>
              <Text variant="caption" weight="700" color="#FFC766">{label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </BandFrame>
  );
}

const CHART_HEIGHT: Record<LayoutSize, number> = { phone: 96, medium: 130, wide: 130 };

/** Charge des dernières séances : une mesure, seul le pic est signalé. Barre pâle = trop peu de réponses. */
function LoadTile({ rows, size, onOpen }: { rows: TrainingLoadRow[]; size: LayoutSize; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  // Un match n'a pas de durée, donc pas de charge : seules les séances ont leur barre.
  const trainings = useMemo(() => rows.filter((r) => !isMatch(r)), [rows]);
  const points = useMemo(() => buildSessionLoads(trainings).slice(-SESSIONS), [trainings]);
  const week = useMemo(() => buildWeeklyLoads(rows).slice(-1)[0], [rows]);
  const shownIds = new Set(points.map((p) => p.training_id));
  const withoutDuration = trainings.filter((r) => shownIds.has(r.training_id) && r.session_duration === null).length;
  const lastAnswered = trainings.filter((r) => r.response_count > 0).map((r) => r.session_date).sort().slice(-1)[0];
  const max = Math.max(1, ...points.map((p) => Math.max(p.load ?? 0, p.targetLoadMax ?? 0)));
  const H = CHART_HEIGHT[size];
  const px = (v: number) => (v / max) * H;
  const measured = points.some((p) => p.load !== null);
  const target = points.some((p) => p.targetLoadMin !== null && p.targetLoadMax !== null);
  const notes = [
    target && 'Cadre pointillé : cible.',
    points.some((p) => p.isPeak) && 'Orange : pic.',
    points.some((p) => p.load !== null && !isReliable(p.responseRate)) && `Barre pâle : moins de ${Math.round(MIN_RESPONSE_RATE * 100)} % de réponses.`,
  ].filter(Boolean).join(' ');

  return (
    <Brick
      title="Charge d'entraînement" hint={points.length > 0 ? `${points.length} dernière${s(points.length)} séance${s(points.length)}` : undefined} onPress={onOpen}
      summary={measured ? points.map((p) => `${sessionLabel(p.session_date)} ${formatLoad(p.load)}`).join(', ') : 'Pas calculable'}
    >
      {points.length === 0 ? <Muted>Aucune séance sur la période.</Muted> : !measured && !target ? (
        <>
          <Muted>Pas calculable : il faut l'intensité déclarée par les joueurs et la durée de la séance.</Muted>
          <Muted>{lastAnswered ? `Dernier questionnaire rempli après une séance : ${sessionLabel(lastAnswered)}` : 'Aucun questionnaire rempli après une séance cette saison'}</Muted>
          {withoutDuration > 0 && <Muted>{`Durée non renseignée : ${withoutDuration} séance${s(withoutDuration)} sur ${points.length}`}</Muted>}
        </>
      ) : (
        <>
          <View style={size === 'phone' ? styles.stack : styles.loadRow}>
            <View style={[styles.bars, size !== 'phone' && styles.flex]}>
              {points.map((p) => (
                <View key={p.training_id} style={styles.barColumn}>
                  <Text variant="caption" weight="700" numeric>{formatLoad(p.load)}</Text>
                  <View style={[styles.barTrack, { height: H }]}>
                    {p.load !== null && (
                      <View style={[styles.bar, { height: Math.max(3, px(p.load)), backgroundColor: p.isPeak ? c.warning.default : c.chartSeries[0], opacity: isReliable(p.responseRate) ? 1 : 0.4 }]} />
                    )}
                    {p.targetLoadMin !== null && p.targetLoadMax !== null && (
                      <View style={[styles.target, { bottom: px(p.targetLoadMin), height: Math.max(3, px(p.targetLoadMax - p.targetLoadMin)), borderColor: c.text.secondary }]} />
                    )}
                  </View>
                  <Muted numberOfLines={1}>{sessionLabel(p.session_date)}</Muted>
                </View>
              ))}
            </View>
            {week && (
              <View style={size === 'phone' ? styles.between : styles.loadFigures}>
                <Figure value={formatLoad(week.load)} label={`Charge, ${weekLabel(week.weekStart)}`} />
                <Figure value={formatMonotony(week.monotony).replace('.', ',')} label="Monotonie" />
                <Figure value={formatLoad(week.strain)} label="Contrainte" />
              </View>
            )}
          </View>
          {notes !== '' && <Muted>{notes}</Muted>}
        </>
      )}
    </Brick>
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
  const empty = !hasTeam ? 'Choisis une équipe pour voir ses joueurs.' : answered.length === 0 ? "Aucun joueur n'a répondu au questionnaire cette saison." : null;
  return (
    <Brick
      title="Intensité par joueur" hint={empty ? undefined : 'derniers questionnaires'} onPress={onOpen}
      summary={empty ?? answered.map((p) => `${p.first_name} ${p.last_name} ${p.average.value === null ? '' : decimal(p.average.value)}`).join(', ')}
    >
      {empty ? <Muted>{empty}</Muted> : (
        <>
          <View style={styles.grid}>
            <View style={styles.gridRow}>
              <View style={styles.gridName} />
              {matrix.sessions.map((session) => (
                <View key={session.training_id} style={styles.gridCell}>
                  <Muted>{`${session.session_date.slice(8, 10)}/${session.session_date.slice(5, 7)}`}</Muted>
                  <Text tone="secondary" style={styles.tiny}>{matches.has(session.training_id) ? 'match' : 'séance'}</Text>
                </View>
              ))}
              <View style={styles.gridCell}><Muted>Moy.</Muted></View>
            </View>
            {answered.map((p) => (
              <View key={p.player_id} style={styles.gridRow}>
                <Text variant="callout" numberOfLines={1} style={styles.gridName}>{p.first_name} {p.last_name}</Text>
                {p.cells.map((cell, i) => {
                  const tone = cell.value === null ? null : tones[rpeAbsoluteBand(cell.value)];
                  return (
                    <View key={matrix.sessions[i].training_id} style={[styles.gridCell, styles.gridValue, { backgroundColor: tone?.bg ?? (cell.convoked ? undefined : c.bg.sunken) }]}>
                      <Text variant="caption" weight="700" color={tone?.fg ?? c.text.tertiary} numeric>{cell.value ?? (cell.convoked ? '–' : ' ')}</Text>
                    </View>
                  );
                })}
                <View style={styles.gridCell}><Text variant="caption" weight="700" numeric>{p.average.value === null ? '–' : decimal(p.average.value)}</Text></View>
              </View>
            ))}
          </View>
          <View style={styles.legend}>
            {(Object.keys(BAND_LABELS) as RpeAbsoluteBand[]).map((band) => (
              <View key={band} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: tones[band].fg }]} />
                <Muted>{BAND_LABELS[band]}</Muted>
              </View>
            ))}
          </View>
          {silent > 0 && <Muted>{`${silent} joueur${s(silent)} sans aucune réponse`}</Muted>}
        </>
      )}
    </Brick>
  );
}

const MAX_OUT = 5;

function InfirmaryTile({ list, onOpen }: { list: ResolvedPlayer[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  return (
    <Brick
      title="Infirmerie" hint={list.length > MAX_OUT ? `${MAX_OUT} sur ${list.length}` : list.length > 0 ? String(list.length) : undefined} highlight={list.some(isLate)} onPress={onOpen}
      summary={list.map((e) => `${e.player.first_name} ${e.player.last_name}, ${AVAILABILITY_META[e.status].label}`).join('. ') || 'Aucun joueur indisponible'}
    >
      {list.length === 0 ? <Muted>Aucun joueur indisponible. Ouvre pour déclarer un statut.</Muted> : list.slice(0, MAX_OUT).map((entry) => {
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
    </Brick>
  );
}

const MAX_PAIN = 3;

/** Les répétitions d'abord, puis les déclarations isolées récentes. L'intensité est une mesure : pas de couleur. */
function PainTile({ signals, windowDays, reports, onOpen }: { signals: PainSignalRow[]; windowDays: number; reports: ClubPainReportGroup[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const shown = signals.slice(0, MAX_PAIN);
  const flagged = new Set(signals.map((x) => x.player_id));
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
  const empty = `Rien depuis ${RECENT_PAIN_DAYS} jours.${last ? ` Dernière déclaration : ${last.first_name} ${last.last_name}, ${day(last.reported_at)}` : ''}`;
  return (
    <Brick
      title="Signaux et douleurs" hint={`${signals.length > 0 ? windowDays : RECENT_PAIN_DAYS} jours`} highlight={signals.length > 0} onPress={onOpen}
      summary={[...shown, ...recent].map((x) => `${x.first_name} ${x.last_name}`).join(', ') || empty}
    >
      {shown.map((x) => (
        <Line
          key={`${x.player_id}${x.zone}${x.side}`} name={`${x.first_name} ${x.last_name}`} value={`${decimal(x.avg_intensity)}/10`}
          note={`${place(x.zone, x.side)}, ${x.report_count} signalements`} noteColor={c.warning.default}
        />
      ))}
      {recent.map((r) => (
        <Line
          key={r.report_group} name={`${r.first_name} ${r.last_name}`} value={`${r.max_intensity}/10`}
          note={`${r.zones.map((z) => place(z.zone, z.side)).join(', ')}, ${day(r.reported_at)}`}
        />
      ))}
      {shown.length + recent.length === 0 && <Muted>{empty}</Muted>}
    </Brick>
  );
}

/** Ressenti du dernier rendez-vous (séance ou match) qui a reçu des réponses. */
export function WellnessTile({ rows, onOpen }: { rows: TrainingLoadRow[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const last = rows.filter((r) => r.response_count > 0).sort((a, b) => b.session_date.localeCompare(a.session_date))[0];
  const judge = (v: number | null) => {
    if (v === null) return undefined;
    const band = judgementBand(v);
    return band === 'bon' ? c.positive.default : band === 'moyen' ? c.warning.default : c.negative.default;
  };
  const show = (v: number | null) => (v === null ? '—' : decimal(v));
  const figures = last ? [
    { label: 'Forme', value: show(last.physical_form_mean), color: judge(last.physical_form_mean) },
    { label: 'Intensité', value: show(last.rpe_mean) },
    { label: 'Plaisir', value: show(last.pleasure_mean), color: judge(last.pleasure_mean) },
  ] : [];
  return (
    <Brick
      title="Ressenti sur 10" hint={last ? `${isMatch(last) ? 'match' : 'séance'} du ${sessionLabel(last.session_date)}` : undefined} onPress={onOpen}
      summary={figures.map((f) => `${f.label} ${f.value}`).join(', ') || 'Aucune réponse'}
    >
      {!last ? <Muted>Aucune réponse au questionnaire sur la période.</Muted> : (
        <>
          <View style={styles.between}>{figures.map((f) => <Figure key={f.label} {...f} />)}</View>
          <Muted>{`${last.response_count} réponse${s(last.response_count)} sur ${last.convoked_count} (${formatRate(responseRate(last))})`}</Muted>
        </>
      )}
    </Brick>
  );
}

const MAX_TESTS = 3;

/** Dernière mesure de chaque test : moyenne du groupe et meilleur joueur. Chaque test a sa propre campagne. */
function TestsTile({ testTypes, testSessions, testResults, players, onOpen }: Pick<PerformanceDashboardProps, 'testTypes' | 'testSessions' | 'testResults' | 'players'> & { onOpen: () => void }) {
  const tests = useMemo(() => {
    const dates = new Map(testSessions.map((x) => [x.id, x.date]));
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
    <Brick
      title="Tests physiques" hint={tests.length > 0 ? 'moyenne' : undefined} onPress={onOpen}
      summary={tests.slice(0, MAX_TESTS).map((t) => `${t.type.label} ${show(t.average, t.type)}`).join(', ') || 'Aucun résultat cette saison'}
    >
      {tests.length === 0 && !pending && <Muted>Aucun résultat cette saison. Ouvre pour créer une campagne.</Muted>}
      {tests.slice(0, MAX_TESTS).map(({ type, date, average, best }) => (
        <Line key={type.id} name={type.label} value={show(average, type)} note={`${sessionLabel(date)}, 1er : ${best.name} (${show(best.value, type)})`} />
      ))}
      {more > 0 && <Muted>{`${more} autre${s(more)} test${s(more)} dans le détail`}</Muted>}
      {pending && <Text variant="caption" tone="warning">{`Campagne du ${sessionLabel(pending.date)} : aucun résultat saisi`}</Text>}
    </Brick>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  stack: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  share: { flex: 1, minWidth: 0, gap: 8 },
  main: { flex: 1.75, minWidth: 0, gap: 8 },
  aside: { flex: 1, minWidth: 0, gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },

  bandFigures: { flexDirection: 'row', justifyContent: 'space-around' },
  bandFiguresWide: { gap: 24 },
  alerts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  alert: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: '#4A3510' },

  loadRow: { flexDirection: 'row', gap: 20 },
  loadFigures: { justifyContent: 'center', gap: 10 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  barColumn: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  barTrack: { width: '100%', maxWidth: 56 },
  bar: { position: 'absolute', left: 4, right: 4, bottom: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  target: { position: 'absolute', left: 0, right: 0, borderWidth: 1, borderStyle: 'dashed', borderRadius: 2 },

  grid: { gap: 3 },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  gridName: { flex: 3, minWidth: 0 },
  gridCell: { flex: 1, minWidth: 0, alignItems: 'center' },
  gridValue: { borderRadius: 4, paddingVertical: 4 },
  tiny: { fontSize: 11, lineHeight: 13 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 2 },
});
