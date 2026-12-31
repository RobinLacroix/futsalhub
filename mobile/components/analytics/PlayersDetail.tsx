/** Section Joueurs de l'Analyse : un sous-onglet par question, le tableau en premier. */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { dataColor } from '../../lib/design/tokens';
import type { MatchEvents } from '../../lib/matchInsights';
import type { Match, MatchEvent } from '../../types';
import { PlayerLink } from '../players/PlayerLink';
import { EmptyState, Text } from '../ui';
import { totalShots } from './aggregate';
import { ClubTrainingSection } from './ClubTrainingSection';
import { Muted, Panel, Segmented, decimal, type LayoutSize } from './dashboardUi';
import { PlayerScatter } from './PlayerScatter';
import { abbrevName, type PlayerStats } from './playerStats';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { PlayingTimeTrendChart } from './PlayingTimeTrendChart';
import { SeasonInsight } from './SeasonInsights';

const TABS = [
  { key: 'stats', label: 'Statistiques' },
  { key: 'tops', label: 'Classements' },
  { key: 'compare', label: 'Comparer' },
  { key: 'onOff', label: 'Avec / sans' },
  { key: 'time', label: 'Temps de jeu' },
  { key: 'club', label: 'Formation du club' },
] as const;
export type PlayersTab = (typeof TABS)[number]['key'];

export interface PlayersDetailProps {
  size: LayoutSize;
  /** Tenu par l'écran : passer par une autre section garde le sous-onglet. */
  tab: PlayersTab;
  onTab: (tab: PlayersTab) => void;
  players: PlayerStats[];
  fieldPlayers: PlayerStats[];
  matches: Match[];
  eventsByMatch: Record<string, MatchEvent[]>;
  filteredMatchIds: Set<string>;
  matchEvents: MatchEvents[];
  nameOf: (id: string) => string | null;
  /** Équipe senior seulement : suivi des joueurs formés au club. */
  clubTraining: { teamId: string; canEdit: boolean; sheetPlayerIds: string[] } | null;
}

export function PlayersDetail(props: PlayersDetailProps) {
  const { size, players, fieldPlayers, matches, eventsByMatch, filteredMatchIds, matchEvents, nameOf, clubTraining, onTab } = props;
  const { space } = useTheme().theme;
  const tab = props.tab === 'club' && !clubTraining ? 'stats' : props.tab;
  return (
    <View style={styles.stack}>
      <Segmented label="Vue des joueurs" value={tab} onChange={onTab} options={TABS.filter((t) => t.key !== 'club' || clubTraining)} />
      {tab === 'stats' && (
        <PlayerStatsPanel rows={players} emptyDescription={filteredMatchIds.size === 0 ? 'Aucun match ne correspond aux filtres.' : 'Aucun match enregistré avec le Tracker.'} />
      )}
      {tab === 'tops' && <Tops players={players} size={size} />}
      {tab === 'compare' && (fieldPlayers.length > 0
        ? <PlayerScatter rows={fieldPlayers} />
        : <EmptyState icon="people-outline" title="Aucun joueur" description="Aucune statistique sur cette sélection." compact />)}
      {tab === 'onOff' && <Panel title="Avec et sans le joueur"><SeasonInsight kind="onOff" matches={matchEvents} nameOf={nameOf} /></Panel>}
      {tab === 'time' && <PlayingTime {...props} />}
      {tab === 'club' && clubTraining && (
        // La section porte ses propres marges latérales, prévues pour une page pleine largeur.
        <View style={{ marginHorizontal: -space.lg }}>
          <ClubTrainingSection key={clubTraining.teamId} {...clubTraining} matches={matches} eventsByMatch={eventsByMatch} />
        </View>
      )}
    </View>
  );
}

// ─── Classements ──────────────────────────────────────────────────────────────

const TOP = 5;
/** Sous ce nombre de tirs, un but suffit à classer un joueur premier. */
const MIN_SHOTS = 10;

type IconName = keyof typeof Ionicons.glyphMap;
interface TopItem { playerId: string; name: string; value: string; sub?: string; valueColor?: string }

function topItems(players: PlayerStats[], score: (p: PlayerStats) => number, format: (p: PlayerStats) => Omit<TopItem, 'playerId' | 'name'>): TopItem[] {
  return players
    .filter((p) => score(p) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, TOP)
    .map((p) => ({ playerId: p.playerId, name: abbrevName(p.playerName), ...format(p) }));
}

const BASIS: Record<LayoutSize, `${number}%`> = { phone: '100%', medium: '45%', wide: '30%' };

