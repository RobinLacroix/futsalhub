/**
 * Profil de performance : graphique en secteurs et tableau de percentiles.
 *
 * Remplace le radar : chaque statistique se lit seule (longueur, palier de
 * couleur, chiffre), alors que la forme d'un radar dépend de l'ordre des axes.
 * Calculs et géométrie dans `lib/performanceProfile.ts`, commun au web.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { fmPalette, type FMPalette } from './fmPalette';
import {
  PROFILE_VIEWS,
  TIER_RINGS,
  buildProfile,
  formatStat,
  groupArcs,
  midAngle,
  profileSummary,
  radiusOf,
  wedgePath,
  type PerformanceData,
  type Profile,
  type ProfileRow,
  type ProfileView,
  type RowTone,
} from '../../lib/performanceProfile';

const toneColor = (tone: RowTone, p: FMPalette) => {
  const blue = p.series[4] ?? p.accent;
  const colors: Record<RowTone, string> = {
    low: p.negative,
    mid: p.warning,
    good: p.positive,
    elite: blue,
    Finition: blue,
    But: blue,
    Création: p.series[5] ?? p.accent,
    Ballon: p.positive,
    Impact: p.warning,
  };
  return colors[tone];
};

const rowColor = (row: ProfileRow, p: FMPalette) => toneColor(row.tone, p);

/** Largeur à partir de laquelle graphique et tableau tiennent côte à côte. */
const SIDE_BY_SIDE = 680;
const STRIP_W = 76;

interface ViewProps {
  profile: Profile;
  view: ProfileView;
  p: FMPalette;
}

