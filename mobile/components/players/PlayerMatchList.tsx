/** Espace joueur, « Mes stats » : ses chiffres match par match. */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import {
  formatCards,
  formatLiveDetail,
  formatPlayTime,
  getPlayerMatchStats,
  type PlayerMatchStat,
} from '../../lib/services/playerMatchStats';
import type { MatchTypeFilter } from '../../lib/services/players';
import { Badge, Button, EmptyState, SkeletonList, Text } from '../ui';

const PREVIEW = 5;

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export interface PlayerMatchListProps {
  playerId: string;
  teamId: string | null;
  filter: MatchTypeFilter;
  season?: string;
}

export function PlayerMatchList({ playerId, teamId, filter, season }: PlayerMatchListProps) {
  const [matches, setMatches] = useState<PlayerMatchStat[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setMatches(null);
    setFailed(false);
    setExpanded(false);
    if (!teamId) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    getPlayerMatchStats(playerId, teamId, filter, season)
      .then((rows) => { if (!cancelled) setMatches(rows); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [playerId, teamId, filter, season, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (failed) {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title="Tes matchs ne se chargent pas"
        action={{ label: 'Réessayer', onPress: retry }}
        compact
      />
    );
  }
  if (!matches) return <SkeletonList rows={3} />;
  if (matches.length === 0) {
    return (
      <EmptyState
        icon="football-outline"
        title="Aucun match"
        description="Tes chiffres apparaîtront ici après ton premier match."
        compact
      />
    );
  }

  const visible = expanded ? matches : matches.slice(0, PREVIEW);
  return (
    <View>
      {visible.map((m, i) => (
        <MatchRow key={m.matchId} match={m} first={i === 0} />
      ))}
      {matches.length > PREVIEW && (
        <Button
          label={expanded ? 'Réduire' : `Voir les ${matches.length} matchs`}
          icon={expanded ? 'chevron-up' : 'chevron-down'}
          variant="ghost"
          size="sm"
          onPress={() => setExpanded((v) => !v)}
        />
      )}
    </View>
  );
}

export function MatchRow({ match: m, first }: { match: PlayerMatchStat; first: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const detail = formatLiveDetail(m);
  const hasScore = m.scoreTeam !== null && m.scoreOpponent !== null;
  const cells = [
    { label: 'Temps', value: formatPlayTime(m.timePlayed), spoken: m.timePlayed === null ? 'non relevé' : undefined },
    { label: 'Buts', value: String(m.goals) },
    { label: 'Passes déc.', value: String(m.assists) },
    { label: 'Cartons', value: formatCards(m) },
  ];

  return (
    <View
      style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border.subtle }]}
      accessible
      accessibilityLabel={[
        `${fmtDate(m.date)}, ${m.opponent}`,
        hasScore ? `score ${m.scoreTeam} à ${m.scoreOpponent}` : 'score non saisi',
        ...cells.map((s) => `${s.label} : ${s.spoken ?? s.value}`),
        detail,
        m.mvp && 'élu MVP',
      ].filter(Boolean).join(', ')}
    >
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="body" weight="700" numberOfLines={1}>{m.opponent}</Text>
          <Text variant="caption" tone="tertiary" numberOfLines={1}>
            {fmtDate(m.date)}{m.competition ? ` · ${m.competition}` : ''}
          </Text>
        </View>
        {m.mvp && <Badge label="MVP" tone="positive" size="sm" />}
        <Text variant="headline" numeric>{hasScore ? `${m.scoreTeam} - ${m.scoreOpponent}` : '—'}</Text>
      </View>
      <View style={[styles.cells, { backgroundColor: c.bg.sunken }]}>
        {cells.map((s) => (
          <View key={s.label} style={styles.cell}>
            <Text variant="body" weight="700" numeric numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
            <Text variant="caption" tone="tertiary" numberOfLines={1}>{s.label}</Text>
          </View>
        ))}
      </View>
      {detail && <Text variant="caption" tone="secondary">{detail}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { paddingVertical: 12, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cells: { flexDirection: 'row', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 4 },
  cell: { flex: 1, alignItems: 'center', gap: 1, paddingHorizontal: 2 },
});
