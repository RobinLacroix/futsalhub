/**
 * Avec / sans un joueur, jeu à 5, zones de tir, duos passeur → buteur.
 *
 * Mêmes composants dans le rapport de match (un match) et dans l'Analyse (une
 * saison). Ils reçoivent leurs couleurs de l'écran hôte, comme `RotationChart`.
 * Les calculs vivent dans `lib/matchInsights.ts`.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line } from 'react-native-svg';
import { PitchLines } from '../recorder/ShotPitch';
import { PITCH_WIDTH_M, SPOT_KEYS, SPOT_LABELS, VIEW_DEPTH_M } from '../../lib/shotLocation';
import {
  AXIS_M,
  FAR_M,
  POWER_PLAY_SIDES,
  computeAssistDuos,
  computeOnOff,
  computePowerPlay,
  computeShotZones,
  diffPerMatch,
  goalDiff,
  isGapSolid,
  onOffGap,
  type MatchEvents,
  type OnOffSide,
  type ShotZone,
  type ZoneStat,
  type ZoneStats,
} from '../../lib/matchInsights';
import { PlayerLink } from '../players/PlayerLink';

export interface InsightColors {
  text: string;
  muted: string;
  line: string;
  surface: string;
  positive: string;
  negative: string;
  accent: string;
}

interface InsightProps {
  /** Une entrée par match. */
  matches: MatchEvents[];
  colors: InsightColors;
}

type NamedProps = InsightProps & {
  /** `null` : joueur inconnu de l'écran, sa ligne est omise. */
  nameOf: (playerId: string) => string | null;
};

const signed = (n: number, digits = 0) => {
  const text = Math.abs(n).toFixed(digits).replace('.', ',');
  return Number(n.toFixed(digits)) === 0 ? text : `${n > 0 ? '+' : '-'}${text}`;
};
const minutes = (sec: number) => `${Math.round(sec / 60)} min`;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

// ─── Avec / sans ─────────────────────────────────────────────────────────────

/** Deux matchs entiers de chaque côté : en dessous, un seul but renverse tout. */
const MIN_SEASON_SEC = 80 * 60;

