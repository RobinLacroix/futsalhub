/**
 * PlayerScatter — nuage de points, un point par joueur, axes au choix. Miroir de
 * app/webapp/manager/analytics/PlayerScatter.tsx.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { useIsTablet } from '../../hooks/useIsTablet';
import { haptics } from '../../lib/design/haptics';
import { Button, Card, EmptyState, Sheet, Text } from '../ui';
import type { PlayerStats } from './playerStats';
import {
  AXES,
  LABEL_SIZE,
  PRESETS,
  axisLabel,
  dotRadius,
  fmtAxis,
  layoutScatter,
  scatterSummary,
  type AxisKey,
} from './scatter';
import { PlayerLink } from '../players/PlayerLink';

/** Distance maximale, en points, entre le doigt et le joueur visé. */
const TOUCH_RADIUS = 32;

/** `rows` : joueurs de champ seulement, le filtre des gardiens est à l'appelant. */
export function PlayerScatter({ rows }: { rows: PlayerStats[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const height = useIsTablet() ? 420 : 320;
  const [x, setX] = useState<AxisKey>(PRESETS[0].x);
  const [y, setY] = useState<AxisKey>(PRESETS[0].y);
  const [normalized, setNormalized] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picking, setPicking] = useState<'x' | 'y'>('y');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [width, setWidth] = useState(0);

  const layout = useMemo(
    () => (width > 0 ? layoutScatter(rows, x, y, normalized, width, height, selectedId) : null),
    [rows, x, y, normalized, width, height, selectedId],
  );
  const selected = layout?.points.find((p) => p.players.some((q) => q.id === selectedId));

  // Des points voisins sont plus petits que le doigt : on prend le plus proche.
  const selectAt = (px: number, py: number) => {
    if (!layout) return;
    const [nearest] = layout.points
      .map((p) => ({ p, d: Math.hypot(p.cx - px, p.cy - py) }))
      .sort((a, b) => a.d - b.d);
    haptics.select();
    setSelectedId(nearest.d > TOUCH_RADIUS || nearest.p === selected ? null : nearest.p.players[0].id);
  };

  const openPicker = (axis: 'x' | 'y') => {
    setPicking(axis);
    setSheetOpen(true);
  };

  return (
    <Card variant="raised" padding="md" style={{ gap: theme.space.md }}>
      <View style={[styles.wrap, { gap: theme.space.sm }]}>
        {PRESETS.map((p) => (
          <Button
            key={p.label}
            label={p.label}
            size="sm"
            variant={p.x === x && p.y === y ? 'primary' : 'secondary'}
            onPress={() => {
              haptics.select();
              setX(p.x);
              setY(p.y);
            }}
          />
        ))}
      </View>
      <View style={[styles.wrap, { gap: theme.space.sm }]}>
        <Button
          label={`↑ ${axisLabel(y, normalized)}`}
          size="sm"
          variant="secondary"
          icon="chevron-down"
          onPress={() => openPicker('y')}
          accessibilityHint="Choisir la statistique de l'axe vertical"
        />
        <Button
          label={`→ ${axisLabel(x, normalized)}`}
          size="sm"
          variant="secondary"
          icon="chevron-down"
          onPress={() => openPicker('x')}
          accessibilityHint="Choisir la statistique de l'axe horizontal"
        />
        <Button
          label={normalized ? 'Par 20 min' : 'Totaux'}
          size="sm"
          variant={normalized ? 'primary' : 'secondary'}
          icon="timer-outline"
          onPress={() => {
            haptics.select();
            setNormalized((v) => !v);
          }}
          accessibilityHint="Basculer entre totaux bruts et valeurs ramenées à 20 minutes de jeu"
        />
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && !layout ? (
          <EmptyState
            icon="stats-chart-outline"
            title="Aucun joueur à placer"
            description="Aucun joueur de champ n'a de valeur sur ces deux axes."
            compact
          />
        ) : null}
        {layout ? (
          <Pressable
            onPress={(e) => selectAt(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            accessibilityRole="image"
            accessibilityLabel={scatterSummary(layout.points, x, y, normalized)}
          >
            <Svg width={width} height={height} pointerEvents="none">
              <Path
                d={`M ${layout.plot.left} ${layout.plot.top} V ${layout.plot.bottom} H ${layout.plot.right}`}
                fill="none"
                stroke={c.border.strong}
                strokeWidth={1}
              />
              <Path
                d={`M ${layout.mean.cx} ${layout.plot.top} V ${layout.plot.bottom} M ${layout.plot.left} ${layout.mean.cy} H ${layout.plot.right}`}
                fill="none"
                stroke={c.text.tertiary}
                strokeWidth={1}
                strokeDasharray="4 4"
                strokeOpacity={0.7}
              />
              {layout.ticks.y.map((t) => (
                <SvgText key={`y${t.at}`} x={layout.plot.left - 6} y={t.at + 4} textAnchor="end" fontSize={LABEL_SIZE} fill={c.text.tertiary}>
                  {t.text}
                </SvgText>
              ))}
              {layout.ticks.x.map((t) => (
                <SvgText key={`x${t.at}`} x={t.at} y={layout.plot.bottom + 15} textAnchor="middle" fontSize={LABEL_SIZE} fill={c.text.tertiary}>
                  {t.text}
                </SvgText>
              ))}
              {layout.points.map((p) => {
                const active = p === selected;
                return (
                  <G key={p.players[0].id}>
                    <Circle
                      cx={p.cx}
                      cy={p.cy}
                      r={dotRadius(p) + (active ? 2 : 0)}
                      fill={active ? c.warning.default : c.chartSeries[4]}
                      stroke={c.bg.surface}
                      strokeWidth={1.5}
                    />
                    {p.label ? (
                      <SvgText
                        x={p.label.x}
                        y={p.label.y}
                        textAnchor={p.label.anchor}
                        fontSize={LABEL_SIZE}
                        fontWeight={active ? '700' : '500'}
                        fill={active ? c.text.primary : c.text.secondary}
                      >
                        {p.label.text}
                      </SvgText>
                    ) : null}
                  </G>
                );
              })}
            </Svg>
          </Pressable>
        ) : null}
      </View>

      {selected ? (
        <View style={{ gap: 4, padding: theme.space.md, borderRadius: theme.radius.sm, backgroundColor: c.bg.sunken }}>
          {selected.players.map((p) => (
            <View key={p.id}>
              <PlayerLink playerId={p.id} name={p.name} style={styles.nameLink}>
                <Text variant="callout" weight="700" style={{ textDecorationLine: 'underline' }}>
                  {p.name}
                </Text>
              </PlayerLink>
              <Text variant="callout">
                {`${axisLabel(y, normalized)} : ${fmtAxis(p.y, y, normalized)} · ${axisLabel(x, normalized)} : ${fmtAxis(p.x, x, normalized)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {layout ? (
        <Text variant="caption" tone="tertiary">
          {`Pointillés : moyenne (${axisLabel(y, normalized)} ${fmtAxis(layout.mean.y, y, normalized, true)}, ${axisLabel(x, normalized)} ${fmtAxis(layout.mean.x, x, normalized, true)}). Touche un point pour voir ses valeurs. Gardiens exclus.`}
          {layout.hidden > 0
            ? ` ${layout.hidden} joueur${layout.hidden > 1 ? 's' : ''} non placé${layout.hidden > 1 ? 's' : ''}, faute de données suffisantes.`
            : ''}
        </Text>
      ) : null}

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={picking === 'y' ? 'Axe vertical' : 'Axe horizontal'}
      >
        {AXES.map((a) => {
          const active = a.key === (picking === 'y' ? y : x);
          return (
            <Card
              key={a.key}
              variant={active ? 'accent' : 'flat'}
              padding="sm"
              onPress={() => {
                haptics.select();
                (picking === 'y' ? setY : setX)(a.key);
                setSheetOpen(false);
              }}
              accessibilityLabel={a.label}
              style={styles.option}
            >
              <Text variant="body" tone={active ? 'accent' : 'primary'} style={{ flex: 1 }}>
                {a.label}
              </Text>
              {active ? <Ionicons name="checkmark" size={18} color={c.accent.default} /> : null}
            </Card>
          );
        })}
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  nameLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center' },
});
