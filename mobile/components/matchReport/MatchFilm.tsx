/**
 * Film du match : tirs, buts, pertes et cartons minute par minute, puis les relais de
 * chaque joueur sur la même échelle. Toucher un joueur isole ce qui s'est passé avec lui
 * sur le terrain ; toucher la frise lit l'action la plus proche.
 * Jumeau web : `app/webapp/tracker/match-report/[matchId]/MatchFilm.tsx`.
 */

import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { REPORT_GOAL_LABELS, minuteOf, type FilmGoal, type FilmMark, type MatchReport, type PlayerLine, type Side } from '../../lib/matchReport';
import { abbrevName } from '../analytics/playerStats';
import { useSides } from '../analytics/dashboardUi';
import { Muted, type LayoutSize } from '../dashboard/bricks';
import { Text } from '../ui';

const HEIGHT = 128;
/** Hauteur d'une ligne de scores, et écart sous lequel deux scores se touchent. */
const LINE = 13;
const LABEL_GAP = 34;
const TALL = 24;
const SHORT = 12;
const DOT = 14;
const SCORE_W = 36;
/** Un appui à plus de cette distance d'une action ne vise rien. */
const TOUCH_RANGE = 24;
const NAME_W = 116;
const KIND: Record<FilmMark['kind'], string> = { on: 'Tir cadré', off: 'Tir non cadré', loss: 'Perte', recovery: 'Récupération', yellow: 'Carton jaune', red: 'Carton rouge' };

