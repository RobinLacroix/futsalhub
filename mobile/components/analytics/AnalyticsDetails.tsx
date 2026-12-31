/** Contenu des sections de l'Analyse (hors joueurs, cf. PlayersDetail) : l'essentiel d'abord, puis le détail. */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useTheme } from '../../contexts/ThemeContext';
import { deltaColor } from '../../lib/design/tokens';
import { haptics } from '../../lib/design/haptics';
import { setPieceDetail, type MatchEvents } from '../../lib/matchInsights';
import type { Match, MatchEvent, Player } from '../../types';
import { MatchMomentsView } from '../MatchMomentsView';
import { PlayerPickerSheet } from '../performance/PlayerPickerSheet';
import { PlayerLink } from '../players/PlayerLink';
import { Button, EmptyState, Text } from '../ui';
import { PeriodsChart, SCENARIOS } from './AnalyticsDashboard';
import type { Insight } from './coachInsights';
import { MIN_COMBO_SEC, comboPicks, type ComboStats } from './combos';
import {
  DETAIL_NAV_LABELS, DataTable, Facts, Muted, Panel, RESULT_LETTER, Segmented, SidesLegend, decimal, percent, shortDate, signed,
  useResultColors, useSides, type Cell, type Column, type DetailKey, type Fact, type LayoutSize, type LeadColumn,
} from './dashboardUi';
import { abbrevName, fmtTime } from './playerStats';
import { SeasonInsight } from './SeasonInsights';
import { GoalTypesLegend, SeasonChart, useSplit } from './SeasonChart';
import { PERIOD_LABELS, conversion, type GoalSplit, type GoalTypeRow, type HalfTime, type MatchRow, type TeamDashboard, type WinRecord } from './teamDashboard';

const wins = (r: WinRecord) => (r.total === 0 ? '—' : `${r.wins} V sur ${r.total}`);
const winRatio = (r: WinRecord) => (r.total === 0 ? 0 : r.wins / r.total);
const recordOf = (rows: MatchRow[]): WinRecord => ({ wins: rows.filter((m) => m.result === 'W').length, total: rows.length });
const recentFirst = (rows: MatchRow[]) => [...rows].reverse();

/** Match suivi : son rapport. Sinon : sa saisie. Rien en lecture seule (espace joueur) : ces écrans sont ceux du staff. */
function useOpenMatch(readOnly = false) {
  const router = useRouter();
  return {
    report: readOnly ? undefined : (m: MatchRow) => (m.tracked
      ? router.push({ pathname: '/(tabs)/tracker/match-report/[matchId]', params: { matchId: m.id } })
      : router.push({ pathname: '/(tabs)/tracker/record', params: { matchId: m.id } })),
    record: (matchId?: string) => router.push({ pathname: '/(tabs)/tracker/record', params: matchId ? { matchId } : {} }),
  };
}

function useMatchTable(): { lead: LeadColumn<MatchRow>; score: Column<MatchRow> } {
  const color = useResultColors();
  return {
    lead: {
      head: 'Match', width: 136, sort: (m) => m.title,
      render: (m) => (
        <>
          <Text variant="callout" weight="600" numberOfLines={1}>{m.title}</Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>{[shortDate(m.date), m.competition].filter(Boolean).join(', ')}</Text>
        </>
      ),
    },
    score: {
      head: 'Score', width: 64, sort: (m) => m.scored - m.conceded,
      cell: (m) => ({ text: `${RESULT_LETTER[m.result]} ${m.scored}-${m.conceded}`, color: color[m.result], bold: true }),
    },
  };
}

const matchLabel = (m: MatchRow) => `${m.title}, ${shortDate(m.date)}, ${m.scored} à ${m.conceded}`;
const matchLinkLabel = (m: MatchRow) => `${matchLabel(m)}. ${m.tracked ? 'Ouvre le rapport' : 'Ouvre la saisie'}`;

// ─── Saison ───────────────────────────────────────────────────────────────────