function Tops({ players, size }: { players: PlayerStats[]; size: LayoutSize }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const rate = (p: PlayerStats) => Math.round((p.goals / totalShots(p)) * 100);
  const lists: { title: string; icon: IconName; items: TopItem[] }[] = [
    { title: 'Meilleures notes', icon: 'star-outline', items: topItems(players, (p) => p.avgRating ?? 0, (p) => ({ value: decimal(p.avgRating ?? 0), valueColor: dataColor(theme, p.avgRating ?? 0, 5, 1.5) })) },
    { title: 'Buteurs', icon: 'football-outline', items: topItems(players, (p) => p.goals, (p) => ({ value: String(p.goals) })) },
    { title: 'Passes décisives', icon: 'share-social-outline', items: topItems(players, (p) => p.assist, (p) => ({ value: String(p.assist) })) },
    { title: 'Récupérations', icon: 'refresh-outline', items: topItems(players, (p) => p.recovery, (p) => ({ value: String(p.recovery) })) },
    { title: '+/- buts', icon: 'trending-up-outline', items: topItems(players, (p) => p.plusMinusGoals, (p) => ({ value: `+${p.plusMinusGoals}` })) },
    {
      title: `Efficacité (${MIN_SHOTS} tirs et plus)`, icon: 'locate-outline',
      items: topItems(players.filter((p) => totalShots(p) >= MIN_SHOTS), rate, (p) => ({ value: `${rate(p)} %`, sub: `${p.goals} sur ${totalShots(p)}` })),
    },
  ];
  if (players.length === 0) return <EmptyState icon="star-outline" title="Aucune statistique" description="Aucun joueur sur cette sélection." compact />;
  return (
    <View style={styles.cards}>
      {lists.map((list, i) => (
        <Panel key={list.title} title={list.title} hint={<Ionicons name={list.icon} size={17} color={c.chartSeries[i]} />} style={{ flexGrow: 1, flexShrink: 1, flexBasis: BASIS[size] }}>
          {list.items.length === 0 ? <Muted>Pas encore de données</Muted> : (
            <View>
              {list.items.map((item, rank) => (
                <View key={item.playerId} style={[styles.top, rank > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border.strong }]}>
                  <Text variant="caption" tone="secondary" numeric style={styles.rank}>{rank + 1}</Text>
                  <PlayerLink playerId={item.playerId} name={item.name} style={styles.flex}>
                    <Text variant="callout" weight={rank === 0 ? '700' : undefined} numberOfLines={1}>{item.name}</Text>
                  </PlayerLink>
                  {item.sub && <Muted>{item.sub}</Muted>}
                  <Text variant="callout" weight="700" color={item.valueColor} numeric>{item.value}</Text>
                </View>
              ))}
            </View>
          )}
        </Panel>
      ))}
    </View>
  );
}

// ─── Temps de jeu ─────────────────────────────────────────────────────────────

function PlayingTime({ size, players, matches, eventsByMatch, filteredMatchIds }: PlayersDetailProps) {
  const c = useTheme().theme.colors;
  const [picked, setPicked] = useState('');
  const ranked = useMemo(() => players.filter((p) => p.totalTimeSeconds > 0).sort((a, b) => b.totalTimeSeconds - a.totalTimeSeconds), [players]);
  if (ranked.length === 0) return <EmptyState icon="time-outline" title="Aucun temps de jeu" description="Aucun match suivi en direct sur cette sélection." compact />;
  const selected = ranked.find((p) => p.playerId === picked) ?? ranked[0];
  const max = ranked[0].totalTimeSeconds;
  const wide = size === 'wide';

  const chart = (
    <Panel
      title={selected.playerName} style={wide && styles.chart}
      hint={<PlayerLink playerId={selected.playerId} name={`Fiche de ${selected.playerName}`}><Text variant="callout" weight="600" tone="accent">Voir sa fiche</Text></PlayerLink>}
    >
      <PlayingTimeTrendChart matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} playerId={selected.playerId} />
    </Panel>
  );
  const list = (
    <Panel title="Temps de jeu total" hint="minutes, par match joué" style={wide && styles.list}>
      <View>
        {ranked.map((p) => {
          const active = p.playerId === selected.playerId;
          const total = Math.round(p.totalTimeSeconds / 60);
          const average = Math.round(p.totalTimeSeconds / 60 / Math.max(1, p.matchesPlayed));
          return (
            <Pressable
              key={p.playerId}
              onPress={() => { haptics.select(); setPicked(p.playerId); }}
              accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={`${p.playerName}, ${total} minutes, ${average} par match`}
              style={[styles.time, active && { backgroundColor: c.accent.subtle }]}
            >
              <Text variant="callout" weight={active ? '700' : undefined} tone={active ? 'accent' : 'primary'} numberOfLines={1} style={styles.timeName}>{abbrevName(p.playerName)}</Text>
              <View style={[styles.timeTrack, { backgroundColor: c.bg.sunken }]}>
                <View style={{ width: `${(p.totalTimeSeconds / max) * 100}%`, height: '100%', backgroundColor: c.chartSeries[0] }} />
              </View>
              <Text variant="callout" weight="700" numeric style={styles.timeValue}>{total}</Text>
              <Text variant="callout" tone="secondary" numeric style={styles.timeValue}>{average}</Text>
            </Pressable>
          );
        })}
      </View>
    </Panel>
  );
  // Empilés, la courbe passe devant : sinon le choix d'un joueur change un graphique hors de l'écran.
  return wide ? <View style={styles.columns}>{list}{chart}</View> : <View style={styles.stack}>{chart}{list}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  list: { flex: 2, minWidth: 0 },
  chart: { flex: 3, minWidth: 0 },

  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  rank: { width: 14 },

  time: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, borderRadius: 8, paddingHorizontal: 8, marginHorizontal: -8 },
  timeName: { width: 116 },
  timeTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  timeValue: { width: 34, textAlign: 'right' },
});
