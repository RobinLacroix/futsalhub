/** Briques de séance de l'Effectif : présence, assiduité, thèmes. Chacune ouvre son détail. */

import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line as SvgLine, Path } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import type { Player } from '../../types';
import { Brick, Muted, ShareBar, type LayoutSize } from '../dashboard/bricks';
import { PlayerLink } from '../players/PlayerLink';
import { Sheet, Text } from '../ui';
import type { SessionPoint, SquadSessions } from './sessionStats';
import type { LoadState } from './useSquadExtras';

type Detail = 'presence' | 'assiduite' | 'themes';
const TITLES: Record<Detail, string> = { presence: 'Présence en séance', assiduite: 'Assiduité', themes: 'Thèmes travaillés' };
const MAX_THEMES = 5;

export function SquadSessionTiles({ sessions, players, state, size }: { sessions: SquadSessions; players: Player[]; state: LoadState; size: LayoutSize }) {
  const c = useTheme().theme.colors;
  const [detail, setDetail] = useState<Detail | null>(null);
  const { history, average, themes, byPlayer } = sessions;

  const rated = players
    .flatMap((player) => {
      const pct = byPlayer.get(player.id)?.attendance ?? null;
      return pct === null ? [] : [{ player, pct }];
    })
    .sort((a, b) => b.pct - a.pct);
  const groups = [
    { key: 'pillars', label: 'Piliers', range: '80 % et plus', color: c.positive.default, list: rated.filter((r) => r.pct >= 80) },
    { key: 'irregular', label: 'Irréguliers', range: '60 à 79 %', color: c.warning.default, list: rated.filter((r) => r.pct >= 60 && r.pct < 80) },
    { key: 'absent', label: 'Souvent absents', range: 'moins de 60 %', color: c.negative.default, list: rated.filter((r) => r.pct < 60) },
  ];
  const empty = (text: string) => <Muted>{state === 'loading' ? 'Chargement…' : state === 'error' ? 'Séances indisponibles, tire la liste pour recharger.' : text}</Muted>;
  const share = size === 'medium' && styles.share;
  const averageText = average === null ? '' : average.toFixed(1).replace('.', ',');

  const themeBars = (list: typeof themes) => list.map((t) => (
    <View key={t.label} style={styles.theme}>
      <View style={styles.row}>
        <Text variant="callout" numberOfLines={1} style={styles.flex}>{t.label}</Text>
        <Text variant="callout" weight="700" numeric>{t.count}</Text>
      </View>
      <View style={[styles.themeBar, { width: `${(t.count / themes[0].count) * 100}%`, backgroundColor: c.chartSeries[0] }]} />
    </View>
  ));

  return (
    <View style={[styles.tiles, size === 'medium' && styles.tilesRow]}>
      <Brick title={TITLES.presence} hint={size === 'medium' ? undefined : 'saison'} onPress={() => setDetail('presence')} style={share} summary={average === null ? 'Aucune séance' : `${averageText} présents par séance`}>
        {average === null ? empty('Aucune séance avec présences') : (
          <>
            <View style={styles.baseline}><Text variant="title" numeric>{averageText}</Text><Muted>présents par séance</Muted></View>
            <AttendanceSpark points={history} average={average} />
          </>
        )}
      </Brick>

      <Brick title={TITLES.assiduite} hint={rated.length > 0 && size !== 'medium' ? `${rated.length} joueur${rated.length > 1 ? 's' : ''}` : undefined} onPress={() => setDetail('assiduite')} style={share} summary={groups.map((g) => `${g.label} ${g.list.length}`).join(', ')}>
        {rated.length === 0 ? empty('Aucune présence saisie') : (
          <>
            <ShareBar parts={groups.map((g) => ({ key: g.key, value: g.list.length, color: g.color }))} />
            {groups.map((g) => (
              <View key={g.key} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: g.color }]} />
                <Text variant="callout">{g.label}</Text>
                <Muted numberOfLines={1} style={styles.flex}>{size === 'medium' ? '' : g.range}</Muted>
                <Text variant="callout" weight="700" numeric>{g.list.length}</Text>
              </View>
            ))}
          </>
        )}
      </Brick>

      <Brick title={TITLES.themes} hint={themes.length > MAX_THEMES ? `${MAX_THEMES} sur ${themes.length}` : undefined} onPress={() => setDetail('themes')} style={share} summary={themes.slice(0, MAX_THEMES).map((t) => `${t.label} ${t.count}`).join(', ') || 'Aucun thème'}>
        {themes.length === 0 ? empty('Aucun thème renseigné') : themeBars(themes.slice(0, MAX_THEMES))}
      </Brick>

      <Sheet visible={detail !== null} onClose={() => setDetail(null)} title={detail ? TITLES[detail] : undefined} subtitle={detail === 'presence' ? 'Joueurs présents à chaque séance, invités compris' : undefined}>
        {detail === 'presence' && (history.length === 0 ? empty('Aucune séance avec présences') : <AttendanceBars points={history} />)}
        {detail === 'assiduite' && (rated.length === 0 ? empty('Aucune présence saisie') : groups.filter((g) => g.list.length > 0).map((g) => (
          <View key={g.key} style={styles.group}>
            <Text variant="callout" weight="700" color={g.color}>{g.label} <Text variant="callout" tone="secondary">{g.range}, {g.list.length}</Text></Text>
            <View style={styles.people}>
              {g.list.map(({ player, pct }) => (
                <PlayerLink key={player.id} playerId={player.id} name={`${player.first_name} ${player.last_name}, ${pct} %`} onNavigate={() => setDetail(null)} style={[styles.person, { borderColor: c.border.strong, backgroundColor: c.bg.surface }]}>
                  <Text variant="callout">{player.first_name} {player.last_name} <Text variant="callout" weight="700" color={g.color} numeric>{pct} %</Text></Text>
                </PlayerLink>
              ))}
            </View>
          </View>
        )))}
        {detail === 'themes' && (themes.length === 0 ? empty('Aucun thème renseigné') : themeBars(themes))}
      </Sheet>
    </View>
  );
}