export function SeasonDetail({ data, size, readOnly = false }: { data: TeamDashboard; size: LayoutSize; readOnly?: boolean }) {
  const { matches, threshold } = data;
  const { lead, score } = useMatchTable();
  const open = useOpenMatch(readOnly);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = matches.find((m) => m.id === picked) ?? matches[matches.length - 1];
  const isHome = (m: MatchRow) => m.location.toLowerCase().includes('dom');
  const records: [string, WinRecord][] = [
    ['À domicile', recordOf(matches.filter(isHome))],
    ['À l’extérieur', recordOf(matches.filter((m) => !isHome(m)))],
    [`${threshold.value} encaissé${threshold.value > 1 ? 's' : ''} ou moins`, threshold.below],
    [`${threshold.value + 1} encaissés ou plus`, threshold.above],
  ];
  const live = (pick: (m: MatchRow) => string | number) => (m: MatchRow) => (m.tracked ? pick(m) : '—');
  const known = (pick: (m: MatchRow) => number) => (m: MatchRow) => (m.tracked ? pick(m) : null);
  return (
    <View style={styles.stack}>
      <Facts size={size} items={records.filter(([, r]) => r.total > 0).map(([label, r]) => ({ label, value: wins(r), ratio: winRatio(r) }))} />
      {selected && (
        <Panel title="Buts par match" hint={<GoalTypesLegend matches={matches} />}>
          <SeasonChart matches={matches} threshold={threshold.value} minHeight={300} detailed selectedId={selected.id} onSelect={setPicked} />
          <SelectedMatch match={selected} onOpen={open.report && (() => open.report?.(selected))} />
        </Panel>
      )}
      <DataTable
        rows={recentFirst(matches)} rowKey={(m) => m.id} empty="Aucun match joué sur cette sélection."
        lead={lead} onPressRow={open.report} rowLabel={open.report ? matchLinkLabel : matchLabel}
        columns={[
          score,
          { head: 'Tirs (cadrés)', width: 78, sort: known((m) => m.shots), cell: live((m) => `${m.shots} (${m.shotsOnTarget})`) },
          { head: 'Adverses (cadrés)', width: 82, sort: known((m) => m.opponentShots), cell: live((m) => `${m.opponentShots} (${m.opponentShotsOnTarget})`) },
          { head: 'Récup.', width: 62, sort: known((m) => m.recoveries), cell: live((m) => m.recoveries) },
          { head: 'Pertes', width: 62, sort: known((m) => m.ballLosses), cell: live((m) => m.ballLosses) },
        ]}
      />
      {readOnly ? <Muted>Un tiret signale un match sans statistiques relevées.</Muted> : (
        <>
          <Muted>Un match suivi ouvre son rapport. Un match sans statistiques (tirets) ouvre sa saisie.</Muted>
          <Button label="Enregistrer un match" icon="videocam-outline" variant="secondary" onPress={() => open.record()} />
        </>
      )}
    </View>
  );
}

/** Le match touché dans le graphique : ce que l'infobulle montre sur ordinateur. */
function SelectedMatch({ match: m, onOpen }: { match: MatchRow; onOpen?: () => void }) {
  const c = useTheme().theme.colors;
  const color = useResultColors();
  const split = useSplit();
  const describe = (goals: GoalSplit) => split.filter(({ key }) => goals[key] > 0).map(({ key, label }) => `${goals[key]} ${label}`).join(', ') || 'aucun';
  return (
    <Pressable
      disabled={!onOpen}
      onPress={() => { haptics.tapLight(); onOpen?.(); }}
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={`${onOpen ? matchLinkLabel(m) : matchLabel(m)}. Marqués : ${describe(m.scoredByType)}. Encaissés : ${describe(m.concededByType)}`}
      style={({ pressed }) => [styles.selected, { backgroundColor: pressed ? c.border.subtle : c.bg.sunken }]}
    >
      <View style={styles.flex}>
        <Text variant="callout" weight="700" numberOfLines={1}>
          <Text variant="callout" weight="800" color={color[m.result]}>{RESULT_LETTER[m.result]} {m.scored}-{m.conceded}</Text>  {m.title}
        </Text>
        <Muted>{[shortDate(m.date), m.competition, m.location].filter(Boolean).join(', ')}</Muted>
        <Text variant="caption">Marqués : {describe(m.scoredByType)}</Text>
        <Text variant="caption">Encaissés : {describe(m.concededByType)}</Text>
      </View>
      {onOpen && <Ionicons name="chevron-forward" size={18} color={c.text.tertiary} />}
    </Pressable>
  );
}

