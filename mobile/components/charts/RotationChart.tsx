/**
 * RotationChart : une ligne par joueur, une barre par passage sur le terrain.
 *
 * Téléphone : une période à la fois, sinon un passage de trois minutes serait
 * illisible. Tablette : les deux périodes côte à côte.
 *
 * Comme `MomentumChart`, le composant reçoit ses couleurs de l'écran hôte. La
 * durée d'un passage est une mesure, pas une note : une seule teinte.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { buildStints, type LineupEvent, type Stint } from '../../lib/matchRotations';

export interface RotationPlayer {
  id: string;
  name: string;
  number: number | null;
  isGoalkeeper: boolean;
}

export interface RotationChartProps {
  events: LineupEvent[];
  players: RotationPlayer[];
  /** Mi-temps affichée d'abord, sur téléphone. */
  initialHalf?: Half;
  /** Pendant la saisie : aucun changement enregistré veut dire aucun changement. */
  live?: boolean;
  barColor?: string;
  keeperColor?: string;
  gridColor?: string;
  trackColor?: string;
  textColor?: string;
  mutedColor?: string;
}

type Half = 1 | 2;

const NAME_W = 92;
const TOTAL_W = 62;
const ROW_H = 26;
const WIDE = 600;
const HALF_LABEL: Record<Half, string> = { 1: '1re mi-temps', 2: '2e mi-temps' };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const sum = (list: Stint[]) => list.reduce((t, x) => t + x.end - x.start, 0);

