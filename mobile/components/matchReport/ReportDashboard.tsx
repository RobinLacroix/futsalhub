/** Rapport de match, vue d'ensemble : film, constats et briques, chacune ouvre son détail. */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { computeShotZones } from '../../lib/matchInsights';
import { topTakeaways, type MatchReport, type Takeaway } from '../../lib/matchReport';
import type { CoachEvaluation, Match } from '../../types';
import { GOAL_TYPE_LABELS } from '../analytics/goalTypes';
import { abbrevName } from '../analytics/playerStats';
import { ZonePitch } from '../analytics/ShotZonesView';
import { EfficiencyFunnel } from '../analytics/TileVisuals';
import { decimal, useSides } from '../analytics/dashboardUi';
import { BAND_MUTED, BandFrame, Block, Brick, Line, Muted, useBandColors, type LayoutSize } from '../dashboard/bricks';
import { TextLink, editorRoute, plural } from '../sessions/sessionUi';
import { Button, Text } from '../ui';
import type { MatchReportState } from '../../hooks/useMatchReport';
import { FilmLegend, MatchFilm } from './MatchFilm';

export const REPORT_DETAILS = ['joueurs', 'associations', 'deroule', 'zones'] as const;
export type ReportDetail = (typeof REPORT_DETAILS)[number];

const EVALUATIONS: { key: CoachEvaluation; label: string; icon: keyof typeof Ionicons.glyphMap; turn?: string }[] = [
  { key: 'bad', label: 'Mauvais', icon: 'arrow-down' },
  { key: 'poor', label: 'Médiocre', icon: 'arrow-forward', turn: '45deg' },
  { key: 'neutral', label: 'Équilibré', icon: 'arrow-forward' },
  { key: 'good', label: 'Bon', icon: 'arrow-forward', turn: '-45deg' },
  { key: 'great', label: 'Très bon', icon: 'arrow-up' },
];

export function ReportBand({ match, evaluation, onEvaluate, onPdf, canEdit, size }: {
  match: Match; evaluation: CoachEvaluation | null; onEvaluate: (v: CoachEvaluation) => void; onPdf: () => void; canEdit: boolean; size: LayoutSize;
}) {
  const bp = useBandColors();
  const date = new Date(match.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <BandFrame size={size === 'wide' ? 'wide' : 'phone'}>
      <View style={[styles.bandHead, size === 'wide' && styles.flex]}>
        <View style={styles.flex}>
          <Text variant="title" color={bp.onBrand} numberOfLines={2} accessibilityRole="header">{match.title}</Text>
          <Text variant="callout" color={BAND_MUTED}>{[match.competition, date].filter(Boolean).join(', ')}</Text>
        </View>
        <Text weight="800" color={bp.onBrand} numeric style={styles.score} accessibilityLabel={`Score ${match.score_team} à ${match.score_opponent}`}>{match.score_team} - {match.score_opponent}</Text>
      </View>
      <View style={styles.bandActions}>
        <View style={styles.evaluations} accessibilityLabel="Avis du staff sur le match">
          {EVALUATIONS.map(({ key, label, icon, turn }) => {
            const active = evaluation === key;
            const color = active ? bp.brand : bp.onBrand;
            return (
              <Pressable
                key={key} disabled={!canEdit} onPress={() => { haptics.select(); onEvaluate(key); }}
                accessibilityRole="button" accessibilityLabel={`Avis du staff : ${label}`} accessibilityState={{ selected: active, disabled: !canEdit }}
                style={({ pressed }) => [styles.evaluation, { backgroundColor: active ? bp.onBrand : bp.onBrandFill, opacity: pressed ? 0.6 : 1 }]}
              >
                <Ionicons name={icon} size={16} color={color} style={turn ? { transform: [{ rotate: turn }] } : undefined} />
                {active && <Text variant="callout" weight="700" color={color}>{label}</Text>}
              </Pressable>
            );
          })}
        </View>
        <Button label={size === 'phone' ? 'PDF' : 'PDF joueurs'} icon="document-text-outline" onPress={onPdf} accessibilityHint="Prépare le rapport à envoyer aux joueurs" />
      </View>
    </BandFrame>
  );
}