// ─── À retenir ────────────────────────────────────────────────────────────────

const INSIGHT_GROUPS: { title: string; levels: Insight['level'][] }[] = [
  { title: 'À travailler', levels: ['alert', 'warning'] },
  { title: 'Points forts', levels: ['positive'] },
  { title: 'Pistes', levels: ['info'] },
];

export function InsightsDetail({ insights, size, onOpen }: { insights: Insight[]; size: LayoutSize; onOpen: (key: DetailKey) => void }) {
  const c = useTheme().theme.colors;
  const color = { alert: c.negative.default, warning: c.warning.default, positive: c.positive.default, info: c.accent.default };
  if (insights.length === 0) {
    return <EmptyState icon="sparkles-outline" title="Pas assez de données" description="Suivez davantage de matchs en direct pour faire ressortir des tendances." compact />;
  }
  const groups = INSIGHT_GROUPS
    .map((g) => ({ title: g.title, items: insights.filter((i) => g.levels.includes(i.level)) }))
    .filter((g) => g.items.length > 0);
  return (
    <View style={[styles.stack, size === 'wide' && styles.columns]}>
      {groups.map((g) => (
        <Panel key={g.title} title={g.title} hint={String(g.items.length)} style={size === 'wide' && styles.flex}>
          <View>
            {g.items.map((i, index) => {
              const { target } = i;
              return (
                <Pressable
                  key={i.title}
                  disabled={!target}
                  onPress={() => target && onOpen(target)}
                  accessibilityRole={target ? 'button' : undefined}
                  accessibilityLabel={`${i.title}. ${i.body}`}
                  accessibilityHint={target ? `Ouvre ${DETAIL_NAV_LABELS[target]}` : undefined}
                  style={({ pressed }) => [styles.insight, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border.strong }, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons name={i.icon} size={19} color={color[i.level]} style={styles.insightIcon} />
                  <View style={styles.flex}>
                    <Text variant="callout" weight="700">{i.title}</Text>
                    <Text variant="callout" tone="secondary">{i.body}</Text>
                  </View>
                  {target && <Ionicons name="chevron-forward" size={16} color={c.text.tertiary} style={styles.insightIcon} />}
                </Pressable>
              );
            })}
          </View>
        </Panel>
      ))}
    </View>
  );
}

// ─── Quand ────────────────────────────────────────────────────────────────────

export function PeriodsDetail({ data, size, matches, eventsByMatch, filteredMatchIds }: {
  data: TeamDashboard; size: LayoutSize; matches: Match[]; eventsByMatch: Record<string, MatchEvent[]>; filteredMatchIds: Set<string>;
}) {
  const gap = (p: { scored: number; conceded: number }) => p.scored - p.conceded;
  const sorted = data.periods.map((p, i) => ({ ...p, label: PERIOD_LABELS[i] })).sort((a, b) => gap(b) - gap(a));
  const half = (from: number) => data.periods.slice(from, from + 4)
    .reduce((s, p) => ({ scored: s.scored + p.scored, conceded: s.conceded + p.conceded }), { scored: 0, conceded: 0 });
  const fact = (label: string, p: { scored: number; conceded: number }, sub: string): Fact => ({
    label, value: `${p.scored}-${p.conceded}`, sub, tone: gap(p) > 0 ? 'good' : gap(p) < 0 ? 'bad' : undefined,
  });
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const panel = size === 'wide' && styles.flex;
  return (
    <View style={styles.stack}>
      {data.trackedCount > 0 && (
        <Facts size={size} items={[
          fact('Meilleur moment', best, best.label),
          fact('Le plus fragile', worst, worst.label),
          fact('1re période', half(0), 'marqués, encaissés'),
          fact('2e période', half(4), 'marqués, encaissés'),
        ]} />
      )}
      <View style={[styles.stack, size === 'wide' && styles.columns]}>
        <Panel title="Buts par quart de mi-temps" hint={<SidesLegend />} style={panel}>
          <PeriodsChart periods={data.periods} height={200} />
          <Muted>Chaque mi-temps est coupée en quatre parts égales, de son début à son dernier événement relevé.</Muted>
        </Panel>
        <Panel title="Qui domine, minute par minute" style={panel}>
          <MatchMomentsView matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} bare />
        </Panel>
      </View>
    </View>
  );
}

