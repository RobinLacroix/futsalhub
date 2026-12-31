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
/** Tableau de bord tablette : le tableau se serre pour laisser la place au graphique. */
const DASHBOARD_TABLE_W = 284;
const DASHBOARD_CHART_MAX = 480;
const DASHBOARD_CHART_STACKED = 420;
const DASHBOARD_LABEL_W = 42;

interface ViewProps {
  profile: Profile;
  view: ProfileView;
  p: FMPalette;
  /** Grand graphique, percentiles sur les secteurs, tableau resserré. */
  dashboard?: boolean;
}

function Wedges({ profile: { rows, ranked }, view, width, p, dashboard }: ViewProps & { width: number }) {
  const n = rows.length;
  // Sur le tableau de bord, un libellé de deux mots passe sur deux lignes :
  // la marge fond et le graphique grandit d'autant. Le secteur le plus à
  // l'horizontale fixe le rayon : c'est son libellé qui touche le bord.
  const widest = Math.max(...rows.map((_, i) => Math.abs(Math.cos(midAngle(i, n)))));
  const R = dashboard ? (width / 2 - DASHBOARD_LABEL_W) / widest - 13 : width / 2 - 72;
  const cx = width / 2;
  const labelBelow = rows.some((_, i) => Math.sin(midAngle(i, n)) > 0.95);
  const height = 2 * R + (dashboard ? (labelBelow ? 62 : 44) : 60);
  const cy = dashboard ? R + 22 : height / 2;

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
        // La valeur est dans le tableau voisin : le secteur porte le rang.
        const badge = dashboard && r.percentile !== null ? String(r.percentile) : formatStat(r.value, r.axis.key, view);
        const words = dashboard ? r.axis.label.split(' ') : [r.axis.label];
        const lx = cx + (R + 13) * cos;
        const ly = cy + (R + 13) * Math.sin(a) + 4 - (words.length - 1) * (Math.sin(a) > 0.95 ? -1 : 6);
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
            {words.map((word, line) => (
              <SvgText
                key={word}
                x={lx}
                y={ly + line * 12}
                textAnchor={cos > 0.2 ? 'start' : cos < -0.2 ? 'end' : 'middle'}
                fontSize={11}
                fontWeight="700"
                fill={p.text2}
              >
                {word}
              </SvgText>
            ))}
          </G>
        );
      })}
    </Svg>
  );
}

function Strip({ row, p, width }: { row: ProfileRow; p: FMPalette; width: number }) {
  const x = (v: number) => 6 + v * (width - 12);
  return (
    <Svg width={width} height={16}>
      <Line x1={6} x2={width - 6} y1={8} y2={8} stroke={p.border} strokeWidth={1} />
      {row.marks.map((m, i) => (
        <Line key={i} x1={x(m)} x2={x(m)} y1={4} y2={12} stroke={p.text3} strokeOpacity={0.6} strokeWidth={1} />
      ))}
      <Circle cx={x(row.playerMark)} cy={8} r={4.5} fill={rowColor(row, p)} stroke={p.surface} strokeWidth={1.25} />
    </Svg>
  );
}