export function MatchFilm({ report, size }: { report: MatchReport; size: LayoutSize }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [read, setRead] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const phone = size === 'phone';
  const nameById = new Map(report.players.map((p) => [p.id, abbrevName(p.name)]));
  const selected = report.players.find((p) => p.id === selectedId) ?? null;
  const x = (at: number) => (at / report.duration) * width;
  const dim = (onField: string[]) => (selected && !onField.includes(selected.id) ? 0.12 : 1);
  const colorOf = (side: Side) => (side === 'us' ? us : them);

  // Un score qui en chevaucherait un autre passe sur la première ligne libre ; la frise grandit s'il en faut plus de deux.
  const levels = new Map<string, number>();
  for (const side of ['us', 'them'] as const) {
    const ends: number[] = [];
    for (const g of report.goals.filter((o) => o.side === side)) {
      const free = ends.findIndex((end) => x(g.at) - end >= LABEL_GAP);
      const level = free < 0 ? ends.length : free;
      ends[level] = x(g.at);
      levels.set(g.id, level);
    }
  }
  const mid = HEIGHT / 2 + Math.max(0, ...[...levels.values()].map((l) => l - 1)) * LINE;
  const height = mid * 2;

  const describeGoal = (g: FilmGoal) => [
    `${minuteOf(g.at)} ${g.side === 'us' ? 'But' : 'But encaissé'}, ${g.score}`,
    g.scorerId && nameById.get(g.scorerId), g.assistId && `passe de ${nameById.get(g.assistId)}`, g.type && REPORT_GOAL_LABELS[g.type].toLowerCase(),
  ].filter(Boolean).join(', ');
  const describeMark = (m: FilmMark) => `${minuteOf(m.at)} ${KIND[m.kind]}${m.side === 'them' ? ' adverse' : ''}${m.playerId ? `, ${nameById.get(m.playerId) ?? ''}` : ''}`;
  const status = read ?? (selected
    ? `${abbrevName(selected.name)} sur le terrain : ${Math.round(selected.seconds / 60)} min, buts ${selected.goalsFor}-${selected.goalsAgainst}, tirs ${selected.shotsFor} à ${selected.shotsAgainst}.`
    : 'Touche un joueur pour isoler ses relais, ou la frise pour lire une action.');

  /** L'action la plus proche du doigt, du côté touché. Un but passe devant le tir qui l'accompagne. */
  const readAt = (px: number, py: number) => {
    const side: Side = py < mid ? 'us' : 'them';
    const near = [
      ...report.goals.filter((g) => g.side === side).map((g) => ({ gap: Math.abs(x(g.at) - px) - 4, text: describeGoal(g) })),
      ...report.marks.filter((m) => m.kind !== 'recovery' && (m.side === side || m.kind === 'loss')).map((m) => ({ gap: Math.abs(x(m.at) - px), text: describeMark(m) })),
    ].sort((a, b) => a.gap - b.gap)[0];
    haptics.select();
    setRead(near && near.gap <= TOUCH_RANGE ? near.text : null);
  };

  const figures = (p: PlayerLine) => (
    <>
      <Text variant="callout" numeric style={styles.min}>{Math.round(p.seconds / 60)}</Text>
      <Text variant="callout" numeric style={styles.goals}>{p.goalsFor}-{p.goalsAgainst}</Text>
      {!phone && <Text variant="callout" tone="secondary" numeric style={styles.shots}>{p.shotsFor}-{p.shotsAgainst}</Text>}
    </>
  );
  const track = (p: PlayerLine) => (
    <View style={[styles.track, phone ? undefined : styles.flex, { backgroundColor: c.bg.sunken }]}>
      {p.stints.map((s) => (
        <View key={s.start} style={[styles.stint, { left: x(s.start), width: Math.max(3, x(s.end) - x(s.start) - 1), backgroundColor: p.keeper ? c.neutralData : us, opacity: p.id === selectedId ? 1 : 0.6 }]} />
      ))}
    </View>
  );

  return (
    <View style={styles.stack}>
      <View style={styles.row}>
        {!phone && <View style={[styles.sides, { height }]}><Text variant="caption" weight="600">Nous</Text><Text variant="caption" weight="600">Adversaire</Text></View>}
        <Pressable
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => readAt(e.nativeEvent.locationX, e.nativeEvent.locationY)}
          accessibilityRole="image"
          accessibilityLabel={`Frise du match. ${report.goals.map(describeGoal).join('. ')}`}
          style={[styles.flex, { height }]}
        >
          {/* Les marques ne captent pas l'appui : la position reste celle de la frise. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={[styles.axis, { top: mid, backgroundColor: c.border.strong }]} />
            <View style={[styles.half, { left: x(report.halfTime), backgroundColor: c.border.strong }]} />
            {report.marks.map((m) => {
              if (m.kind === 'recovery') return null;
              if (m.kind === 'on' || m.kind === 'off') {
                const h = m.kind === 'on' ? TALL : SHORT;
                return <View key={m.id} style={[styles.shot, { left: x(m.at) - 1.5, height: h, top: m.side === 'us' ? mid - 3 - h : mid + 4, backgroundColor: colorOf(m.side), opacity: dim(m.onField) }]} />;
              }
              return (
                <View key={m.id} style={[styles.mark, { top: mid - 6, left: x(m.at) - 6, backgroundColor: c.bg.surface, opacity: dim(m.onField) }]}>
                  {m.kind === 'loss'
                    ? <Text weight="800" maxFontSizeMultiplier={1} style={styles.cross}>×</Text>
                    : <View style={[styles.card, { backgroundColor: m.kind === 'yellow' ? c.warning.default : c.negative.default }]} />}
                </View>
              );
            })}
            {report.goals.map((g) => {
              const y = g.side === 'us' ? mid - 3 - TALL - 4 : mid + 4 + TALL + 4;
              const shift = (levels.get(g.id) ?? 0) * LINE;
              return (
                <View key={g.id} style={[StyleSheet.absoluteFill, { opacity: dim(g.onField) }]}>
                  <View style={[styles.goal, { left: x(g.at) - DOT / 2, top: y - DOT / 2, backgroundColor: colorOf(g.side), borderColor: c.bg.surface }]} />
                  <Text variant="caption" weight="700" numeric maxFontSizeMultiplier={1} style={[styles.score, { left: x(g.at) - SCORE_W / 2, top: g.side === 'us' ? y - 22 - shift : y + 7 + shift }]}>{g.score}</Text>
                </View>
              );
            })}
          </View>
        </Pressable>
        {!phone && <View style={styles.figures} />}
      </View>

      <View style={styles.row}>
        {!phone && <View style={styles.name} />}
        <View style={[styles.flex, styles.row]}>
          <View style={{ flex: report.halfTime }}><Muted style={styles.center}>1re période</Muted></View>
          <View style={{ flex: report.duration - report.halfTime }}><Muted style={styles.center}>2e période</Muted></View>
        </View>
        {!phone && <View style={[styles.row, styles.figures]}><Muted style={styles.min}>Min</Muted><Muted style={styles.goals}>B+/B-</Muted><Muted style={styles.shots}>Tirs</Muted></View>}
      </View>
      <Muted style={styles.status}>{status}</Muted>
      {phone && <View style={styles.row}><View style={styles.flex} /><Muted style={styles.min}>Min</Muted><Muted style={styles.goals}>B+/B-</Muted></View>}

      <View>
        {report.players.map((p) => {
          const active = p.id === selectedId;
          const name = <Text variant="callout" weight={active ? '700' : undefined} numberOfLines={1} style={phone ? styles.flex : styles.name}>{abbrevName(p.name)}</Text>;
          return (
            <Pressable
              key={p.id}
              onPress={() => { haptics.select(); setRead(null); setSelectedId(active ? null : p.id); }}
              accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={`${p.name}, ${Math.round(p.seconds / 60)} minutes, buts ${p.goalsFor} à ${p.goalsAgainst}`}
              style={[phone ? styles.playerPhone : styles.player, { opacity: selected && !active ? 0.4 : 1 }]}
            >
              {phone ? <><View style={styles.row}>{name}{figures(p)}</View>{track(p)}</> : <>{name}{track(p)}<View style={[styles.row, styles.figures]}>{figures(p)}</View></>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function FilmLegend() {
  const { us, them } = useSides();
  const bars = (h: number) => [us, them].map((color) => <View key={color} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: color }} />);
  return (
    <View style={styles.legend}>
      <View style={styles.legendItem}>{bars(12)}<Muted>Cadré</Muted></View>
      <View style={styles.legendItem}>{bars(6)}<Muted>Non cadré</Muted></View>
      <View style={styles.legendItem}>{[us, them].map((color) => <View key={color} style={[styles.legendDot, { backgroundColor: color }]} />)}<Muted>But</Muted></View>
      <View style={styles.legendItem}><Text variant="caption" weight="800">×</Text><Muted>Perte</Muted></View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { textAlign: 'center' },
  sides: { width: NAME_W, justifyContent: 'space-around' },
  name: { width: NAME_W, paddingRight: 8 },
  figures: { width: 126 },
  min: { width: 32, textAlign: 'right' },
  goals: { width: 46, textAlign: 'right' },
  shots: { width: 48, textAlign: 'right' },
  status: { minHeight: 18 },
  axis: { position: 'absolute', left: 0, right: 0, height: 1 },
  half: { position: 'absolute', top: 0, bottom: 0, width: 1 },
  shot: { position: 'absolute', width: 3, borderRadius: 1 },
  mark: { position: 'absolute', width: 12, height: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 2 },
  cross: { fontSize: 13, lineHeight: 13 },
  card: { width: 8, height: 10, borderRadius: 1 },
  goal: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2 },
  score: { position: 'absolute', width: SCORE_W, textAlign: 'center', lineHeight: 14 },
  player: { flexDirection: 'row', alignItems: 'center', minHeight: 25 },
  playerPhone: { minHeight: 44, justifyContent: 'center', gap: 3 },
  track: { height: 12, borderRadius: 2, overflow: 'hidden' },
  stint: { position: 'absolute', top: 0, bottom: 0, borderRadius: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
});