export function OnOffTable({
  matches,
  colors: c,
  nameOf,
  season = false,
}: NamedProps & {
  /** Saison : ramené à 40 min, avec un temps minimum. Match : buts bruts. */
  season?: boolean;
}) {
  const all = useMemo(() => computeOnOff(matches), [matches]);
  const gap = (r: (typeof all)[number]) =>
    season ? onOffGap(r) : goalDiff(r.on) - goalDiff(r.off);
  const rows = all
    .flatMap((r) => {
      const name = nameOf(r.playerId);
      return name ? [{ ...r, name }] : [];
    })
    .filter((r) => !season || Math.min(r.on.scaled, r.off.scaled) >= MIN_SEASON_SEC)
    .sort((a, b) => gap(b) - gap(a) || b.on.seconds - a.on.seconds);

  if (rows.length === 0) {
    return season ? (
      <Text style={[styles.note, { color: c.muted }]}>
        Pas encore assez de temps de jeu : il faut au moins 80 min sur le terrain et 80 min sur le
        banc.
      </Text>
    ) : null;
  }

  const estimated = matches.some(
    (m) => m.length > 0 && !m.some((e) => e.event_type === 'substitution')
  );
  // Phrases courtes, un `Text` chacune : dans le rapport, iOS coupait la phrase
  // longue au bord de la carte au lieu de passer à la ligne.
  const notes = [
    season
      ? 'Différence de buts ramenée à un match de 40 min, sur le terrain puis sur le banc, dans les matchs où il est entré. Écart en couleur : trop grand pour être dû au hasard. En gris : tendance à confirmer.'
      : 'Différence de buts sur le terrain, puis sur le banc.',
    ...(estimated
      ? [season ? 'Anciens matchs : changements estimés.' : 'Changements estimés sur ce match.']
      : []),
  ];

  const side = (s: OnOffSide) => (
    <View style={styles.side}>
      {s.seconds === 0 ? (
        <Text style={[styles.cell, { color: c.muted }]}>—</Text>
      ) : (
        <>
          <Text style={[styles.cell, { color: c.text }]}>
            {season ? signed(diffPerMatch(s), 1) : signed(goalDiff(s))}
          </Text>
          <Text style={[styles.small, { color: c.muted }]}>
            {/* Minutes en abrégé sur la saison : la colonne passait à la ligne. */}
            {`${s.goalsFor}-${s.goalsAgainst} · ${season ? `${Math.round(s.seconds / 60)}'` : minutes(s.seconds)}`}
          </Text>
        </>
      )}
    </View>
  );

  return (
    <View>
      <View style={[styles.row, { borderColor: c.line }]}>
        <Text style={[styles.head, styles.flex, { color: c.muted }]}>Joueur</Text>
        <Text style={[styles.head, styles.side, { color: c.muted }]}>Avec</Text>
        <Text style={[styles.head, styles.side, { color: c.muted }]}>Sans</Text>
        {season && <Text style={[styles.head, styles.gap, { color: c.muted }]}>Écart</Text>}
      </View>
      {rows.map((r) => {
        const value = gap(r);
        const tone = !isGapSolid(r) ? c.muted : value > 0 ? c.positive : c.negative;
        return (
          <View key={r.playerId} style={[styles.row, { borderColor: c.line }]}>
            <PlayerLink playerId={r.playerId} name={r.name} style={styles.flex}>
              <Text style={[styles.nameText, { color: c.text }]} numberOfLines={1}>
                {r.name}
              </Text>
            </PlayerLink>
            {side(r.on)}
            {side(r.off)}
            {season && (
              <Text style={[styles.cell, styles.gap, { color: tone }]}>{signed(value, 1)}</Text>
            )}
          </View>
        );
      })}
      {notes.map((n) => (
        <Text key={n} style={[styles.note, { color: c.muted }]}>
          {n}
        </Text>
      ))}
    </View>
  );
}

// ─── Jeu à 5 ─────────────────────────────────────────────────────────────────

/** `null` si aucun jeu à 5 n'a été saisi. */
export function PowerPlayTable({ matches, colors: c }: InsightProps) {
  const rows = useMemo(
    () =>
      POWER_PLAY_SIDES.map((side) => ({ side, ...computePowerPlay(matches, side) })).filter(
        (r) => r.periods > 0
      ),
    [matches]
  );
  if (rows.length === 0) return null;
  return (
    <View>
      <View style={[styles.row, { borderColor: c.line }]}>
        <Text style={[styles.head, styles.flex, { color: c.muted }]}>Gardien volant</Text>
        {['Temps', 'Buts +', 'Buts -'].map((h) => (
          <Text key={h} style={[styles.head, styles.gap, { color: c.muted }]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.side} style={[styles.row, { borderColor: c.line }]}>
          <View style={styles.flex}>
            <Text style={[styles.name, { color: c.text }]}>
              {r.side === 'us' ? 'Le nôtre' : "Celui de l'adversaire"}
            </Text>
            <Text style={[styles.small, { color: c.muted }]}>
              {r.side === 'us' ? 'Attaque' : 'Défense'} · {r.periods} fois
            </Text>
          </View>
          <Text style={[styles.cell, styles.gap, { color: c.text }]}>{clock(r.seconds)}</Text>
          <Text style={[styles.cell, styles.gap, { color: c.positive }]}>{r.goalsFor}</Text>
          <Text style={[styles.cell, styles.gap, { color: c.negative }]}>{r.goalsAgainst}</Text>
        </View>
      ))}
    </View>
  );
}

export const hasPowerPlay = (matches: MatchEvents[]) =>
  matches.some((m) => m.some((e) => e.event_type.includes('power_play_start')));

// ─── Zones de tir ────────────────────────────────────────────────────────────

/** Centre de l'étiquette, en mètres depuis le coin haut gauche. */
const LABELS: { zone: ShotZone; x: number; y: number }[] = [
  { zone: 'area', x: 10, y: 2.9 },
  { zone: 'left', x: 3.3, y: 8.8 },
  { zone: 'axis', x: 10, y: 8.8 },
  { zone: 'right', x: 16.7, y: 8.8 },
  { zone: 'far', x: 10, y: 14.4 },
];
const LABEL_W = 60;
const LABEL_H = 34;

const pct = (z: ZoneStat) => `${Math.round((z.goals / z.shots) * 100)} %`;

function ZonePitch({
  title,
  stats,
  width,
  colors: c,
}: {
  title: string;
  stats: ZoneStats;
  width: number;
  colors: InsightColors;
}) {
  const scale = width / PITCH_WIDTH_M;
  const spots = SPOT_KEYS.map((k) => ({ label: SPOT_LABELS[k], z: stats.zones[k] })).filter(
    (s) => s.z.shots > 0
  );
  return (
    <View style={[styles.pitch, { width }]}>
      <Text style={[styles.head, { color: c.text }]}>{title}</Text>
      <View style={[styles.frame, { width, height: VIEW_DEPTH_M * scale }]}>
        <Svg width={width} height={VIEW_DEPTH_M * scale} viewBox={`0 0 ${PITCH_WIDTH_M} ${VIEW_DEPTH_M}`}>
          {/* Le terrain domine ; les séparations de zones restent en retrait. */}
          <PitchLines line={c.muted} background={c.surface} goal={c.accent} spots={false} />
          <G stroke={c.muted} strokeOpacity={0.45} strokeWidth={0.07} strokeDasharray="0.3 0.4">
            <Line x1={0} y1={FAR_M} x2={PITCH_WIDTH_M} y2={FAR_M} />
            <Line x1={AXIS_M[0]} y1={5.8} x2={AXIS_M[0]} y2={FAR_M} />
            <Line x1={AXIS_M[1]} y1={5.8} x2={AXIS_M[1]} y2={FAR_M} />
          </G>
        </Svg>
        {LABELS.map(({ zone, x, y }) => {
          const z = stats.zones[zone];
          if (z.shots === 0) return null;
          return (
            <View
              key={zone}
              style={[styles.zone, { left: x * scale - LABEL_W / 2, top: y * scale - LABEL_H / 2 }]}
            >
              <Text style={[styles.zonePct, { color: z.goals > 0 ? c.text : c.muted }]}>{pct(z)}</Text>
              <Text style={[styles.zoneCount, { color: c.muted }]}>
                {z.goals}/{z.shots}
              </Text>
            </View>
          );
        })}
      </View>
      {spots.map((s) => (
        <Text key={s.label} style={[styles.small, { color: c.text }]}>
          {`${s.label} : ${s.z.goals}/${s.z.shots}, ${pct(s.z)}`}
        </Text>
      ))}
      <Text style={[styles.small, { color: c.muted }]}>
        {stats.located} placé{stats.located > 1 ? 's' : ''} sur {plural(stats.total, 'tir')}
      </Text>
    </View>
  );
}

export const hasShotZones = (matches: MatchEvents[]) =>
  [false, true].some((opponent) => computeShotZones(matches, opponent).located > 0);

/** `null` si aucun tir n'est placé sur le terrain. */
export function ShotZonesCard({ matches, colors }: InsightProps) {
  const [width, setWidth] = useState(0);
  const ours = useMemo(() => computeShotZones(matches, false), [matches]);
  const theirs = useMemo(() => computeShotZones(matches, true), [matches]);
  if (ours.located + theirs.located === 0) return null;
  const w = Math.min(280, (width - 12) / 2);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <View style={styles.pitches}>
          <ZonePitch title="Nos tirs" stats={ours} width={w} colors={colors} />
          <ZonePitch title="Tirs concédés" stats={theirs} width={w} colors={colors} />
        </View>
      )}
      <Text style={[styles.note, { color: colors.muted }]}>
        Buts / tirs par zone, but visé en haut. Seuls les tirs placés comptent : en mode normal, un
        penalty ou un jet franc raté n&apos;y est pas.
      </Text>
    </View>
  );
}