function Wedges({ profile: { rows, ranked }, view, width, p }: ViewProps & { width: number }) {
  const n = rows.length;
  const R = width / 2 - 72;
  const cx = width / 2;
  const height = 2 * R + 60;
  const cy = height / 2;

  return (
    <Svg width={width} height={height}>
      {rows.map((r, i) => (
        <Path key={r.axis.key} d={wedgePath(cx, cy, R, i, n, 100)} fill={p.surface2} />
      ))}
      {rows.map((r, i) => (
        <Path
          key={r.axis.key}
          d={wedgePath(cx, cy, R, i, n, r.score)}
          fill={rowColor(r, p)}
          fillOpacity={0.32}
          stroke={rowColor(r, p)}
          strokeWidth={1.75}
          strokeLinejoin="round"
        />
      ))}
      {ranked &&
        TIER_RINGS.map(({ tier, from }) => (
          <Circle
            key={tier}
            cx={cx}
            cy={cy}
            r={radiusOf(from, R)}
            fill="none"
            stroke={toneColor(tier, p)}
            strokeWidth={1.25}
            strokeDasharray="1.5 4"
          />
        ))}
      {groupArcs(cx, cy, R + 6, rows.map((r) => r.axis)).map((d) => (
        <Path key={d} d={d} fill="none" stroke={p.text3} strokeWidth={1.5} />
      ))}
      {rows.map((r, i) => {
        const a = midAngle(i, n);
        const cos = Math.cos(a);
        const badge = formatStat(r.value, r.axis.key, view);
        const bw = badge.length * 6.5 + 10;
        const bx = cx + R * 0.76 * cos;
        const by = cy + R * 0.76 * Math.sin(a);
        return (
          <G key={r.axis.key}>
            <Rect
              x={bx - bw / 2}
              y={by - 8.5}
              width={bw}
              height={17}
              rx={4}
              fill={p.surface}
              stroke={rowColor(r, p)}
              strokeWidth={1.25}
            />
            <SvgText x={bx} y={by + 4} textAnchor="middle" fontSize={11} fontWeight="700" fill={p.text1}>
              {badge}
            </SvgText>
            <SvgText
              x={cx + (R + 13) * cos}
              y={cy + (R + 13) * Math.sin(a) + 4}
              textAnchor={cos > 0.2 ? 'start' : cos < -0.2 ? 'end' : 'middle'}
              fontSize={11}
              fontWeight="700"
              fill={p.text2}
            >
              {r.axis.label}
            </SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

function Strip({ row, p }: { row: ProfileRow; p: FMPalette }) {
  const x = (v: number) => 6 + v * (STRIP_W - 12);
  return (
    <Svg width={STRIP_W} height={16}>
      <Line x1={6} x2={STRIP_W - 6} y1={8} y2={8} stroke={p.border} strokeWidth={1} />
      {row.marks.map((m, i) => (
        <Line key={i} x1={x(m)} x2={x(m)} y1={4} y2={12} stroke={p.text3} strokeOpacity={0.6} strokeWidth={1} />
      ))}
      <Circle cx={x(row.playerMark)} cy={8} r={4.5} fill={rowColor(row, p)} stroke={p.surface} strokeWidth={1.25} />
    </Svg>
  );
}

function Table({ profile: { rows, ranked }, view, p }: ViewProps) {
  return (
    <View>
      <View style={styles.row}>
        <Text variant="caption" tone="tertiary" style={styles.flex}>{view === 'total' ? 'Total' : 'Par 20 min'}</Text>
        <Text variant="caption" tone="tertiary" style={styles.value}>Valeur</Text>
        {ranked && (
          <>
            <Text variant="caption" tone="tertiary" style={styles.pct}>Perc.</Text>
            <Text variant="caption" tone="tertiary" style={styles.strip}>Effectif</Text>
            <Text variant="caption" tone="tertiary" style={styles.median}>Méd.</Text>
          </>
        )}
      </View>
      {rows.map((r, i) => (
        <React.Fragment key={r.axis.key}>
          {r.axis.group !== rows[i - 1]?.axis.group && (
            <View style={[styles.group, { borderTopColor: p.divider }]}>
              <Text variant="caption" tone="tertiary" weight="700">{r.axis.group}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text variant="callout" style={styles.flex} numberOfLines={1}>
              {r.axis.label}
            </Text>
            <Text variant="callout" weight="700" numeric style={styles.value} numberOfLines={1}>
              {formatStat(r.value, r.axis.key, view)}
            </Text>
            {ranked && (
              <>
                <View style={styles.pct}>
                  <View style={[styles.badge, { borderColor: rowColor(r, p), backgroundColor: `${rowColor(r, p)}33` }]}>
                    <Text variant="caption" weight="700" numeric>{String(r.percentile)}</Text>
                  </View>
                </View>
                <View style={styles.strip}><Strip row={r} p={p} /></View>
                <Text variant="caption" tone="secondary" numeric style={styles.median} numberOfLines={1}>
                  {formatStat(r.median ?? 0, r.axis.key, view)}
                </Text>
              </>
            )}
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

export function PlayerPerformanceProfile({ data, isGoalkeeper }: { data: PerformanceData; isGoalkeeper: boolean }) {
  const { theme } = useTheme();
  const p = useMemo(() => fmPalette(theme.colors, theme.scheme), [theme]);
  const [view, setView] = useState<ProfileView>('total');
  const profile = useMemo(() => buildProfile(data, isGoalkeeper, view), [data, isGoalkeeper, view]);
  const [width, setWidth] = useState(0);
  const wide = width >= SIDE_BY_SIDE;
  const chartW = Math.min(wide ? width / 2 - 12 : width, 440);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.toggle, { backgroundColor: p.surface2 }]}>
        {PROFILE_VIEWS.map(({ key, label }) => {
          const active = view === key;
          return (
            <Pressable
              key={key}
              onPress={() => setView(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.toggleItem,
                { borderColor: active ? p.accent : 'transparent', backgroundColor: active ? p.surface : 'transparent' },
              ]}
            >
              <Text variant="callout" weight="600" tone={active ? 'primary' : 'secondary'}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {width > 0 && (
        <View style={wide ? styles.wide : styles.stacked}>
          {/* Le SVG est muet pour un lecteur d'écran : ce résumé porte la donnée. */}
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Profil de performance. ${profileSummary(profile.rows, view)}`}
            style={styles.center}
          >
            <Wedges profile={profile} view={view} width={chartW} p={p} />
          </View>
          <View style={wide && styles.flex}>
            <Table profile={profile} view={view} p={p} />
          </View>
        </View>
      )}

      <Text variant="caption" tone="tertiary" style={styles.note}>{profile.note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignSelf: 'center' },
  wide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  stacked: { gap: 8 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, marginTop: 2 },
  value: { width: 64, textAlign: 'right' },
  pct: { width: 36, alignItems: 'center', textAlign: 'center' },
  badge: { minWidth: 30, alignItems: 'center', borderRadius: 4, borderWidth: 1.25, paddingHorizontal: 4 },
  strip: { width: STRIP_W, textAlign: 'center' },
  median: { width: 52, textAlign: 'right' },

  note: { marginTop: 10 },

  toggle: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 10, marginBottom: 12 },
  toggleItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1 },
});
