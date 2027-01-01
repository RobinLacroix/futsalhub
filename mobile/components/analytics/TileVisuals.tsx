/**
 * Visuels des briques Efficacité et Scénario du tableau de bord : on compare d'un
 * coup d'œil, le détail est derrière l'appui. Miroir de
 * app/webapp/manager/analytics/TileVisuals.tsx.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { Muted, decimal, percent, useSides } from './dashboardUi';
import { conversion, winTone, type TeamDashboard, type WinRecord } from './teamDashboard';

/** Au-delà de dix, la décimale n'apprend rien ici. */
const short = (v: number) => (v >= 10 ? String(Math.round(v)) : decimal(v));

/** Largeurs de l'entonnoir, en % de la plus grande étape. Chaque étape se resserre vers la suivante. */
const funnelPoints = (values: number[], max: number, side: 'us' | 'them') => values.map((v, i) => {
  const x = (value: number) => (side === 'us' ? 100 - (value / max) * 100 : (value / max) * 100);
  const base = side === 'us' ? 100 : 0;
  const [top, bottom] = [i * ROW, (i + 1) * ROW - GAP];
  return `${base},${top} ${x(v)},${top} ${x(values[i + 1] ?? v)},${bottom} ${base},${bottom}`;
});

const ROW = 20;
const GAP = 2;
/** De plus en plus soutenu à mesure qu'on approche du but. */
const STEP_OPACITY = [0.45, 0.7, 1];

/** Entonnoir en miroir, par match : tirs, cadrés, buts. Nous à gauche, l'adversaire à droite. */
export function EfficiencyFunnel({ efficiency: e, matchCount }: { efficiency: TeamDashboard['efficiency']; matchCount: number }) {
  const { us, them } = useSides();
  const steps = [
    { label: 'Tirs', ours: e.shots, theirs: e.opponentShots },
    { label: 'Cadrés', ours: e.shotsOnTarget, theirs: e.opponentShotsOnTarget },
    { label: 'Buts', ours: e.goals, theirs: e.opponentGoals },
  ];
  const max = Math.max(1, ...steps.flatMap((s) => [s.ours, s.theirs]));
  const half = (side: 'us' | 'them', color: string) => (
    <View style={styles.half}>
      <Svg width="100%" height="100%" viewBox={`0 0 100 ${steps.length * ROW}`} preserveAspectRatio="none">
        {funnelPoints(steps.map((s) => (side === 'us' ? s.ours : s.theirs)), max, side).map((points, i) => (
          <Polygon key={i} points={points} fill={color} opacity={STEP_OPACITY[i]} />
        ))}
      </Svg>
    </View>
  );
  const column = (cell: (s: (typeof steps)[number]) => React.ReactNode) => (
    <View>{steps.map((s) => <React.Fragment key={s.label}>{cell(s)}</React.Fragment>)}</View>
  );
  return (
    <View style={styles.funnel}>
      <View style={styles.rates}>
        <View>
          <Text weight="800" color={us} numeric style={styles.rate}>{percent(conversion(e.goals, e.shotsOnTarget))}</Text>
          <Text variant="caption" weight="600" color={us}>Nous</Text>
        </View>
        <Muted style={styles.rateLabel}>cadrés convertis</Muted>
        <View>
          <Text weight="800" color={them} numeric style={[styles.rate, styles.right]}>{percent(conversion(e.opponentGoals, e.opponentShotsOnTarget))}</Text>
          <Text variant="caption" weight="600" color={them} style={styles.right}>Adversaire</Text>
        </View>
      </View>
      <View style={styles.steps}>
        {column((s) => <Text variant="caption" weight="700" numeric style={styles.cell}>{matchCount === 1 ? s.ours : short(s.ours / matchCount)}</Text>)}
        {half('us', us)}
        {column((s) => <Muted style={[styles.cell, styles.center]}>{s.label}</Muted>)}
        {half('them', them)}
        {column((s) => <Text variant="caption" weight="700" numeric style={[styles.cell, styles.right]}>{matchCount === 1 ? s.theirs : short(s.theirs / matchCount)}</Text>)}
      </View>
    </View>
  );
}

const RADIUS = 20;
const LENGTH = 2 * Math.PI * RADIUS;

/** Un anneau par situation : la part de victoires, et le compte au centre. */
export function WinRings({ title, rings }: { title: string; rings: { label: string; record: WinRecord }[] }) {
  const c = useTheme().theme.colors;
  const color = { good: c.positive.default, mid: c.warning.default, bad: c.negative.default };
  return (
    <View style={styles.scenario}>
      <Muted>{title}</Muted>
      <View style={styles.rings}>
        {rings.map(({ label, record: r }) => (
          <View key={label} style={styles.ringColumn}>
            <View style={styles.ring}>
              <Svg width="100%" height="100%" viewBox="0 0 48 48">
                <Circle cx={24} cy={24} r={RADIUS} fill="none" stroke={c.bg.sunken} strokeWidth={6} />
                {r.wins > 0 && (
                  <Circle
                    cx={24} cy={24} r={RADIUS} fill="none" stroke={color[winTone(r)]} strokeWidth={6}
                    strokeDasharray={[(r.wins / r.total) * LENGTH, LENGTH]} transform="rotate(-90 24 24)"
                  />
                )}
              </Svg>
              <View style={styles.ringCenter}>
                <Text variant="callout" weight="800" tone={r.total === 0 ? 'tertiary' : 'primary'} numeric>
                  {r.total === 0 ? '—' : `${r.wins}/${r.total}`}
                </Text>
              </View>
            </View>
            <Text variant="caption" weight="600" numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  right: { textAlign: 'right' },

  funnel: { flexGrow: 1, justifyContent: 'space-evenly', gap: 8 },
  rates: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  rate: { fontSize: 24, lineHeight: 27 },
  rateLabel: { flexShrink: 1, textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 6 },
  cell: { height: ROW, lineHeight: ROW - GAP },
  half: { flex: 1, height: 3 * ROW },

  scenario: { flexGrow: 1, alignItems: 'center', justifyContent: 'space-evenly', gap: 4 },
  rings: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-evenly', gap: 8 },
  ringColumn: { flex: 1, maxWidth: 76, alignItems: 'center', gap: 3 },
  ring: { width: '100%', aspectRatio: 1 },
  ringCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