// ─── Duos passeur → buteur ───────────────────────────────────────────────────

/** `null` si aucune passe n'est reliée à un but. */
export function AssistDuosTable({
  matches,
  colors: c,
  nameOf,
  limit,
}: NamedProps & { limit?: number }) {
  const { duos, unassisted } = useMemo(() => computeAssistDuos(matches), [matches]);
  const rows = duos
    .flatMap((d) => {
      const passer = nameOf(d.passerId);
      const scorer = nameOf(d.scorerId);
      return passer && scorer ? [{ ...d, passer, scorer }] : [];
    })
    .slice(0, limit);
  if (rows.length === 0) return null;
  return (
    <View>
      {rows.map((d) => (
        <View key={`${d.passerId}>${d.scorerId}`} style={[styles.row, { borderColor: c.line }]}>
          <View style={styles.duo}>
            <PlayerLink playerId={d.passerId} name={d.passer} style={styles.duoName}>
              <Text style={[styles.nameText, { color: c.text }]} numberOfLines={1}>
                {d.passer}
              </Text>
            </PlayerLink>
            <Text style={[styles.nameText, { color: c.muted }]}> → </Text>
            <PlayerLink playerId={d.scorerId} name={d.scorer} style={styles.duoName}>
              <Text style={[styles.nameText, { color: c.text }]} numberOfLines={1}>
                {d.scorer}
              </Text>
            </PlayerLink>
          </View>
          <Text style={[styles.cell, { color: c.text }]}>{plural(d.goals, 'but')}</Text>
        </View>
      ))}
      <Text style={[styles.note, { color: c.muted }]}>
        {`${plural(unassisted, 'but')} sans passeur enregistré.`}
      </Text>
    </View>
  );
}

export const hasAssistDuos = (matches: MatchEvents[]) => computeAssistDuos(matches).duos.length > 0;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  head: { fontSize: 12, fontWeight: '600' },
  name: { flex: 1, fontSize: 14, fontWeight: '600' },
  nameText: { fontSize: 14, fontWeight: '600' },
  duo: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  duoName: { flexShrink: 1 },
  side: { width: 88, textAlign: 'right', alignItems: 'flex-end' },
  gap: { width: 52, textAlign: 'right' },
  cell: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  small: { fontSize: 12, fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, lineHeight: 17, marginTop: 10 },
  pitches: { flexDirection: 'row', justifyContent: 'space-around', gap: 12 },
  pitch: { alignItems: 'center', gap: 4 },
  frame: { borderRadius: 8, overflow: 'hidden' },
  zone: {
    position: 'absolute',
    width: LABEL_W,
    height: LABEL_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zonePct: { fontSize: 14, lineHeight: 17, fontWeight: '700' },
  zoneCount: { fontSize: 12, lineHeight: 15 },
});
