/**
 * Fiche joueur, côté staff et côté joueur : tout sur un écran de tablette, un
 * court défilement sur téléphone. Le joueur n'a ni « Suivi » ni « Infos », qui
 * sont des outils du staff (`staff`) ; sur téléphone, son
 * profil est plus grand et son plan vient juste après.
 *
 * Le profil prend la place principale. Chaque brique résume une section de
 * `PlayerDetailView` et l'ouvre en entier au toucher (`onOpen`). Aucune donnée
 * n'est calculée deux fois : la fiche passe ses dérivés, ce fichier les pose.
 */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { INTENSITY_COLORS, zoneLabel } from '../../lib/painMap';
import type { PerformanceData } from '../../lib/performanceProfile';
import type { PlayerFeedbackRow } from '../../lib/services/feedback';
import { formatPlayTime, type PlayerMatchStat } from '../../lib/services/playerMatchStats';
import type { PainReportGroup } from '../../types';
import { SkeletonList, Text } from '../ui';
import { sessionColor, type FMPalette, type SessionStatus } from './fmPalette';
import { PlayerPerformanceProfile } from './PlayerPerformanceProfile';
import { ratingColor } from './PlayerCharts';
import { formatTestValueWithUnit } from '../../lib/physicalTests';
import { usePlayerTests } from './PlayerTestsSection';

/** Sections de la fiche qu'une brique peut ouvrir. */
export type DetailKey = 'performance' | 'matches' | 'attendance' | 'feedback' | 'pain' | 'events' | 'tests' | 'infos';

/** Largeur à partir de laquelle le profil et la colonne de droite se côtoient. */
const TWO_COLUMNS = 860;
/** En dessous : une colonne resserrée, sans le tableau du profil. */
const PHONE = 560;
/** Grande fenêtre (app iPad sur Mac) : les briques, plus hautes, montrent plus d'historique. */
const ROOMY = 1300;
const RECENT_MATCHES = 8;
const RECENT_MATCHES_ROOMY = 14;
const RECENT_MATCHES_PHONE = 6;
const RECENT_FEEDBACK = 5;
const RECENT_SESSIONS = 24;
const RECENT_SESSIONS_ROOMY = 60;
const RECENT_PAINS = 4;

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// ─── Brique ───────────────────────────────────────────────────────────────────