// ─── Comment ──────────────────────────────────────────────────────────────────

/** Une carte par type de but : le total, puis son évolution match par match. */
export function TypesDetail({ data, size, goalsByType, matchEvents }: {
  data: TeamDashboard; size: LayoutSize; goalsByType: GoalTypeRow[]; matchEvents: MatchEvents[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { us, them } = useSides();
  // Même échelle sur les quatre cartes, sinon elles ne se comparent pas.
  const max = Math.max(1, ...goalsByType.flatMap((g) => data.matches.flatMap((m) => [m.scoredByType[g.key], m.concededByType[g.key]])));
  const total = { scored: goalsByType.reduce((s, g) => s + g.scored, 0), conceded: goalsByType.reduce((s, g) => s + g.conceded, 0) };
  const share = (v: number, sum: number) => (sum > 0 ? `${Math.round((v / sum) * 100)} %` : '—');
  const unknown = data.matches.reduce((s, m) => s + m.scoredByType.unknown + m.concededByType.unknown, 0);
  return (
    <View style={styles.stack}>
      <View style={styles.legend}><SidesLegend /></View>
      <View style={styles.cards}>
        {goalsByType.map((g) => {
          const pieces = g.key !== 'cpa' ? [] : [
            ['Marqués', setPieceDetail(matchEvents, false, g.scored)],
            ['Encaissés', setPieceDetail(matchEvents, true, g.conceded)],
          ].filter(([, text]) => text);
          return (
            <Panel
              key={g.key} title={g.label} style={{ flexGrow: 1, flexBasis: size === 'phone' ? '100%' : '45%' }}
              hint={<Text variant="title" color={deltaColor(theme, g.scored - g.conceded)} numeric>{signed(g.scored - g.conceded)}</Text>}
            >
              <Text variant="callout" tone="secondary">
                <Text variant="callout" weight="700">{g.scored}</Text> marqués ({share(g.scored, total.scored)} des nôtres),{' '}
                <Text variant="callout" weight="700">{g.conceded}</Text> encaissés ({share(g.conceded, total.conceded)})
              </Text>
              {pieces.map(([label, text]) => <Muted key={label}>{label} : {text}</Muted>)}
              <View style={styles.typeChart}>
                {data.matches.map((m) => {
                  const scored = m.scoredByType[g.key];
                  const conceded = m.concededByType[g.key];
                  return (
                    <View key={m.id} accessible accessibilityLabel={`${m.title}, ${shortDate(m.date)} : ${scored} marqués, ${conceded} encaissés`} style={styles.typeColumn}>
                      <View style={[styles.typeHalf, styles.typeUp, { borderBottomColor: c.border.strong }]}>
                        {scored > 0 && <Text variant="caption" numeric style={styles.typeValue}>{scored}</Text>}
                        <View style={[styles.typeBar, { height: (scored / max) * 40, backgroundColor: us }]} />
                      </View>
                      <View style={styles.typeHalf}>
                        <View style={[styles.typeBar, { height: (conceded / max) * 40, backgroundColor: them }]} />
                        {conceded > 0 && <Text variant="caption" numeric style={styles.typeValue}>{conceded}</Text>}
                      </View>
                    </View>
                  );
                })}
              </View>
            </Panel>
          );
        })}
      </View>
      <Muted>
        Une colonne par match, du plus ancien au plus récent, à la même échelle sur les quatre cartes.
        {unknown > 0 && ` ${unknown} buts au score n’ont pas de type relevé et n’apparaissent pas ici.`}
      </Muted>
    </View>
  );
}

// ─── Efficacité ───────────────────────────────────────────────────────────────

export function EfficiencyDetail({ data, size, staff }: {
  data: TeamDashboard; size: LayoutSize;
  /** Gardiens et jeu à 5, joueur par joueur. Absent dans l'espace joueur. */
  staff?: { playerById: ReadonlyMap<string, Player>; matchEvents: MatchEvents[]; nameOf: (id: string) => string | null };
}) {
  const { lead, score } = useMatchTable();
  const open = useOpenMatch(!staff);
  const e = data.efficiency;
  const ours = conversion(e.goals, e.shotsOnTarget);
  const theirs = conversion(e.opponentGoals, e.opponentShotsOnTarget);
  const perMatch = (v: number) => decimal(v / Math.max(1, data.trackedCount));
  const perGoal = (shots: number, goals: number) => (goals > 0 ? decimal(shots / goals) : '—');
  const better = ours !== null && theirs !== null && ours !== theirs ? (ours > theirs ? 'good' : 'bad') : undefined;
  const rate = (goals: (m: MatchRow) => number, shots: (m: MatchRow) => number) => ({
    sort: (m: MatchRow) => conversion(goals(m), shots(m)),
    cell: (m: MatchRow): Cell => ({ text: percent(conversion(goals(m), shots(m))), bold: true }),
  });
  const saved = (r: TeamDashboard['goalkeepers'][number]) => {
    const v = conversion(r.goalsConceded, r.shotsFaced);
    return v === null ? null : 100 - v;
  };
  const keeperName = (id: string) => {
    const p = staff?.playerById.get(id);
    return p ? `${p.first_name} ${p.last_name}` : 'Gardien';
  };
  return (
    <View style={styles.stack}>
      {data.trackedCount > 0 && (
        <Facts size={size} items={[
          { label: 'Nos cadrés convertis', value: percent(ours), sub: `${e.goals} buts sur ${e.shotsOnTarget}`, tone: better },
          { label: 'Ceux de l’adversaire', value: percent(theirs), sub: `${e.opponentGoals} buts sur ${e.opponentShotsOnTarget}` },
          { label: 'Tirs pour un but', value: perGoal(e.shots, e.goals), sub: `${perGoal(e.opponentShots, e.opponentGoals)} pour l’adversaire` },
          { label: 'Tirs cadrés arrêtés', value: theirs === null ? '—' : `${100 - theirs} %`, sub: 'tous gardiens' },
          { label: 'Récupérations par match', value: perMatch(e.recoveries), sub: `${perMatch(e.ballLosses)} pertes de balle` },
        ]} />
      )}
      {staff && <View style={[styles.stack, size === 'wide' && styles.columns]}>
        <View style={size === 'wide' && styles.flex}>
          <DataTable
            rows={data.goalkeepers} rowKey={(r) => r.playerId} empty="Aucun tir adverse relevé avec un gardien identifié."
            lead={{
              head: 'Gardien', width: 130, sort: (r) => keeperName(r.playerId),
              render: (r) => (
                <PlayerLink playerId={r.playerId} name={keeperName(r.playerId)}>
                  <Text variant="callout" weight="600" numberOfLines={1}>{keeperName(r.playerId)}</Text>
                </PlayerLink>
              ),
            }}
            columns={[
              { head: 'Cadrés subis', width: 66, sort: (r) => r.shotsFaced, cell: (r) => r.shotsFaced },
              { head: 'Buts encaissés', width: 84, sort: (r) => r.goalsConceded, cell: (r) => r.goalsConceded },
              { head: 'Arrêtés', width: 62, sort: saved, cell: (r) => ({ text: percent(saved(r)), bold: true }) },
            ]}
          />
        </View>
        <Panel title="Jeu à 5" style={size === 'wide' && styles.flex}><SeasonInsight kind="powerPlay" matches={staff.matchEvents} nameOf={staff.nameOf} /></Panel>
      </View>}
      <DataTable
        rows={recentFirst(data.matches.filter((m) => m.tracked))} rowKey={(m) => m.id} empty="Aucun match suivi en direct sur cette sélection."
        lead={lead} onPressRow={open.report} rowLabel={open.report ? matchLinkLabel : matchLabel}
        columns={[
          score,
          { head: 'Cadrés', width: 62, sort: (m) => m.shotsOnTarget, cell: (m) => m.shotsOnTarget },
          { head: 'Convertis', width: 74, ...rate((m) => m.scored, (m) => m.shotsOnTarget) },
          { head: 'Cadrés adv.', width: 66, sort: (m) => m.opponentShotsOnTarget, cell: (m) => m.opponentShotsOnTarget },
          { head: 'Convertis adv.', width: 74, ...rate((m) => m.conceded, (m) => m.opponentShotsOnTarget) },
        ]}
      />
    </View>
  );
}

// ─── Associations ─────────────────────────────────────────────────────────────

const COMBO_VIEWS = [
  { key: 4, label: 'Lignes' }, { key: 3, label: 'Trios' }, { key: 2, label: 'Duos' }, { key: 0, label: 'Passeur et buteur' },
] as const;
const MAX_COMBOS = 10;
const MIN_COMBO_MIN = MIN_COMBO_SEC / 60;

export function CombosDetail({ combos, size, playerById, matchEvents, nameOf }: {
  combos: Map<string, ComboStats>; size: LayoutSize; playerById: Map<string, Player>; matchEvents: MatchEvents[]; nameOf: (id: string) => string | null;
}) {
  const { theme } = useTheme();
  const [view, setView] = useState<(typeof COMBO_VIEWS)[number]['key']>(3);
  const [withPlayer, setWithPlayer] = useState('');
  const [picking, setPicking] = useState(false);
  const picks = comboPicks(combos);
  const lastNames = (x: ComboStats) => x.playerIds.map((id) => playerById.get(id)?.last_name ?? '?').join(', ');
  const fact = (label: string, x: ComboStats | undefined, tone: Fact['tone']): Fact[] =>
    (x ? [{ label: `${label}, ${fmtTime(x.sharedTimeSec)}`, value: signed(x.pmGoals), sub: lastNames(x), tone }] : []);

  const eligible = useMemo(() => [...combos.values()].filter((x) => x.sharedTimeSec >= MIN_COMBO_SEC), [combos]);
  const players = useMemo(() => {
    const ids = new Set(eligible.flatMap((x) => x.playerIds));
    return [...ids].flatMap((id) => playerById.get(id) ?? []).sort((a, b) => a.last_name.localeCompare(b.last_name));
  }, [eligible, playerById]);
  const rows = eligible.filter((x) => x.playerIds.length === view && (!withPlayer || x.playerIds.includes(withPlayer)));
  const delta = (v: number, text: string): Cell => ({ text, color: deltaColor(theme, v) });
  const perMin = (v: number) => delta(v, `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',').replace('-', '−')}`);
  // Sur téléphone, un nom par ligne ; ailleurs, tous côte à côte.
  const stacked = size === 'phone';

  return (
    <View style={styles.stack}>
      <Facts size={size} items={[
        ...fact('Meilleure ligne', picks.line, 'good'),
        ...fact('Meilleur trio', picks.trio, 'good'),
        ...fact('Meilleur duo', picks.duo, 'good'),
        ...fact('Duo à surveiller', picks.weakDuo, 'bad'),
      ]} />
      <Segmented label="Type d'association" value={view} onChange={setView} options={COMBO_VIEWS} />
      {view === 0 ? (
        <Panel title="Qui sert qui"><SeasonInsight kind="duos" matches={matchEvents} nameOf={nameOf} /></Panel>
      ) : (
        <>
          <View style={styles.filter}>
            <Button
              label={withPlayer ? `Avec ${nameOf(withPlayer) ?? 'ce joueur'}` : 'Avec : tous les joueurs'} icon="person-outline"
              size="sm" variant={withPlayer ? 'primary' : 'secondary'} onPress={() => setPicking(true)}
              accessibilityHint="Ne garder que les associations d'un joueur"
            />
            {withPlayer !== '' && <Button label="Effacer" size="sm" variant="ghost" onPress={() => setWithPlayer('')} />}
          </View>
          <DataTable
            key={view} rows={rows} rowKey={(x) => x.playerIds.join('|')} initialSort="B/min" limit={MAX_COMBOS}
            empty={`Aucune association de cette taille n'a ${MIN_COMBO_MIN} minutes ensemble.`}
            rowHeight={stacked ? view * 19 + 14 : 44}
            lead={{
              head: 'Joueurs', width: 118,
              render: (x) => (
                <View style={stacked ? undefined : styles.names}>
                  {x.playerIds.map((id) => {
                    const p = playerById.get(id);
                    const name = p ? abbrevName(`${p.first_name} ${p.last_name}`) : id.slice(0, 6);
                    return (
                      <PlayerLink key={id} playerId={p ? id : null} name={name} dense>
                        <Text variant="callout" numberOfLines={1}>{name}</Text>
                      </PlayerLink>
                    );
                  })}
                </View>
              ),
            }}
            columns={[
              { head: 'Temps', width: 58, sort: (x) => x.sharedTimeSec, cell: (x) => fmtTime(x.sharedTimeSec) },
              { head: '+/- buts', width: 52, sort: (x) => x.pmGoals, cell: (x) => delta(x.pmGoals, signed(x.pmGoals)) },
              { head: 'B/min', width: 54, sort: (x) => x.pmGoalsPerMin, cell: (x) => perMin(x.pmGoalsPerMin) },
              { head: '+/- tirs', width: 52, sort: (x) => x.pmShots, cell: (x) => delta(x.pmShots, signed(x.pmShots)) },
              { head: 'T/min', width: 54, sort: (x) => x.pmShotsPerMin, cell: (x) => perMin(x.pmShotsPerMin) },
            ]}
          />
          <Muted>
            Les {MAX_COMBOS} premières selon la colonne triée. B/min et T/min : écart de buts et de tirs par minute ensemble. {MIN_COMBO_MIN} min ensemble au moins, gardien exclu.
          </Muted>
        </>
      )}
      <PlayerPickerSheet visible={picking} onClose={() => setPicking(false)} players={players} selectedId={withPlayer} onSelect={setWithPlayer} />
    </View>
  );
}

// ─── Scénario ─────────────────────────────────────────────────────────────────

const HALF_TIME: Record<HalfTime, string> = { lead: 'Devant', tie: 'Égalité', trail: 'Menés' };

export function ScenariosDetail({ data, size, readOnly = false }: { data: TeamDashboard; size: LayoutSize; readOnly?: boolean }) {
  const { lead, score } = useMatchTable();
  const open = useOpenMatch(readOnly);
  return (
    <View style={styles.stack}>
      <Facts size={size} items={SCENARIOS.map(({ label, pick }) => {
        const r = pick(data.scenarios);
        return { label, value: wins(r), ratio: winRatio(r) };
      })} />
      <DataTable
        rows={recentFirst(data.matches)} rowKey={(m) => m.id} empty="Aucun match joué sur cette sélection."
        lead={{ ...lead, width: 124 }} onPressRow={open.report} rowLabel={open.report ? matchLinkLabel : matchLabel}
        columns={[
          score,
          { head: 'Premier but', width: 74, cell: (m) => (m.scenario?.first == null ? '—' : m.scenario.first === 'us' ? 'Nous' : 'Adversaire') },
          { head: 'À la pause', width: 82, cell: (m) => (m.scenario ? `${HALF_TIME[m.scenario.halfTime]} ${m.scenario.halfTimeScore}` : '—') },
        ]}
      />
      <Muted>
        Un tiret signale un match sans suivi en direct, ou dont les buts suivis ne correspondent pas au score : il n&apos;entre pas dans les totaux.
      </Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 12 },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  legend: { flexDirection: 'row', justifyContent: 'flex-end' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  names: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },

  selected: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },

  insight: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  insightIcon: { marginTop: 1 },

  typeChart: { flexDirection: 'row', gap: 3 },
  typeColumn: { flex: 1, minWidth: 0 },
  typeHalf: { height: 56, alignItems: 'center' },
  typeUp: { justifyContent: 'flex-end', borderBottomWidth: 1 },
  typeBar: { width: '100%', maxWidth: 20, borderRadius: 2 },
  typeValue: { fontSize: 11, lineHeight: 14 },
});
