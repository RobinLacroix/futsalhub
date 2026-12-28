/**
 * Moitié de terrain pour placer un tir, ou pour afficher ceux d'un match.
 * Le but visé est en haut, vu par le tireur (voir `lib/shotLocation.ts`).
 */

import { useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import {
  PITCH_WIDTH_M,
  SPOT_LABELS,
  VIEW_DEPTH_M,
  locationToView,
  shotMarks,
  viewToLocation,
  type LocatedEvent,
  type ShotLocation,
  type ShotMark,
} from '../../lib/shotLocation';

const GOAL = '#10B981';
const ON_TARGET = '#3B82F6';
const OFF_TARGET = '#9CA3AF';

/**
 * Rayons en mètres, calés pour une soixantaine de tirs par équipe sur un
 * terrain de 150 pt de large (iPhone) : un but y fait 6 pt, un tir 5 pt.
 */
const GOAL_R = 0.42;
const SHOT_R = 0.32;
const RING = 0.13;

/** Tracé du terrain, en mètres, but visé en haut. À poser dans un `Svg`. */
export function PitchLines({
  line,
  background,
  goal,
  spots = true,
}: {
  line: string;
  background: string;
  goal: string;
  /** Points de penalty et des 10 m. */
  spots?: boolean;
}) {
  return (
    <>
      <Rect x={0} y={0} width={PITCH_WIDTH_M} height={VIEW_DEPTH_M} fill={background} />
      <G stroke={line} strokeWidth={0.12} fill="none">
        <Rect x={0.06} y={0.06} width={PITCH_WIDTH_M - 0.12} height={VIEW_DEPTH_M - 0.12} />
        <Path d="M 2.5 0 A 6 6 0 0 0 8.5 6 L 11.5 6 A 6 6 0 0 0 17.5 0" />
        <Line x1={0} y1={20} x2={PITCH_WIDTH_M} y2={20} />
        <Circle cx={10} cy={20} r={3} />
      </G>
      <Line x1={8.5} y1={0.2} x2={11.5} y2={0.2} stroke={goal} strokeWidth={0.45} />
      {spots && (
        <>
          <Circle cx={10} cy={6} r={0.18} fill={line} />
          <Circle cx={10} cy={10} r={0.18} fill={line} />
        </>
      )}
    </>
  );
}

export interface ShotPitchProps {
  width: number;
  opponent: boolean;
  marks?: ShotMark[];
  onPick?: (loc: ShotLocation) => void;
  lineColor?: string;
  backgroundColor?: string;
}

export function ShotPitch({
  width,
  opponent,
  marks = [],
  onPick,
  lineColor,
  backgroundColor,
}: ShotPitchProps) {
  const { theme } = useTheme();
  const line = lineColor ?? theme.colors.border.strong;
  const bg = backgroundColor ?? theme.colors.bg.sunken;
  const height = (width * VIEW_DEPTH_M) / PITCH_WIDTH_M;
  // Les buts en dernier : un tir voisin ne doit pas les recouvrir.
  const ordered = marks
    .filter((m) => m.spot !== 'ownHalf')
    .sort((a, b) => Number(a.kind === 'goal') - Number(b.kind === 'goal'));
  // Penalties et jets francs partent tous du même point : on les aligne côte à
  // côte, sinon un seul serait visible.
  const spotCount = { penalty: 0, freeKick: 0 };
  const shiftOf = (m: ShotMark) => {
    if (m.spot !== 'penalty' && m.spot !== 'freeKick') return 0;
    const n = spotCount[m.spot]++;
    return (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 2.4 * GOAL_R;
  };

  const drawing = (
    <View pointerEvents="none">
      <Svg width={width} height={height} viewBox={`0 0 ${PITCH_WIDTH_M} ${VIEW_DEPTH_M}`}>
        <PitchLines line={line} background={bg} goal={theme.colors.accent.default} />
        {ordered.map((m, i) => {
          const { u, v } = locationToView(m, opponent);
          const color = m.kind === 'goal' ? GOAL : m.kind === 'on' ? ON_TARGET : OFF_TARGET;
          const off = m.kind === 'off';
          const x = u * PITCH_WIDTH_M + shiftOf(m);
          const radius = m.kind === 'goal' ? GOAL_R : SHOT_R;
          return (
            <Circle
              key={i}
              // Un tir au bord reste entier dans le cadre.
              cx={Math.min(PITCH_WIDTH_M - 0.5, Math.max(0.5, x))}
              cy={Math.min(VIEW_DEPTH_M - 0.5, Math.max(0.5, v * VIEW_DEPTH_M))}
              r={off ? radius - RING / 2 : radius}
              fill={off ? bg : color}
              // Liseré de la couleur du terrain : deux points qui se touchent
              // restent distincts.
              stroke={off ? color : bg}
              strokeWidth={off ? RING : 0.08}
            />
          );
        })}
      </Svg>
    </View>
  );

  const frame = [styles.frame, { width, height }];
  if (!onPick) return <View style={frame}>{drawing}</View>;

  return (
    <Pressable
      style={frame}
      onPress={(e) =>
        onPick(
          viewToLocation(e.nativeEvent.locationX / width, e.nativeEvent.locationY / height, opponent)
        )
      }
      accessibilityRole="button"
      accessibilityLabel="Terrain, but visé en haut. Touchez l'endroit du tir"
    >
      {drawing}
    </Pressable>
  );
}

const KINDS: { kind: ShotMark['kind']; label: string; color: string; filled: boolean }[] = [
  { kind: 'goal', label: 'But', color: GOAL, filled: true },
  { kind: 'on', label: 'Cadré', color: ON_TARGET, filled: true },
  { kind: 'off', label: 'Non cadré', color: OFF_TARGET, filled: false },
];

export interface ShotMapProps {
  events: LocatedEvent[];
  ourTotal: number;
  opponentTotal: number;
  /** Largeur disponible pour les deux terrains côte à côte. */
  width: number;
  textColor?: string;
  lineColor?: string;
  backgroundColor?: string;
  /** La légende devient une rangée de filtres cumulables. */
  filterable?: boolean;
}

/** Nos tirs et les tirs concédés. Ne rend rien si aucun tir n'est localisé. */
export function ShotMap({
  events,
  ourTotal,
  opponentTotal,
  width,
  textColor,
  lineColor,
  backgroundColor,
  filterable = false,
}: ShotMapProps) {
  const { theme } = useTheme();
  // Aucun filtre = tous les tirs : un seul geste suffit pour isoler un type.
  const [kinds, setKinds] = useState<ShotMark['kind'][]>([]);
  const toggle = (kind: ShotMark['kind']) =>
    setKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  const text = textColor ?? theme.colors.text.secondary;
  const ours = shotMarks(events, false);
  const theirs = shotMarks(events, true);
  if (ours.length + theirs.length === 0) return null;

  const w = Math.min(280, (width - 12) / 2);
  return (
    <View style={styles.map}>
      <View style={styles.row}>
        {[
          { label: 'Nos tirs', marks: ours, total: ourTotal, opponent: false },
          { label: 'Tirs concédés', marks: theirs, total: opponentTotal, opponent: true },
        ].map((side) => {
          const shown = kinds.length ? side.marks.filter((m) => kinds.includes(m.kind)) : side.marks;
          const drawn = shown.filter((m) => m.spot !== 'ownHalf').length;
          const located = side.marks.filter((m) => m.spot !== 'ownHalf').length;
          const ownHalf = shown.length - drawn;
          return (
            <View key={side.label} style={styles.side}>
              <Text variant="caption" weight="700" color={text}>
                {side.label}
              </Text>
              <ShotPitch
                width={w}
                opponent={side.opponent}
                marks={shown}
                lineColor={lineColor}
                backgroundColor={backgroundColor}
              />
              <Text variant="caption" color={text}>
                {kinds.length
                  ? `${drawn} affiché${drawn > 1 ? 's' : ''} sur ${located}`
                  : `${located} localisé${located > 1 ? 's' : ''} sur ${Math.max(side.total, side.marks.length)}`}
              </Text>
              {ownHalf > 0 && (
                <Text variant="caption" color={text}>
                  {`${SPOT_LABELS.ownHalf} : ${ownHalf} tir${ownHalf > 1 ? 's' : ''}`}
                </Text>
              )}
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        {KINDS.map((l) => {
          const content = (
            <>
              <View
                style={[
                  styles.dot,
                  { borderColor: l.color },
                  l.filled && { backgroundColor: l.color },
                ]}
              />
              <Text variant="caption" color={text}>
                {l.label}
              </Text>
            </>
          );
          if (!filterable) {
            return (
              <View key={l.kind} style={styles.legendItem}>
                {content}
              </View>
            );
          }
          const on = kinds.includes(l.kind);
          return (
            <Pressable
              key={l.kind}
              onPress={() => toggle(l.kind)}
              hitSlop={4}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Filtrer : ${l.label}`}
              style={[
                styles.legendItem,
                styles.filter,
                {
                  borderColor: on ? theme.colors.accent.default : theme.colors.border.subtle,
                  backgroundColor: on ? theme.colors.accent.subtle : theme.colors.bg.surface,
                },
              ]}
            >
              {content}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 8, overflow: 'hidden', alignSelf: 'center' },
  map: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-around', gap: 12 },
  side: { alignItems: 'center', gap: 4 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  filter: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
});
