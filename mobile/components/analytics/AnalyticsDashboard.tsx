/**
 * Analyse des matchs, côté staff. Miroir de app/webapp/manager/analytics/AnalyticsDashboard.tsx.
 *
 * Tablette en paysage : toute la saison sur un écran. Tablette en portrait :
 * deux colonnes. Téléphone : une colonne resserrée, la saison et les alertes d'abord.
 * Chaque brique résume une section et l'ouvre au toucher (`onOpen`).
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { dataColor, deltaColor } from '../../lib/design/tokens';
import { computeShotZones, type MatchEvents } from '../../lib/matchInsights';
import { SPOT_KEYS, SPOT_LABELS } from '../../lib/shotLocation';
import type { Player } from '../../types';
import { Text } from '../ui';
import { MIN_COMBO_SEC, comboPicks, type ComboStats } from './combos';
import { Muted, SidesLegend, Tile, decimal, percent, signed, useSides, type DetailKey, type LayoutSize } from './dashboardUi';
import { GOAL_TYPE_LABELS } from './goalTypes';
import { abbrevName, fmtTime, type PlayerStats } from './playerStats';
import { GoalTypesLegend, SeasonChart } from './SeasonChart';
import { ZonePitch, zoneRatio } from './ShotZonesView';
import { EfficiencyFunnel, WinRings } from './TileVisuals';
import { conversion, type GoalTypeRow, type Signal, type TeamDashboard, type WinRecord } from './teamDashboard';

const KEY_PLAYERS = 5;
const MAX_SIGNALS = 4;
const MAX_SIGNALS_PHONE = 3;

export interface AnalyticsDashboardProps {
  size: LayoutSize;
  data: TeamDashboard;
  signals: Signal[];
  goalsByType: GoalTypeRow[];
  /** Joueurs de champ. */
  players: PlayerStats[];
  combos: ReadonlyMap<string, ComboStats>;
  playerById: ReadonlyMap<string, Player>;
  /** Actions de la sélection, une entrée par match. */
  matchEvents: MatchEvents[];
  onOpen: (key: DetailKey) => void;
}

export function AnalyticsDashboard(props: AnalyticsDashboardProps) {
  if (props.size === 'wide') {
    return (
      <View style={styles.wide}>
        <View style={[styles.row, styles.grow]}>
          <View style={styles.main}><SeasonTile {...props} /></View>
          <View style={styles.aside}><SignalsTile {...props} /></View>
        </View>
        <View style={styles.row}>
          <View style={[styles.main, styles.stack]}>
            <View style={styles.row}><PeriodsTile {...props} /><TypesTile {...props} /><EfficiencyTile {...props} /></View>
            <View style={styles.row}><PlayersTile {...props} /><CombosTile {...props} /><ScenariosTile {...props} /></View>
          </View>
          <View style={styles.aside}><ShotZonesTile {...props} /></View>
        </View>
      </View>
    );
  }
  if (props.size === 'medium') {
    return (
      <View style={styles.wide}>
        <SeasonTile {...props} />
        <View style={styles.row}><SignalsTile {...props} /><ShotZonesTile {...props} /></View>
        <View style={styles.row}><PeriodsTile {...props} /><TypesTile {...props} /></View>
        <View style={styles.row}><PlayersTile {...props} /><EfficiencyTile {...props} /></View>
        <View style={styles.row}><CombosTile {...props} /><ScenariosTile {...props} /></View>
      </View>
    );
  }
  return (
    <View style={styles.stack}>
      <SeasonTile {...props} />
      <SignalsTile {...props} />
      <PlayersTile {...props} />
      <PeriodsTile {...props} />
      <TypesTile {...props} />
      <EfficiencyTile {...props} />
      <View style={styles.row}>
        <View style={styles.share}><ScenariosTile {...props} /></View>
        <View style={styles.share}><ShotZonesTile {...props} /></View>
      </View>
      <CombosTile {...props} />
    </View>
  );
}

type TeamTileProps = Pick<AnalyticsDashboardProps, 'size' | 'data' | 'goalsByType' | 'onOpen'>;

/** Sections ouvertes au joueur : le collectif seulement, aucune comparaison entre coéquipiers. */
export const COLLECTIVE_KEYS = ['matches', 'periods', 'types', 'efficiency', 'scenarios'] as const satisfies readonly DetailKey[];