export function RotationChart({
  events,
  players,
  initialHalf = 1,
  live = false,
  barColor = '#3B82F6',
  keeperColor = '#6B7280',
  gridColor = 'rgba(255,255,255,0.12)',
  trackColor = 'rgba(255,255,255,0.04)',
  textColor = '#F9FAFB',
  mutedColor = '#9CA3AF',
}: RotationChartProps) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<Half>(initialHalf);

  const stints = useMemo(() => ({ 1: buildStints(events, 1), 2: buildStints(events, 2) }), [events]);
  const available = ([1, 2] as const).filter((h) => stints[h].size > 0);
  const wide = width >= WIDE;
  const current = available.includes(selected) ? selected : available[0];
  const shown = wide ? available : available.filter((h) => h === current);

  const rows = players
    .filter((p) => shown.some((h) => stints[h].has(p.id)))
    .sort((a, b) => Number(a.isGoalkeeper) - Number(b.isGoalkeeper) || (a.number ?? 999) - (b.number ?? 999));

  if (available.length === 0) return null;

  // Même échelle pour les deux périodes : les longueurs restent comparables.
  const duration = Math.max(
    ...available.flatMap((h) => [...stints[h].values()].flat().map((s) => s.end))
  );
  const gap = 10;
  const plotW = Math.max(0, (width - NAME_W - TOTAL_W - gap * (shown.length - 1)) / Math.max(1, shown.length));
  const x = (s: number) => (s / duration) * plotW;
  const ticks = Array.from({ length: Math.floor(duration / 600) + 1 }, (_, i) => i * 600);
  const goals = events.filter((e) => e.event_type === 'goal' || e.event_type === 'opponent_goal');
  const estimated = !live && !events.some((e) => e.event_type === 'substitution');

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <>
          {!wide && available.length > 1 && (
            <View style={styles.tabs}>
              {available.map((h) => (
                <Pressable
                  key={h}
                  onPress={() => setSelected(h)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: h === current }}
                  style={[styles.tab, { borderColor: h === current ? barColor : gridColor }]}
                >
                  <Text style={[styles.tabText, { color: h === current ? textColor : mutedColor }]}>
                    {HALF_LABEL[h]}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.header}>
            <View style={{ width: NAME_W }} />
            <View style={[styles.plots, { gap }]}>
              {shown.map((h) => (
                <Text key={h} style={[styles.headText, { width: plotW, color: mutedColor }]}>
                  {wide ? HALF_LABEL[h] : ''}
                </Text>
              ))}
            </View>
            <Text style={[styles.headText, { width: TOTAL_W, textAlign: 'right', color: mutedColor }]}>
              Total
            </Text>
          </View>

          <View>
            {/* Buts dessinés avant les barres : le trait passe derrière les durées. */}
            {shown.map((h, i) => (
              <View
                key={h}
                pointerEvents="none"
                style={[styles.overlay, { left: NAME_W + i * (plotW + gap), width: plotW }]}
              >
                {goals
                  .filter((g) => g.half === h)
                  .map((g, j) => (
                    <View
                      key={j}
                      style={[
                        styles.goal,
                        {
                          left: x(g.match_time_seconds) - 1,
                          backgroundColor: g.event_type === 'goal' ? '#10B981' : '#EF4444',
                        },
                      ]}
                    />
                  ))}
              </View>
            ))}

            {rows.map((p) => {
              const all = shown.flatMap((h) => stints[h].get(p.id) ?? []);
              const total = clock(sum(all));
              return (
                <View
                  key={p.id}
                  accessible
                  accessibilityLabel={`${p.name}, ${total}, ${all.length} passage${all.length > 1 ? 's' : ''}`}
                  style={styles.row}
                >
                  <Text numberOfLines={1} style={[styles.name, { color: textColor }]}>
                    <Text style={{ color: mutedColor }}>{p.number ?? '–'} </Text>
                    {p.name}
                  </Text>
                  <View style={[styles.plots, { gap }]}>
                    {shown.map((h) => (
                      <View key={h} style={[styles.track, { width: plotW, backgroundColor: trackColor }]}>
                        {(stints[h].get(p.id) ?? []).map((s) => {
                          const w = Math.max(2, x(s.end) - x(s.start) - 1);
                          return (
                            <View
                              key={s.start}
                              style={[
                                styles.bar,
                                { left: x(s.start), width: w, backgroundColor: p.isGoalkeeper ? keeperColor : barColor },
                              ]}
                            >
                              {w >= 30 && (
                                <Text numberOfLines={1} allowFontScaling={false} style={styles.barText}>
                                  {clock(s.end - s.start)}
                                </Text>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                  <Text style={[styles.total, { color: textColor }]}>
                    {total}
                    <Text style={{ color: mutedColor }}> ×{all.length}</Text>
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.axis, { marginLeft: NAME_W, gap }]}>
            {shown.map((h) => (
              <View key={h} style={{ width: plotW, height: 14 }}>
                {ticks.map((t) => (
                  <Text key={t} style={[styles.tick, { left: x(t), color: mutedColor }]}>
                    {t / 60}&apos;
                  </Text>
                ))}
              </View>
            ))}
          </View>

          <View style={styles.legend}>
            <View style={[styles.legendMark, { backgroundColor: '#10B981' }]} />
            <Text style={[styles.note, { color: mutedColor }]}>But marqué</Text>
            <View style={[styles.legendMark, { backgroundColor: '#EF4444' }]} />
            <Text style={[styles.note, { color: mutedColor }]}>But encaissé</Text>
            <Text style={[styles.note, { color: mutedColor }]}>×3 : nombre de passages</Text>
          </View>
          {estimated && (
            <Text style={[styles.note, styles.estimated, { color: mutedColor }]}>
              Changements estimés d&apos;après les actions saisies : les temps peuvent s&apos;écarter de plusieurs minutes de la colonne Min.
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  tab: { flex: 1, minHeight: 40, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 13, fontWeight: '600' },
  header: { flexDirection: 'row', marginBottom: 4 },
  headText: { fontSize: 11 },
  plots: { flexDirection: 'row' },
  row: { flexDirection: 'row', alignItems: 'center', height: ROW_H },
  name: { width: NAME_W, paddingRight: 6, fontSize: 12 },
  track: { height: ROW_H - 6, borderRadius: 3, overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  barText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  total: { width: TOTAL_W, textAlign: 'right', fontSize: 11, fontVariant: ['tabular-nums'] },
  overlay: { position: 'absolute', top: 0, bottom: 0 },
  goal: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  axis: { flexDirection: 'row', marginTop: 2 },
  tick: { position: 'absolute', fontSize: 10 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 },
  legendMark: { width: 2, height: 12 },
  note: { fontSize: 11 },
  estimated: { marginTop: 6 },
});