export function DashboardTile({ title, hint, summary, onPress, p, style, children }: {
  title: string;
  hint?: string;
  /** Contenu lu par un lecteur d'écran, la brique étant un seul bouton. */
  summary: string;
  onPress: () => void;
  p: FMPalette;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${summary}`}
      accessibilityHint="Ouvre le détail"
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: pressed ? p.surface2 : p.surface, borderColor: p.border },
        style,
      ]}
    >
      <TileHead title={title} hint={hint} p={p} />
      {children}
    </Pressable>
  );
}

function TileHead({ title, hint, p }: { title: string; hint?: string; p: FMPalette }) {
  return (
    <View style={styles.tileHead}>
      <Text variant="callout" weight="700" numberOfLines={1}>{title}</Text>
      <Text variant="caption" tone="tertiary" numberOfLines={1} style={styles.hint}>{hint ?? ''}</Text>
      <Ionicons name="chevron-forward" size={13} color={p.text3} />
    </View>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.line}>
      <Text variant="callout" tone="secondary" numberOfLines={1} style={styles.flex}>{label}</Text>
      <Text variant="callout" weight="700" color={color} numeric numberOfLines={1}>{value}</Text>
    </View>
  );
}

const Muted = ({ children }: { children: string }) => (
  <Text variant="caption" tone="tertiary" numberOfLines={2}>{children}</Text>
);

// ─── Tableau de bord ──────────────────────────────────────────────────────────

export interface PlayerDashboardProps {
  playerId: string;
  isGoalkeeper: boolean;
  p: FMPalette;
  profile: PerformanceData | null;
  profileLoading: boolean;
  /** Du plus récent au plus ancien. `null` : chargement. */
  matches: PlayerMatchStat[] | 'error' | null;
  ratingByMatch: ReadonlyMap<string, number>;
  attendance: { pct: number; attended: number; recorded: number; unexcused: number };
  /** Séances passées où le joueur est convoqué. */
  sessions: { date: string; status: SessionStatus }[];
  /** Du plus ancien au plus récent. */
  feedbackRows: PlayerFeedbackRow[];
  feedbackLoading: boolean;
  painReports: PainReportGroup[];
  events: { id: string; label: string; date: string }[];
  teamNames: string[];
  accountLinked: boolean;
  planTile?: React.ReactNode;
  staff: boolean;
  onOpen: (key: DetailKey) => void;
}

export function PlayerDashboard(props: PlayerDashboardProps) {
  const { p, onOpen, planTile, staff } = props;
  const [width, setWidth] = useState(0);
  const wide = width >= TWO_COLUMNS;
  const roomy = width >= ROOMY;
  const side = wide && { width: Math.min(400, Math.max(220, Math.round(width * 0.18))) };

  const phone = width < PHONE;
  /** À côté des douleurs : le plan pour le staff, les tests pour le joueur. */
  const besidePain = staff ? planTile && <View style={styles.grow}>{planTile}</View> : <TestsTile {...props} />;

  const infos = (
    <DashboardTile
      title="Infos"
      summary="Contacts, équipes et compte joueur"
      onPress={() => onOpen('infos')}
      p={p}
      style={styles.grow}
    >
      <Text variant="callout" tone="secondary" numberOfLines={2}>
        {props.teamNames.join(', ') || 'Aucune équipe'}
      </Text>
      <Muted>{props.accountLinked ? 'Compte lié' : 'Compte non lié'}</Muted>
    </DashboardTile>
  );

  return (
    <ScrollView
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      contentContainerStyle={[styles.content, phone && styles.contentPhone]}
      showsVerticalScrollIndicator={false}
    >
      {width === 0 ? null : phone ? (
        <>
          <ProfileCard {...props} phone />
          {!staff && <View>{planTile}</View>}
          <View style={styles.pairPhone}><AttendanceTile {...props} short /><FeedbackTile {...props} /></View>
          <MatchesTile {...props} phone />
          <View style={styles.pairPhone}>
            <PainTile {...props} />
            {besidePain}
          </View>
          {staff && <View style={styles.pairPhone}><EventsTile {...props} /><TestsTile {...props} />{infos}</View>}
        </>
      ) : (
        <>
          <View style={wide ? styles.top : [styles.stack, styles.fill]}>
            <ProfileCard {...props} />
            <View style={wide ? [styles.side, side] : styles.stack}>
              <View style={wide ? styles.sideHalf : styles.pair}>
                <AttendanceTile {...props} roomy={roomy} />
                <FeedbackTile {...props} roomy={roomy} />
              </View>
              <View style={wide ? styles.sideHalf : styles.pair}>
                <PainTile {...props} roomy={roomy} />
                {besidePain}
              </View>
            </View>
          </View>
          <View style={wide ? styles.bottom : styles.stack}>
            <MatchesTile {...props} roomy={roomy} />
            {!staff && <View style={wide && styles.flex}>{planTile}</View>}
            {staff && (
              <View style={wide ? styles.bottomTiles : styles.pair}>
                <EventsTile {...props} />
                <TestsTile {...props} />
                {infos}
              </View>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function ProfileCard({ profile, profileLoading, isGoalkeeper, p, staff, onOpen, phone = false }: PlayerDashboardProps & { phone?: boolean }) {
  // Le graphique porte ses propres boutons : la carte n'est pas un bouton pour
  // un lecteur d'écran, son titre l'est.
  const title = (
    <Pressable
      onPress={() => onOpen('performance')}
      accessibilityRole="button"
      accessibilityLabel="Profil de performance, ouvrir le détail"
      hitSlop={8}
      style={styles.profileTitle}
    >
      <Text variant="callout" weight="700" numberOfLines={1}>Profil de performance</Text>
      <Ionicons name="chevron-forward" size={13} color={p.text3} />
    </Pressable>
  );
  return (
    <Pressable
      accessible={false}
      onPress={() => onOpen('performance')}
      style={[styles.tile, !phone && styles.profile, { backgroundColor: p.surface, borderColor: p.border }]}
    >
      {!profileLoading && profile && profile.matchCount > 0 ? (
        <PlayerPerformanceProfile data={profile} isGoalkeeper={isGoalkeeper} dashboard large={!staff} title={title} />
      ) : (
        <>
          {title}
          {profileLoading
            ? <SkeletonList rows={5} />
            : <Muted>Pas encore de données. Le profil se remplit à partir des matchs suivis en direct.</Muted>}
        </>
      )}
    </Pressable>
  );
}

function AttendanceTile({ attendance: a, sessions, p, onOpen, short = false, roomy = false }: PlayerDashboardProps & { short?: boolean; roomy?: boolean }) {
  const unexcused = a.unexcused > 0 ? (short ? `${a.unexcused} non prév.` : `${a.unexcused} non prévenu${a.unexcused > 1 ? 's' : ''}`) : undefined;
  return (
    <DashboardTile
      title="Présence"
      hint={unexcused}
      summary={a.recorded > 0 ? `${a.pct} %, ${a.attended} séances sur ${a.recorded}` : 'Aucune séance'}
      onPress={() => onOpen('attendance')}
      p={p}
      style={styles.grow}
    >
      {a.recorded === 0 ? (
        <Muted>Aucune séance cette saison</Muted>
      ) : (
        <>
          <View style={styles.baseline}>
            <Text variant="title" color={p.accent} numeric>{`${a.pct} %`}</Text>
            <Muted>{`${a.attended} sur ${a.recorded}`}</Muted>
          </View>
          <View style={styles.dots}>
            {sessions.slice(roomy ? -RECENT_SESSIONS_ROOMY : -RECENT_SESSIONS).map((s, i) => (
              <View key={i} style={[styles.dot, roomy && styles.dotRoomy, { backgroundColor: sessionColor(s.status, p) }]} />
            ))}
          </View>
        </>
      )}
    </DashboardTile>
  );
}

const FEEDBACK_KEYS = [
  { key: 'physical_form', label: 'Forme' },
  { key: 'rpe', label: 'Intensité' },
  { key: 'pleasure', label: 'Plaisir' },
] as const;

function FeedbackTile({ feedbackRows, feedbackLoading, p, onOpen, roomy = false }: PlayerDashboardProps & { roomy?: boolean }) {
  const recent = feedbackRows.slice(-RECENT_FEEDBACK);
  const lines = FEEDBACK_KEYS.map(({ key, label }) => {
    const values = recent.map((r) => r[key]).filter((v): v is number => v != null);
    const mean = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null;
    return { label, value: mean === null ? '—' : mean.toFixed(1).replace('.', ',') };
  });
  const last = recent[recent.length - 1];
  return (
    <DashboardTile
      title="Ressenti sur 10"
      hint={recent.length > 0 ? `${recent.length} rép.` : undefined}
      summary={last ? lines.map((l) => `${l.label} ${l.value}`).join(', ') : 'Aucun questionnaire rempli'}
      onPress={() => onOpen('feedback')}
      p={p}
      style={styles.grow}
    >
      {feedbackLoading ? (
        <Muted>Chargement…</Muted>
      ) : !last ? (
        <Muted>Aucun questionnaire rempli</Muted>
      ) : (
        <>
          <View style={styles.trio}>
            {lines.map((l) => (
              <View key={l.label} style={styles.trioItem}>
                <Text variant="headline" numeric>{l.value}</Text>
                <Text variant="caption" tone="tertiary" numberOfLines={1}>{l.label}</Text>
              </View>
            ))}
            {roomy && <Text style={styles.trioDate} />}
          </View>
          {roomy ? [...recent].reverse().map((r, i) => (
            <View key={i} style={styles.trio}>
              {FEEDBACK_KEYS.map(({ key }) => (
                <Text key={key} variant="caption" tone="secondary" numeric style={styles.trioItem}>{r[key] ?? '—'}</Text>
              ))}
              <Text variant="caption" tone="tertiary" numberOfLines={1} style={styles.trioDate}>{shortDate(r.date)}</Text>
            </View>
          )) : <Muted>{`Dernière réponse le ${shortDate(last.date)}`}</Muted>}
        </>
      )}
    </DashboardTile>
  );
}

function PainTile({ painReports, p, onOpen, roomy = false }: PlayerDashboardProps & { roomy?: boolean }) {
  const last = painReports[0];
  const zones = last ? last.zones.map((z) => zoneLabel(z.zone)).join(', ') : '';
  return (
    <DashboardTile
      title="Douleurs"
      hint={last ? shortDate(last.reported_at) : undefined}
      summary={last ? `${zones}, intensité ${last.max_intensity} sur 10` : 'Aucune douleur signalée'}
      onPress={() => onOpen('pain')}
      p={p}
      style={styles.grow}
    >
      {last ? (
        <>
          {painReports.slice(0, roomy ? RECENT_PAINS : 1).map((r) => (
            <View key={r.report_group}>
              <Line label={r.zones.map((z) => zoneLabel(z.zone)).join(', ')} value={`${r.max_intensity}/10`} color={INTENSITY_COLORS[r.max_intensity]} />
              {roomy && <Muted>{shortDate(r.reported_at)}</Muted>}
            </View>
          ))}
          <Muted>{`${painReports.length} signalement${painReports.length > 1 ? 's' : ''}`}</Muted>
        </>
      ) : (
        <Muted>Aucune douleur signalée</Muted>
      )}
    </DashboardTile>
  );
}

function MatchesTile({ matches, ratingByMatch, p, onOpen, phone = false, roomy = false }: PlayerDashboardProps & { phone?: boolean; roomy?: boolean }) {
  const count = phone ? RECENT_MATCHES_PHONE : roomy ? RECENT_MATCHES_ROOMY : RECENT_MATCHES;
  const recent = Array.isArray(matches) ? matches.slice(0, count).reverse() : [];
  // Un gardien n'a pas de note : pas de barres vides.
  const rated = recent.some((m) => ratingByMatch.has(m.matchId));
  return (
    <DashboardTile
      title="Derniers matchs"
      hint={recent.length > 0 ? `${rated ? 'note, ' : ''}score, temps de jeu` : undefined}
      summary={recent.length > 0 ? `${recent.length} derniers matchs` : 'Aucun match'}
      onPress={() => onOpen('matches')}
      p={p}
      style={phone ? undefined : styles.matches}
    >
      {matches === null ? (
        <Muted>Chargement…</Muted>
      ) : matches === 'error' ? (
        <Muted>Les matchs ne se chargent pas</Muted>
      ) : recent.length === 0 ? (
        <Muted>Aucun match</Muted>
      ) : (
        <View style={styles.matchRow}>
          {recent.map((m) => {
            const rating = ratingByMatch.get(m.matchId);
            const diff = m.scoreTeam !== null && m.scoreOpponent !== null ? m.scoreTeam - m.scoreOpponent : null;
            const result = diff === null || diff === 0 ? p.text2 : diff > 0 ? p.positive : p.negative;
            return (
              <View key={m.matchId} style={styles.match}>
                {rated && (
                  <>
                    <Text variant="caption" weight="700" numeric>
                      {rating === undefined ? '—' : rating.toFixed(1).replace('.', ',')}
                    </Text>
                    <View style={[styles.track, { backgroundColor: p.surface2 }]}>
                      {rating !== undefined && (
                        <View style={{ height: `${Math.min(100, rating * 10)}%`, backgroundColor: ratingColor(rating, p) }} />
                      )}
                    </View>
                  </>
                )}
                <Text variant="caption" weight="700" color={result} numeric numberOfLines={1}>
                  {diff === null ? '—' : `${m.scoreTeam}-${m.scoreOpponent}`}
                </Text>
                <Text variant="caption" tone="tertiary" numeric numberOfLines={1}>{formatPlayTime(m.timePlayed)}</Text>
              </View>
            );
          })}
        </View>
      )}
    </DashboardTile>
  );
}

function EventsTile({ events, p, onOpen }: PlayerDashboardProps) {
  return (
    <DashboardTile
      title="Suivi"
      hint={events.length > 0 ? String(events.length) : undefined}
      summary={events.length > 0 ? events.slice(0, 2).map((e) => `${e.label} le ${shortDate(e.date)}`).join(', ') : 'Aucun événement'}
      onPress={() => onOpen('events')}
      p={p}
      style={styles.grow}
    >
      {events.length === 0 ? (
        <Muted>Aucun événement</Muted>
      ) : (
        events.slice(0, 2).map((e) => (
          <View key={e.id}>
            <Text variant="callout" tone="secondary" numberOfLines={1}>{e.label}</Text>
            <Muted>{shortDate(e.date)}</Muted>
          </View>
        ))
      )}
    </DashboardTile>
  );
}

function TestsTile({ playerId, p, onOpen }: PlayerDashboardProps) {
  const { series, loading } = usePlayerTests(playerId, false);
  return (
    <DashboardTile
      title="Tests"
      summary={series.length > 0
        ? series.slice(0, 2).map((s) => `${s.type.label} ${formatTestValueWithUnit(s.latest.value, s.type)}`).join(', ')
        : 'Aucun test physique'}
      onPress={() => onOpen('tests')}
      p={p}
      style={styles.grow}
    >
      {loading ? (
        <Muted>Chargement…</Muted>
      ) : series.length === 0 ? (
        <Muted>Aucun test physique</Muted>
      ) : (
        series.slice(0, 2).map((s) => (
          <View key={s.type.id}>
            <Text variant="callout" weight="700" numeric numberOfLines={1}>
              {formatTestValueWithUnit(s.latest.value, s.type)}
            </Text>
            <Text variant="caption" tone="tertiary" numberOfLines={1}>{s.type.label}</Text>
          </View>
        ))
      )}
    </DashboardTile>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { flexGrow: 1 },
  profileTitle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  content: { flexGrow: 1, padding: 10, gap: 10 },

  contentPhone: { padding: 8, gap: 8, paddingBottom: 12 },
  pairPhone: { flexDirection: 'row', gap: 8 },

  top: { flexDirection: 'row', flexGrow: 1, gap: 10 },
  side: { gap: 10 },
  sideHalf: { flexGrow: 1, gap: 10 },
  bottom: { flexDirection: 'row', gap: 10 },
  bottomTiles: { flex: 1, flexDirection: 'row', gap: 10 },
  stack: { gap: 10 },
  pair: { flexDirection: 'row', gap: 10 },

  tile: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  // `flexShrink` et `minWidth` : à trois sur un téléphone, les briques se serrent au lieu de déborder.
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 0 },
  profile: { flexGrow: 1, flexShrink: 1 },
  matches: { flex: 1 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hint: { flex: 1, textAlign: 'right' },

  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  dot: { width: 10, height: 10, borderRadius: 3 },
  dotRoomy: { width: 16, height: 16, borderRadius: 4 },
  trio: { flexDirection: 'row' },
  trioItem: { flex: 1 },
  trioDate: { width: 56, textAlign: 'right' },

  matchRow: { flexDirection: 'row', gap: 6 },
  match: { flex: 1, alignItems: 'center', maxWidth: 80 },
  track: { height: 34, width: 18, borderRadius: 4, overflow: 'hidden', justifyContent: 'flex-end', marginVertical: 2 },
});