function Table({ profile: { rows, ranked }, view, p, dashboard }: ViewProps) {
  const value = [styles.value, dashboard && styles.valueTight];
  const median = [styles.median, dashboard && styles.medianTight];
  const row = [styles.row, dashboard && styles.rowTight];
  const stripW = dashboard ? 64 : STRIP_W;
  const strip = [styles.strip, { width: stripW }];
  const show = (v: number, key: ProfileRow['axis']['key']) => {
    const text = formatStat(v, key, view);
    return dashboard ? text.replace(' min', '′') : text;
  };
  return (
    <View>
      <View style={row}>
        <Text variant="caption" tone="tertiary" style={styles.flex}>{view === 'total' ? 'Total' : 'Par 20 min'}</Text>
        <Text variant="caption" tone="tertiary" style={value}>Valeur</Text>
        {ranked && (
          <>
            <Text variant="caption" tone="tertiary" style={styles.pct}>Perc.</Text>
            <Text variant="caption" tone="tertiary" style={strip}>Effectif</Text>
            <Text variant="caption" tone="tertiary" style={median}>Méd.</Text>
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
          <View style={row}>
            <Text variant="callout" style={styles.flex} numberOfLines={1}>
              {r.axis.label}
            </Text>
            <Text variant="callout" weight="700" numeric style={value} numberOfLines={1}>
              {show(r.value, r.axis.key)}
            </Text>
            {ranked && (
              <>
                <View style={styles.pct}>
                  <View style={[styles.badge, { borderColor: rowColor(r, p), backgroundColor: `${rowColor(r, p)}33` }]}>
                    <Text variant="caption" weight="700" numeric>{String(r.percentile)}</Text>
                  </View>
                </View>
                <View style={strip}><Strip row={r} p={p} width={stripW} /></View>
                <Text variant="caption" tone="secondary" numeric style={median} numberOfLines={1}>
                  {show(r.median ?? 0, r.axis.key)}
                </Text>
              </>
            )}
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

/** Ce que veulent dire les quatre couleurs, avec les seuils des anneaux. */
function TierLegend({ p }: { p: FMPalette }) {
  const items = [
    { tier: 'elite', label: '90 et plus' },
    { tier: 'good', label: '70 à 89' },
    { tier: 'mid', label: '30 à 69' },
    { tier: 'low', label: 'moins de 30' },
  ] as const;
  return (
    <View style={styles.legend}>
      <Text variant="caption" tone="tertiary">Percentile</Text>
      {items.map(({ tier, label }) => (
        <View key={tier} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: toneColor(tier, p) }]} />
          <Text variant="caption" tone="secondary">{label}</Text>
        </View>
      ))}
    </View>
  );
}

export function PlayerPerformanceProfile({ data, isGoalkeeper, dashboard = false }: {
  data: PerformanceData;
  isGoalkeeper: boolean;
  dashboard?: boolean;
}) {
  const { theme } = useTheme();
  const p = useMemo(() => fmPalette(theme.colors, theme.scheme), [theme]);
  const [view, setView] = useState<ProfileView>('total');
  const profile = useMemo(() => buildProfile(data, isGoalkeeper, view), [data, isGoalkeeper, view]);
  const [width, setWidth] = useState(0);
  const wide = width >= (dashboard ? DASHBOARD_TABLE_W + 340 : SIDE_BY_SIDE);
  const chartW = dashboard
    ? (wide ? Math.min(width - DASHBOARD_TABLE_W - 12, DASHBOARD_CHART_MAX) : Math.min(width, DASHBOARD_CHART_STACKED))
    : Math.min(wide ? width / 2 - 12 : width, 440);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={dashboard && styles.dashboard}>
      <View style={[styles.toggle, dashboard && styles.toggleTight, { backgroundColor: p.surface2 }]}>
        {PROFILE_VIEWS.map(({ key, label }) => {
          const active = view === key;
          return (
            <Pressable
              key={key}
              onPress={() => setView(key)}
              hitSlop={dashboard ? { top: 8, bottom: 8 } : undefined}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.toggleItem,
                dashboard && styles.toggleItemTight,
                { borderColor: active ? p.accent : 'transparent', backgroundColor: active ? p.surface : 'transparent' },
              ]}
            >
              <Text variant="callout" weight="600" tone={active ? 'primary' : 'secondary'}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {width > 0 && (
        <View style={wide ? [styles.wide, dashboard && styles.wideTight] : styles.stacked}>
          {/* Le SVG est muet pour un lecteur d'écran : ce résumé porte la donnée. */}
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Profil de performance. ${profileSummary(profile.rows, view)}`}
            style={styles.center}
          >
            <Wedges profile={profile} view={view} width={chartW} p={p} dashboard={dashboard} />
          </View>
          <View style={wide && styles.flex}>
            <Table profile={profile} view={view} p={p} dashboard={dashboard} />
          </View>
        </View>
      )}

      {dashboard && profile.ranked ? (
        <TierLegend p={p} />
      ) : (
        <Text variant="caption" tone="tertiary" style={styles.note}>{profile.note}</Text>
      )}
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

  dashboard: { flexGrow: 1, justifyContent: 'space-between' },
  wideTight: { gap: 12 },
  rowTight: { gap: 4 },
  valueTight: { width: 44 },
  medianTight: { width: 40 },
  toggleTight: { width: 200, padding: 3, marginBottom: 0 },
  toggleItemTight: { minHeight: 28 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },

  toggle: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 10, marginBottom: 12 },
  toggleItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1 },
});
