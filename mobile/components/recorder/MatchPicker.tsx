/**
 * Choix du match à suivre, commun aux deux recorders. Le match du jour, ou le prochain,
 * est proposé d'abord ; un match déjà saisi mène à son rapport, et sa saisie ne se
 * rouvre que par un bouton dédié. Jumeau web : `app/webapp/tracker/matchrecorder/components/MatchPicker.tsx`.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useActiveSeason } from '../../contexts/ActiveSeasonContext';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import type { Match } from '../../types';
import { RESULT_LETTER, Segmented, useResultColors } from '../analytics/dashboardUi';
import { Block, Muted, useLayoutSize } from '../dashboard/bricks';
import { norm } from '../sessions/sessionUi';
import { Button, EmptyState, Text } from '../ui';
import { SkeletonList } from '../ui/Skeleton';

export interface MatchPickerProps {
  matches: Match[];
  loading: boolean;
  onSelect: (id: string) => void;
}

const DAY = 24 * 60 * 60 * 1000;
const ALL = 'Toutes';
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysUntil = (m: Match) => Math.round((startOfDay(new Date(m.date)) - startOfDay(new Date())) / DAY);
const isRecorded = (m: Match) => (m.score_team ?? 0) > 0 || (m.score_opponent ?? 0) > 0;
const nameOf = (m: Match) => m.title || m.opponent_team || 'Match sans titre';
const shortDate = (m: Match) => new Date(m.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const longDate = (m: Match) => {
  const d = new Date(m.date);
  return `${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};
const countdown = (days: number) => (days === 0 ? "Aujourd'hui" : days === 1 ? 'Demain' : `Dans ${days} jours`);
const outcome = (m: Match) => (m.score_team > m.score_opponent ? 'W' : m.score_team < m.score_opponent ? 'L' : 'D');

export function MatchPicker({ matches, loading, onSelect }: MatchPickerProps) {
  const router = useRouter();
  const c = useTheme().theme.colors;
  const resultColors = useResultColors();
  const { activeSeason } = useActiveSeason();
  const { size, onLayout } = useLayoutSize();
  const [query, setQuery] = useState('');
  const [competition, setCompetition] = useState(ALL);

  const { today, upcoming, missing, recorded } = useMemo(() => {
    const dated = matches.filter((m) => m.date && (!m.season || m.season === activeSeason)).sort((a, b) => +new Date(a.date) - +new Date(b.date));
    return {
      today: dated.filter((m) => daysUntil(m) === 0),
      upcoming: dated.filter((m) => daysUntil(m) > 0),
      missing: dated.filter((m) => daysUntil(m) < 0 && !isRecorded(m)).reverse(),
      recorded: dated.filter((m) => daysUntil(m) < 0 && isRecorded(m)).reverse(),
    };
  }, [matches, activeSeason]);

  if (loading) return <SkeletonList rows={4} />;
  if (today.length + upcoming.length + missing.length + recorded.length === 0) {
    return <EmptyState icon="calendar-outline" title="Aucun match cette saison" description="Crée d'abord un match dans le calendrier pour pouvoir le suivre en direct." />;
  }

  const featured = today.length > 0 ? today : upcoming.slice(0, 1);
  const later = today.length > 0 ? upcoming : upcoming.slice(1);
  const competitions = [...new Set(recorded.flatMap((m) => (m.competition ? [m.competition] : [])))].sort();
  const shown = recorded.filter((m) => (competition === ALL || m.competition === competition) && norm(`${nameOf(m)} ${m.opponent_team ?? ''}`).includes(norm(query)));
  const select = (m: Match) => { haptics.select(); onSelect(m.id); };
  const openReport = (m: Match) => { haptics.select(); router.push(`/(tabs)/tracker/match-report/${m.id}`); };

  const row = (m: Match, action: string) => (
    <Pressable
      key={m.id} onPress={() => select(m)} accessibilityRole="button" accessibilityLabel={`${action} ${nameOf(m)}, ${shortDate(m)}`}
      style={({ pressed }) => [styles.row, { borderTopColor: c.border.subtle, opacity: pressed ? 0.5 : 1 }]}
    >
      <View style={styles.flex}>
        <Text variant="body" weight="600" numberOfLines={1}>{nameOf(m)}</Text>
        <Muted numberOfLines={1}>{[shortDate(m), m.competition].filter(Boolean).join(', ')}</Muted>
      </View>
      <Text variant="callout" weight="600" tone="accent">{action}</Text>
    </Pressable>
  );
  const head = (title: string, count: number) => <View style={styles.head}><Text variant="headline" accessibilityRole="header">{title}</Text>{count > 0 && <Muted>{count}</Muted>}</View>;

  const hero = featured.map((m) => {
    const days = daysUntil(m);
    return (
      <Block key={m.id} style={[styles.hero, size === 'wide' && styles.heroWide, days === 0 && { borderColor: c.accent.default }]}>
        <View style={size === 'wide' && styles.flex}>
          <Text variant="callout" weight="700" tone="accent">{countdown(days)}</Text>
          <Text variant="title" numberOfLines={2}>{nameOf(m)}</Text>
          <Text variant="callout" tone="secondary">{[m.competition, longDate(m), m.location].filter(Boolean).join(', ')}</Text>
        </View>
        {isRecorded(m) ? (
          <View style={styles.actions}>
            <Text variant="title" numeric>{m.score_team} - {m.score_opponent}</Text>
            <Button label="Saisie" variant="secondary" onPress={() => select(m)} />
            <Button label="Rapport" onPress={() => openReport(m)} />
          </View>
        ) : <Button label="Enregistrer ce match" size="lg" block={size !== 'wide'} onPress={() => select(m)} />}
      </Block>
    );
  });
  const pending = (
    <View style={[styles.stack, size === 'wide' && styles.left]}>
      {missing.length > 0 && <Block style={[styles.list, { borderColor: c.warning.default }]}>{head('Joués, sans score', missing.length)}{missing.map((m) => row(m, 'Saisir'))}</Block>}
      <Block style={styles.list}>
        {head(featured.length > 0 ? 'Ensuite' : 'À venir', later.length)}
        {later.length === 0 ? <Muted style={styles.empty}>Aucun {featured.length > 0 ? 'autre ' : ''}match au calendrier.</Muted> : later.map((m) => row(m, 'Enregistrer'))}
      </Block>
    </View>
  );
  const done = (
    <Block style={[styles.list, size === 'wide' && styles.rightColumn]}>
      {head('Déjà saisis', recorded.length)}
      {recorded.length === 0 ? <Muted style={styles.empty}>Aucun match saisi cette saison.</Muted> : (
        <View style={styles.filters}>
          {competitions.length > 1 && <Segmented label="Compétition" value={competition} onChange={setCompetition} options={[ALL, ...competitions].map((x) => ({ key: x, label: x }))} />}
          <TextInput
            value={query} onChangeText={setQuery} placeholder="Chercher un adversaire" placeholderTextColor={c.text.secondary} accessibilityLabel="Chercher un adversaire" clearButtonMode="while-editing" autoCorrect={false}
            style={[styles.search, { borderColor: c.border.strong, backgroundColor: c.bg.surface, color: c.text.primary }]}
          />
        </View>
      )}
      {recorded.length > 0 && shown.length === 0 && <Muted style={styles.empty}>Aucun match ne correspond.</Muted>}
      {shown.map((m) => (
        <View key={m.id} style={[styles.row, { borderTopColor: c.border.subtle }]}>
          <Pressable onPress={() => openReport(m)} accessibilityRole="button" accessibilityLabel={`Rapport de ${nameOf(m)}, ${m.score_team} à ${m.score_opponent}`} style={({ pressed }) => [styles.recorded, { opacity: pressed ? 0.5 : 1 }]}>
            <View style={styles.flex}>
              <Text variant="body" weight="600" numberOfLines={1}>{nameOf(m)}</Text>
              <Muted numberOfLines={1}>{[shortDate(m), m.competition].filter(Boolean).join(', ')}</Muted>
            </View>
            <Text variant="body" weight="700" numeric><Text variant="body" weight="700" color={resultColors[outcome(m)]}>{RESULT_LETTER[outcome(m)]}</Text> {m.score_team}-{m.score_opponent}</Text>
          </Pressable>
          <Pressable onPress={() => select(m)} accessibilityRole="button" accessibilityLabel={`Rouvrir la saisie de ${nameOf(m)}`} style={({ pressed }) => [styles.reopen, { opacity: pressed ? 0.5 : 1 }]}>
            <Text variant="callout" tone="secondary">Saisie</Text>
          </Pressable>
        </View>
      ))}
    </Block>
  );

  return (
    <View onLayout={onLayout} style={styles.stack}>
      {hero}
      {size === 'wide' ? <View style={styles.columns}>{pending}{done}</View> : <>{pending}{done}</>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 10 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  left: { flex: 2, minWidth: 0 },
  rightColumn: { flex: 3 },
  hero: { gap: 14, paddingHorizontal: 16, paddingVertical: 16 },
  heroWide: { flexDirection: 'row', alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  list: { gap: 0, paddingHorizontal: 14, paddingBottom: 2 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingBottom: 8 },
  filters: { gap: 8, paddingBottom: 10 },
  search: { height: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  empty: { paddingBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth },
  recorded: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 },
  reopen: { minHeight: 44, minWidth: 52, alignItems: 'flex-end', justifyContent: 'center' },
});