/** Espace joueur : les briques d'équipe. */
export function CollectiveDashboard(props: TeamTileProps) {
  if (props.size === 'phone') {
    return (
      <View style={styles.stack}>
        <SeasonTile {...props} />
        <PeriodsTile {...props} />
        <TypesTile {...props} />
        <EfficiencyTile {...props} />
        <ScenariosTile {...props} />
      </View>
    );
  }
  const half = [<PeriodsTile key="periods" {...props} />, <TypesTile key="types" {...props} />];
  const rest = [<EfficiencyTile key="efficiency" {...props} />, <ScenariosTile key="scenarios" {...props} />];
  return (
    <View style={styles.wide}>
      <SeasonTile {...props} />
      {props.size === 'wide'
        ? <View style={styles.row}>{half}{rest}</View>
        : <><View style={styles.row}>{half}</View><View style={styles.row}>{rest}</View></>}
    </View>
  );
}

/** Dans une rangée, les briques se partagent la largeur ; empilées, elles prennent leur hauteur. */
const share = (size: LayoutSize) => (size === 'phone' ? undefined : styles.share);

// ─── Saison ───────────────────────────────────────────────────────────────────

const CHART_HEIGHT: Record<LayoutSize, number> = { phone: 156, medium: 220, wide: 170 };