function TakeawayBlock({ item, canEdit, style }: { item: Takeaway; canEdit: boolean; style?: React.ComponentProps<typeof Block>['style'] }) {
  const router = useRouter();
  return (
    <Block style={[styles.takeaway, style]}>
      <Text variant="caption" weight="600" tone={item.tone === 'alert' ? 'warning' : 'positive'}>{item.tone === 'alert' ? 'À travailler' : 'À garder'}</Text>
      <View style={styles.takeawayHead}>
        <Text variant="title" numeric>{item.figure}</Text>
        <Text variant="callout" weight="700" style={styles.shrink}>{item.title}</Text>
      </View>
      <Text variant="callout" tone="secondary">{item.body}</Text>
      {canEdit && item.theme && <TextLink label={`Créer une séance ${item.theme}`} onPress={() => router.push(editorRoute({ theme: item.theme }))} />}
    </Block>
  );
}

/** Marqués à gauche, encaissés à droite : un carré par but. */
function GoalOrigins({ types }: { types: MatchReport['types'] }) {
  const { us, them } = useSides();
  const squares = (n: number, color: string, end: boolean) => (
    <View style={[styles.squares, end && styles.end]}>{Array.from({ length: n }, (_, i) => <View key={i} style={[styles.square, { backgroundColor: color }]} />)}</View>
  );
  return (
    <View style={styles.origins}>
      <View style={styles.between}><Muted>Marqués</Muted><Muted>Encaissés</Muted></View>
      {types.map((t) => (
        <View key={t.key} style={styles.origin}>
          <Text variant="callout" weight="700" numeric style={styles.count}>{t.scored}</Text>
          {squares(t.scored, us, true)}
          <Text variant="caption" numberOfLines={1} style={styles.type}>{GOAL_TYPE_LABELS[t.key]}</Text>
          {squares(t.conceded, them, false)}
          <Text variant="callout" weight="700" numeric style={[styles.count, styles.right]}>{t.conceded}</Text>
        </View>
      ))}
    </View>
  );
}

const lastName = (name: string) => abbrevName(name).split(' ').slice(1).join(' ') || name;