const SPARK_HEIGHT = 64;
const PAD = 6;

/** Courbe de la saison, moyenne en pointillé. `Path` et non `Polyline`, qui reste figé dans react-native-svg. */
function AttendanceSpark({ points, average }: { points: SessionPoint[]; average: number }) {
  const c = useTheme().theme.colors;
  const [width, setWidth] = useState(0);
  const counts = points.map((p) => p.count);
  const min = Math.min(...counts), max = Math.max(...counts);
  const x = (i: number) => (points.length === 1 ? width / 2 : PAD + (i / (points.length - 1)) * (width - 2 * PAD));
  const y = (v: number) => (max === min ? SPARK_HEIGHT / 2 : SPARK_HEIGHT - PAD - ((v - min) / (max - min)) * (SPARK_HEIGHT - 2 * PAD));
  const last = points.length - 1;
  return (
    <View style={{ height: SPARK_HEIGHT }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={SPARK_HEIGHT}>
          <SvgLine x1={0} x2={width} y1={y(average)} y2={y(average)} stroke={c.text.tertiary} strokeWidth={1} strokeDasharray="3 3" />
          <Path d={counts.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)} ${y(v)}`).join(' ')} fill="none" stroke={c.chartSeries[1]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={x(last)} cy={y(counts[last])} r={3.5} fill={c.chartSeries[1]} />
        </Svg>
      )}
    </View>
  );
}

const BAR_WIDTH = 40;

function AttendanceBars({ points }: { points: SessionPoint[] }) {
  const c = useTheme().theme.colors;
  const max = Math.max(...points.map((p) => p.count), 1);
  return (
    // La séance la plus récente est à droite : on ouvre dessus.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x: points.length * BAR_WIDTH, y: 0 }}>
      {points.map((p) => (
        <View key={p.id} style={styles.barColumn} accessible accessibilityLabel={`${p.label} : ${p.count} présents`}>
          <Text variant="caption" weight="700" numeric>{p.count}</Text>
          <View style={[styles.bar, { height: Math.max(2, (p.count / max) * 160), backgroundColor: c.chartSeries[1] }]} />
          <Muted>{p.label}</Muted>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  share: { flex: 1 },
  tiles: { gap: 8 },
  tilesRow: { flexDirection: 'row' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  theme: { gap: 3 },
  themeBar: { height: 6, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  group: { gap: 8 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  person: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  barColumn: { width: BAR_WIDTH, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  bar: { width: 26, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
});