function SeasonTile({ data, size, onOpen }: TeamTileProps) {
  const c = useTheme().theme.colors;
  const { value, below, above } = data.threshold;
  const phone = size === 'phone';
  const legend = <GoalTypesLegend matches={data.matches} short={phone} />;
  const pills = [
    { r: below, tone: c.positive, text: phone ? `si ${value > 0 ? `0 à ${value}` : value} enc.` : `avec ${value} encaissé${value > 1 ? 's' : ''} ou moins` },
    { r: above, tone: c.negative, text: phone ? `si ${value + 1} enc. ou +` : `avec ${value + 1} encaissés ou plus` },
  ].filter((p) => p.r.total > 0);
  return (
    <Tile
      detail="matches" title="Saison match par match" onOpen={onOpen} style={styles.grow}
      hint={size === 'phone' ? undefined : legend}
      summary={`${data.matches.length} matchs joués. ${pills.map((p) => `${p.r.wins} victoires sur ${p.r.total} ${p.text}`).join(', ')}`}
    >
      {data.matches.length === 0 ? <Muted>Aucun match joué sur cette sélection</Muted> : (
        <>
          {size === 'phone' && legend}
          <SeasonChart matches={data.matches} threshold={value} minHeight={CHART_HEIGHT[size]} />
          <View style={[styles.pills, phone && styles.pillsPhone]}>
            {pills.map((p) => (
              <View key={p.text} style={[styles.pill, { backgroundColor: p.tone.subtle }]}>
                <Text variant="caption" color={p.tone.default}>
                  <Text variant="caption" weight="800" color={p.tone.default}>{p.r.wins} V sur {p.r.total}</Text> {p.text}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Tile>
  );
}

// ─── À retenir ────────────────────────────────────────────────────────────────

function SignalsTile({ signals, size, onOpen }: AnalyticsDashboardProps) {
  const c = useTheme().theme.colors;
  // Au moins un point fort reste visible, même quand les alertes s'accumulent.
  const strengths = signals.filter((s) => s.tone === 'strength');
  const max = size === 'phone' ? MAX_SIGNALS_PHONE : MAX_SIGNALS;
  const alerts = signals.filter((s) => s.tone === 'alert').slice(0, max - Math.min(1, strengths.length));
  const visible = [...alerts, ...strengths.slice(0, max - alerts.length)];
  return (
    <Tile
      detail="insights" title="À retenir" onOpen={onOpen} style={share(size)}
      summary={visible.map((s) => `${s.title}, ${s.body}`).join('. ') || 'Rien de marquant'}
    >
      {visible.length === 0 ? <Muted>Rien de marquant, ou pas encore assez de matchs suivis</Muted> : (
        <View style={styles.spread}>
          {visible.map((s) => {
            const color = s.tone === 'alert' ? c.negative.default : c.positive.default;
            return (
              <View key={s.title} style={styles.signal}>
                <Ionicons name={s.tone === 'alert' ? 'warning-outline' : 'trending-up-outline'} size={16} color={color} style={styles.signalIcon} />
                <View style={styles.flex}>
                  <Text variant="callout" weight="700" color={color}>{s.title}</Text>
                  <Muted>{s.body}</Muted>
                </View>
              </View>
            );
          })}
        </View>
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
    <View style={styles.halves}>
      {[0, 1].map((half) => (
        <View key={half} style={styles.flex}>
          <View style={[styles.quarters, { height, borderBottomColor: c.border.subtle }]}>
            {periods.slice(half * 4, half * 4 + 4).map((p, i) => (
              <View key={i} style={styles.quarter}>
                {[{ v: p.scored, color: us }, { v: p.conceded, color: them }].map((b, k) => (
                  <View key={k} style={styles.periodBar}>
                    <Text variant="caption" numeric style={styles.barValue}>{b.v}</Text>
                    <View style={[styles.periodFill, { height: (b.v / max) * (height - 18), backgroundColor: b.color }]} />
                  </View>
                ))}
              </View>
            ))}
          </View>
          <Muted style={styles.halfLabel}>{half === 0 ? '1re période' : '2e période'}</Muted>
        </View>
      ))}
    </View>
  );
}

function PeriodsTile({ data, size, onOpen }: TeamTileProps) {
  return (
    <Tile
      detail="periods" title="Quand" hint={<SidesLegend short />} onOpen={onOpen} style={share(size)}
      summary={`Buts par quart de mi-temps : ${data.periods.map((p) => `${p.scored} à ${p.conceded}`).join(', ')}`}
    >
      {data.trackedCount === 0 ? <Muted>Aucun match suivi en direct</Muted> : <PeriodsChart periods={data.periods} height={size === 'phone' ? 92 : 100} />}
    </Tile>
  );
}

function TypesTile({ goalsByType, size, onOpen }: TeamTileProps) {
  const { theme } = useTheme();
  const { us, them } = useSides();
  const max = Math.max(1, ...goalsByType.flatMap((g) => [g.scored, g.conceded]));
  const hasData = goalsByType.some((g) => g.scored + g.conceded > 0);
  return (
    <Tile
      detail="types" title="Comment" hint="pour / contre" onOpen={onOpen} style={share(size)}
      summary={goalsByType.map((g) => `${g.label} : ${g.scored} marqués, ${g.conceded} encaissés`).join('. ')}
    >
      {!hasData ? <Muted>Aucun type de but relevé</Muted> : (
        <View style={styles.spread}>
          {goalsByType.map((g) => (
            <View key={g.key} style={styles.line}>
              <Text variant="callout" numberOfLines={1} style={styles.typeLabel}>{GOAL_TYPE_LABELS[g.key]}</Text>
              <View style={styles.typeBars}>
                <View style={[styles.typeBar, { width: `${(g.scored / max) * 100}%`, backgroundColor: us }]} />
                <View style={[styles.typeBar, { width: `${(g.conceded / max) * 100}%`, backgroundColor: them }]} />
              </View>
              <Num w={22}>{g.scored}</Num>
              <Num w={22}>{g.conceded}</Num>
              <Num w={30} bold color={deltaColor(theme, g.scored - g.conceded)}>{signed(g.scored - g.conceded)}</Num>
            </View>
          ))}
        </View>
      )}
    </Tile>
  );
}

function Num({ w, bold, color, muted, children }: { w: number; bold?: boolean; color?: string; muted?: boolean; children: React.ReactNode }) {
  return muted
    ? <Text variant="caption" tone="secondary" numberOfLines={1} style={[styles.right, { width: w }]}>{children}</Text>
    : <Text variant="callout" weight={bold ? '700' : undefined} color={color} numeric numberOfLines={1} style={[styles.right, { width: w }]}>{children}</Text>;
}

function EfficiencyTile({ data, size, onOpen }: TeamTileProps) {
  const e = data.efficiency;
  return (
    <Tile
      detail="efficiency" title="Efficacité" hint="par match" onOpen={onOpen} style={share(size)}
      summary={`Cadrés convertis : ${percent(conversion(e.goals, e.shotsOnTarget))} pour nous, ${percent(conversion(e.opponentGoals, e.opponentShotsOnTarget))} pour l'adversaire`}
    >
      {data.trackedCount === 0
        ? <Muted>Aucun match suivi en direct</Muted>
        : <EfficiencyFunnel efficiency={e} matchCount={data.trackedCount} />}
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

function PlayersTile({ players, size, onOpen }: AnalyticsDashboardProps) {
  const { theme } = useTheme();
  const rows = keyPlayers(players);
  const rating = (p: PlayerStats) => (p.avgRating === null ? '—' : decimal(p.avgRating));
  return (
    <Tile
      detail="players" title="Joueurs clés" onOpen={onOpen} style={share(size)}
      summary={rows.map((p) => `${p.playerName} : ${p.goals} buts, ${p.assist} passes, note ${rating(p)}`).join('. ') || 'Aucune statistique'}
    >
      {rows.length === 0 ? <Muted>Aucune statistique de joueur</Muted> : (
        <View style={styles.spread}>
          <View style={styles.line}>
            <View style={styles.flex} />
            <Num w={30} muted>Buts</Num><Num w={24} muted>PD</Num><Num w={32} muted>+/-</Num><Num w={32} muted>Note</Num>
          </View>
          {rows.map((p) => (
            <View key={p.playerId} style={styles.line}>
              <Text variant="callout" numberOfLines={1} style={styles.flex}>{abbrevName(p.playerName)}</Text>
              <Num w={30}>{p.goals}</Num>
              <Num w={24}>{p.assist}</Num>
              <Num w={32} bold color={deltaColor(theme, p.plusMinusGoals)}>{signed(p.plusMinusGoals)}</Num>
              <Num w={32} bold color={p.avgRating === null ? undefined : dataColor(theme, p.avgRating, 5, 1.5)}>{rating(p)}</Num>
            </View>
          ))}
        </View>
      )}
    </Tile>
  );
}

function CombosTile({ combos, playerById, size, onOpen }: AnalyticsDashboardProps) {
  const { theme } = useTheme();
  const best = useMemo(() => comboPicks(combos), [combos]);
  const names = (x: ComboStats) => x.playerIds.map((id) => playerById.get(id)?.last_name ?? '?').join(', ');
  const picks = [
    { label: 'Meilleur trio', combo: best.trio },
    { label: 'Meilleur duo', combo: best.duo },
    { label: 'Duo à surveiller', combo: best.weakDuo },
  ].flatMap(({ label, combo }) => (combo ? [{ label, combo }] : []));
  return (
    <Tile
      detail="combos" title="Associations" hint={`${MIN_COMBO_SEC / 60} min et plus`} onOpen={onOpen} style={share(size)}
      summary={picks.map((p) => `${p.label} : ${names(p.combo)}, ${signed(p.combo.pmGoals)}`).join('. ') || 'Pas assez de temps partagé'}
    >
      {picks.length === 0 ? <Muted>Pas assez de temps partagé</Muted> : (
        <View style={styles.spread}>
          {picks.map(({ label, combo }) => (
            <View key={label} style={styles.line}>
              <View style={styles.flex}>
                <Text variant="callout" numberOfLines={1}>{names(combo)}</Text>
                <Muted>{label}, {fmtTime(combo.sharedTimeSec)}</Muted>
              </View>
              <Num w={34} bold color={deltaColor(theme, combo.pmGoals)}>{signed(combo.pmGoals)}</Num>
            </View>
          ))}
        </View>
      )}
    </Tile>
  );
}

/** Situations de match. `ring` : celles que la brique montre, le premier but reste dans la section. */
export const SCENARIOS: { label: string; ring?: string; pick: (s: TeamDashboard['scenarios']) => WinRecord }[] = [
  { label: '1er but pour nous', pick: (s) => s.first.us },
  { label: '1er but adverse', pick: (s) => s.first.them },
  { label: 'Devant à la pause', ring: 'Devant', pick: (s) => s.halfTime.lead },
  { label: 'À égalité à la pause', ring: 'Égalité', pick: (s) => s.halfTime.tie },
  { label: 'Menés à la pause', ring: 'Menés', pick: (s) => s.halfTime.trail },
];

function ScenariosTile({ data, size, onOpen }: TeamTileProps) {
  const { scenarios } = data;
  return (
    <Tile
      detail="scenarios" title="Scénario" hint={size === 'phone' ? 'V / matchs' : 'victoires / matchs'} onOpen={onOpen} style={size === 'phone' ? styles.grow : styles.share}
      summary={SCENARIOS.map(({ label, pick }) => `${label} : ${pick(scenarios).wins} victoires sur ${pick(scenarios).total}`).join('. ')}
    >
      {scenarios.known === 0
        ? <Muted>Aucun match dont tous les buts sont suivis</Muted>
        : <WinRings title="À la pause" rings={SCENARIOS.flatMap(({ ring, pick }) => (ring ? [{ label: ring, record: pick(scenarios) }] : []))} />}
    </Tile>
  );
}

const MAX_PITCH = 200;

function ShotZonesTile({ matchEvents, size, onOpen }: AnalyticsDashboardProps) {
  const sides = useSides();
  const [width, setWidth] = useState(0);
  const { ours, theirs } = useMemo(
    () => ({ ours: computeShotZones(matchEvents, false), theirs: computeShotZones(matchEvents, true) }),
    [matchEvents],
  );
  const pitch = Math.min(MAX_PITCH, (width - 10) / 2);
  const panels = [
    { title: 'Nos tirs', stats: ours, color: sides.us },
    { title: 'Concédés', stats: theirs, color: sides.them },
  ];
  const located = ours.located + theirs.located;
  return (
    <Tile
      detail="shots" title="Zones de tir" hint={size === 'phone' ? undefined : 'buts / tirs'} onOpen={onOpen} style={size === 'phone' ? styles.grow : styles.share}
      summary={located === 0 ? 'Aucun tir placé' : panels.map((p) => `${p.title}, ${p.stats.located} placés sur ${p.stats.total}`).join('. ')}
    >
      {located === 0 ? <Muted>Aucun tir placé sur le terrain</Muted> : (
        <View style={styles.spread} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width > 0 && (
            <View style={styles.pitches}>
              {panels.map((p) => (
                <View key={p.title} style={[styles.pitchColumn, { width: pitch }]}>
                  <Text variant="caption" weight="700">{p.title}</Text>
                  <ZonePitch stats={p.stats} color={p.color} width={pitch} label={p.title} />
                  {size !== 'phone' && <Muted>{p.stats.located} sur {p.stats.total} placés</Muted>}
                </View>
              ))}
            </View>
          )}
          {/* Sur téléphone, penalties et jets francs restent dans la section. */}
          {size !== 'phone' && (
          <View style={styles.spots}>
            <View style={styles.line}><View style={styles.flex} /><Num w={42} muted>Nous</Num><Num w={42} muted>Adv.</Num></View>
            {SPOT_KEYS.map((key) => (
              <View key={key} style={styles.line}>
                <Text variant="callout" numberOfLines={1} style={styles.flex}>{SPOT_LABELS[key]}</Text>
                <Num w={42} bold>{zoneRatio(ours.zones[key])}</Num>
                <Num w={42} bold>{zoneRatio(theirs.zones[key])}</Num>
              </View>
            ))}
          </View>
          )}
        </View>
      )}
    </Tile>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1 },
  right: { textAlign: 'right' },
  stack: { gap: 8 },
  wide: { flexGrow: 1, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  main: { flex: 3.2, minWidth: 0 },
  aside: { flex: 1, minWidth: 0 },
  share: { flex: 1 },
  spread: { flexGrow: 1, justifyContent: 'space-evenly', gap: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pillsPhone: { flexWrap: 'nowrap', justifyContent: 'space-between', gap: 6 },
  pill: { borderRadius: 6, paddingHorizontal: 9, paddingVertical: 4 },

  signal: { flexDirection: 'row', gap: 8 },
  signalIcon: { marginTop: 1 },

  halves: { flexDirection: 'row', gap: 12 },
  quarters: { flexDirection: 'row', gap: 6, borderBottomWidth: 1 },
  quarter: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 2 },
  periodBar: { flex: 1, maxWidth: 26, alignItems: 'center' },
  // Plus large que la barre : un nombre à deux chiffres ne passe pas à la ligne.
  barValue: { fontSize: 11, lineHeight: 14, width: 22, textAlign: 'center' },
  periodFill: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  halfLabel: { textAlign: 'center', paddingTop: 4 },

  typeLabel: { width: 74 },
  typeBars: { flex: 1, gap: 2 },
  typeBar: { height: 6, borderRadius: 2 },

  pitches: { flexDirection: 'row', justifyContent: 'space-between' },
  pitchColumn: { gap: 3 },
  spots: { gap: 2 },
});
