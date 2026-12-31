/** Fiche joueur : ses chiffres sur un match. */
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import {
  formatCards,
  formatLiveDetail,
  formatPlayTime,
  type PlayerMatchStat,
} from '../../lib/services/playerMatchStats';
import { Badge, Text } from '../ui';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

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