export function ReportDashboard({ state, report, size, canEdit, onOpen }: {
  state: MatchReportState; report: MatchReport; size: LayoutSize; canEdit: boolean; onOpen: (key: ReportDetail) => void;
}) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const [pitch, setPitch] = React.useState(0);
  const { season, takeaways, notes } = state;
  const { events, ratings, players } = state.data!;
  const nameById = new Map(players.map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  const top = topTakeaways(takeaways);
  const t = report.total;
  const efficiency = { recoveries: t.recoveries, ballLosses: t.losses, shots: t.us.shots, shotsOnTarget: t.us.onTarget, goals: t.us.goals, opponentShots: t.them.shots, opponentShotsOnTarget: t.them.onTarget, opponentGoals: t.them.goals };
  const [ours, theirs] = [computeShotZones([events], false), computeShotZones([events], true)];
  const located = ours.located + theirs.located;
  const rated = Object.entries(ratings).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const lineups = report.lineups.slice(0, 3);
  const noted = Object.keys(notes).length;

  const film = (
    <Block style={size === 'wide' && styles.main}>
      <View style={styles.filmHead}><Text variant="callout" weight="700" accessibilityRole="header">Film du match</Text><FilmLegend /></View>
      <MatchFilm report={report} size={size} />
    </Block>
  );
  const advice = top.length === 0
    ? [<Block key="none"><Muted>Rien ne ressort nettement de ce match.</Muted></Block>]
    : top.map((item) => <TakeawayBlock key={item.title} item={item} canEdit={canEdit} style={size !== 'phone' && styles.share} />);

  // À côté du film, les briques sont empilées : chacune garde sa hauteur.
  const tile = size === 'medium' && styles.share;
  const stacked = size === 'wide' ? styles.grow : tile;
  const efficacy = (
    <Brick title="Efficacité" style={stacked} onPress={() => onOpen('deroule')}
      summary={`${t.us.shots} tirs, ${t.us.onTarget} cadrés, ${t.us.goals} buts. Adversaire : ${t.them.shots}, ${t.them.onTarget}, ${t.them.goals}. ${plural(t.recoveries, 'récupération')}, ${plural(t.losses, 'perte')}`}>
      <EfficiencyFunnel efficiency={efficiency} matchCount={1} />
      <View style={[styles.balls, { borderTopColor: c.border.subtle }]}>
        <Text variant="caption" numeric>Récup. <Text variant="caption" weight="700" numeric>{t.recoveries}</Text></Text>
        <Text variant="caption" numeric>Pertes <Text variant="caption" weight="700" numeric>{t.losses}</Text></Text>
      </View>
    </Brick>
  );
  const origins = (
    <Brick title="Origine des buts" style={stacked} onPress={() => onOpen('deroule')}
      summary={report.types.map((x) => `${GOAL_TYPE_LABELS[x.key]} : ${x.scored} marqués, ${x.conceded} encaissés`).join('. ')}>
      <GoalOrigins types={report.types} />
    </Brick>
  );
  // Sans tir placé, la brique n'apprend rien : la section reste ouverte depuis les autres détails.
  const pitchWidth = Math.min(size === 'phone' ? 180 : 300, (pitch - 12) / 2);
  const zones = located > 0 && (
    <Brick title="Zones de tirs" hint={`${located} placés`} onPress={() => onOpen('zones')} summary={`${ours.located} tirs pour nous, ${theirs.located} pour l'adversaire`}>
      <View style={styles.pitches} onLayout={(e) => setPitch(e.nativeEvent.layout.width)}>
        {pitch > 0 && <><ZonePitch stats={ours} color={us} width={pitchWidth} label="Nos tirs" /><ZonePitch stats={theirs} color={them} width={pitchWidth} label="Tirs adverses" /></>}
      </View>
    </Brick>
  );
  const quartets = (
    <Brick title="Quatuors" hint="min, buts" style={stacked} onPress={() => onOpen('associations')} summary={lineups.length === 0 ? 'Compositions non saisies' : `${report.lineups.length} quatuors alignés`}>
      {lineups.length === 0 ? <Muted>Compositions non saisies pendant ce match.</Muted> : lineups.map((l) => (
        <View key={l.key} style={styles.quartet}>
          <Text variant="caption" style={styles.flex}>{l.playerIds.map((id) => lastName(nameById.get(id) ?? '?')).join(', ')}</Text>
          <Text variant="callout" tone="secondary" numeric>{Math.round(l.seconds / 60)}</Text>
          <Text variant="callout" weight="700" numeric>{l.goalsFor}-{l.goalsAgainst}</Text>
        </View>
      ))}
    </Brick>
  );
  const people = (
    <Brick title="Joueurs" hint={noted > 0 ? plural(noted, 'noté') : 'à noter'} style={size !== 'phone' && styles.share} onPress={() => onOpen('joueurs')} summary={rated.map(([id, r]) => `${nameById.get(id)} ${decimal(r)}`).join(', ') || 'Notes calculées indisponibles'}>
      {rated.length === 0 ? <Muted>Notes calculées indisponibles.</Muted> : rated.map(([id, rating]) => <Line key={id} name={abbrevName(nameById.get(id) ?? '?')} value={decimal(rating)} />)}
    </Brick>
  );

  if (size === 'phone') return <View style={styles.stack}>{film}{advice}{efficacy}{origins}{quartets}{people}{zones}</View>;
  if (size === 'medium') {
    return (
      <View style={styles.stack}>
        {film}
        <View style={styles.row}>{advice}</View>
        <View style={styles.row}>{efficacy}{origins}</View>
        <View style={styles.row}>{quartets}{people}</View>
        {zones}
      </View>
    );
  }
  return (
    <View style={styles.stack}>
      <View style={styles.row}>{film}<View style={styles.aside}>{efficacy}{origins}{quartets}</View></View>
      <View style={styles.row}>{advice}{people}</View>
      {zones}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  stack: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  share: { flex: 1, minWidth: 0 },
  main: { flex: 3, minWidth: 0 },
  aside: { flex: 2, minWidth: 0, gap: 8 },
  grow: { flexGrow: 1 },
  right: { textAlign: 'right' },
  end: { justifyContent: 'flex-end' },
  between: { flexDirection: 'row', justifyContent: 'space-between' },

  bandHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  score: { fontSize: 34, lineHeight: 40 },
  bandActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  evaluations: { flexDirection: 'row', gap: 4, flexShrink: 1 },
  evaluation: { minWidth: 40, height: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 8 },

  filmHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
  takeaway: { gap: 2 },
  takeawayHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },

  origins: { flexGrow: 1, justifyContent: 'space-evenly', gap: 6 },
  origin: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { width: 14 },
  type: { width: 70, textAlign: 'center' },
  squares: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  square: { width: 13, height: 13, borderRadius: 3 },

  balls: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, paddingTop: 6 },
  pitches: { flexDirection: 'row', justifyContent: 'space-evenly', gap: 12 },
  quartet: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
