/** Zones de tir de la saison : demi-terrain vu par le tireur, but visé en haut. Miroir de ShotZonesView côté web. */

import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { AXIS_M, FAR_M, computeShotZones, type MatchEvents, type ShotZone, type ZoneStat, type ZoneStats } from '../../lib/matchInsights';
import { PITCH_WIDTH_M, SPOT_KEYS, SPOT_LABELS } from '../../lib/shotLocation';
import { PitchLines, ShotMap } from '../recorder/ShotPitch';
import { Text } from '../ui';
import { Muted, Panel, Segmented, useSides, type LayoutSize } from './dashboardUi';

const HALF_M = 20;
const AREA_PATH = 'M 2.5 0 A 6 6 0 0 0 8.5 6 L 11.5 6 A 6 6 0 0 0 17.5 0 Z';

/** Centre de l'étiquette, en mètres depuis le coin haut gauche. */
const LABELS: { zone: ShotZone; name: string; x: number; y: number }[] = [
  { zone: 'area', name: 'Surface', x: 10, y: 3 },
  { zone: 'left', name: 'Gauche', x: 3.3, y: 9 },
  { zone: 'axis', name: 'Axe', x: 10, y: 9 },
  { zone: 'right', name: 'Droite', x: 16.7, y: 9 },
  { zone: 'far', name: 'De loin', x: 10, y: 14.6 },
];
const LABEL_W = 64;
const LABEL_H = 48;

/** Sous ce nombre de tirs, un pourcentage ne dit rien : seul le décompte est affiché. */
const MIN_SHOTS_FOR_PCT = 5;

const pct = (z: ZoneStat) => `${Math.round((z.goals / z.shots) * 100)} %`;
export const zoneRatio = (z: ZoneStat) => (z.shots > 0 ? `${z.goals}/${z.shots}` : '—');

/** Teinte d'autant plus soutenue que la zone concentre de tirs ; le texte donne buts / tirs. */
export function ZonePitch({ stats, color, width, label, detailed = false }: {
  stats: ZoneStats; color: string; width: number; label: string; detailed?: boolean;
}) {
  const c = useTheme().theme.colors;
  const scale = width / PITCH_WIDTH_M;
  const busiest = Math.max(1, ...LABELS.map(({ zone }) => stats.zones[zone].shots));
  const shade = (zone: ShotZone) => ({ fill: color, fillOpacity: (stats.zones[zone].shots / busiest) * 0.45 });
  return (
    <View
      accessible
      accessibilityLabel={`${label}, buts sur tirs : ${LABELS.map(({ zone, name }) => `${name} ${zoneRatio(stats.zones[zone])}`).join(', ')}`}
      style={[styles.pitch, { width, height: HALF_M * scale }]}
    >
      <Svg width={width} height={HALF_M * scale} viewBox={`0 0 ${PITCH_WIDTH_M} ${HALF_M}`}>
        <PitchLines line={c.border.strong} background={c.bg.sunken} goal={c.text.primary} spots={false} />
        <G>
          <Rect x={0} y={0} width={AXIS_M[0]} height={FAR_M} {...shade('left')} />
          <Rect x={AXIS_M[0]} y={0} width={AXIS_M[1] - AXIS_M[0]} height={FAR_M} {...shade('axis')} />
          <Rect x={AXIS_M[1]} y={0} width={PITCH_WIDTH_M - AXIS_M[1]} height={FAR_M} {...shade('right')} />
          <Rect x={0} y={FAR_M} width={PITCH_WIDTH_M} height={HALF_M - FAR_M} {...shade('far')} />
          <Path d={AREA_PATH} fill={c.bg.sunken} stroke={c.border.strong} strokeWidth={0.12} />
          <Path d={AREA_PATH} {...shade('area')} />
        </G>
      </Svg>
      {LABELS.map(({ zone, name, x, y }) => {
        const z = stats.zones[zone];
        if (z.shots === 0) return null;
        const solid = z.shots >= MIN_SHOTS_FOR_PCT;
        return (
          <View key={zone} style={[styles.label, { left: x * scale - LABEL_W / 2, top: y * scale - LABEL_H / 2 }]}>
            {detailed && <Text variant="caption" style={styles.small}>{name}</Text>}
            <Text variant={detailed ? 'callout' : 'caption'} weight="700" numeric>{detailed && solid ? pct(z) : zoneRatio(z)}</Text>
            {detailed && solid && <Text variant="caption" numeric style={styles.small}>{zoneRatio(z)}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const VIEWS = [{ key: 'zones', label: 'Par zone' }, { key: 'marks', label: 'Tir par tir' }] as const;
const MAX_PITCH = 380;

export function ShotZonesDetail({ matches, size }: { matches: MatchEvents[]; size: LayoutSize }) {
  const { theme } = useTheme();
  const sides = useSides();
  const [view, setView] = useState<(typeof VIEWS)[number]['key']>('zones');
  const [width, setWidth] = useState(0);
  const panels = useMemo(() => [
    { opponent: false, title: 'Nos tirs', color: sides.us },
    { opponent: true, title: 'Tirs concédés', color: sides.them },
  ].map((p) => ({ ...p, stats: computeShotZones(matches, p.opponent) })), [matches, sides.us, sides.them]);

  if (panels.every((p) => p.stats.located === 0)) {
    return (
      <Panel title="Aucun tir placé">
        <Text variant="callout" tone="secondary">Le mode avancé de la saisie demande où part chaque tir : les zones se remplissent ensuite toutes seules.</Text>
      </Panel>
    );
  }

  const columns = size === 'phone' ? 1 : 2;
  const pitch = Math.min(MAX_PITCH, (width - 12 * (columns - 1)) / columns - 30);
  return (
    <View style={styles.stack} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Segmented label="Affichage des tirs" value={view} onChange={setView} options={VIEWS} />
      {width > 0 && view === 'marks' && (
        <Panel title="Tous les tirs placés">
          <ShotMap events={matches.flat()} ourTotal={panels[0].stats.total} opponentTotal={panels[1].stats.total} width={width - 30} filterable />
        </Panel>
      )}
      {width > 0 && view === 'zones' && (
        <View style={[styles.stack, columns === 2 && styles.row]}>
          {panels.map((p) => (
            <Panel key={p.title} title={p.title} hint={`${p.stats.located} placés sur ${p.stats.total}`} style={columns === 2 && styles.flex}>
              <View style={styles.center}>
                <ZonePitch stats={p.stats} color={p.color} width={pitch} label={p.title} detailed />
              </View>
              <View style={styles.wrap}>
                {SPOT_KEYS.map((k) => (
                  <Text key={k} variant="callout" numeric>{SPOT_LABELS[k]} : <Text variant="callout" weight="700">{zoneRatio(p.stats.zones[k])}</Text></Text>
                ))}
              </View>
            </Panel>
          ))}
        </View>
      )}
      <Muted style={{ paddingHorizontal: theme.space.xs }}>
        Buts sur tirs placés, but visé en haut, vu par le tireur. Seuls les tirs saisis avec une position depuis décembre 2026 comptent. En saisie normale, un penalty ou un jet franc raté n&apos;y figure pas.
      </Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  row: { flexDirection: 'row' },
  center: { alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4 },
  pitch: { borderRadius: 6, overflow: 'hidden' },
  label: { position: 'absolute', width: LABEL_W, height: LABEL_H, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 11, lineHeight: 14 },
});
