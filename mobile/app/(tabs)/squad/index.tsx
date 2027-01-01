/**
 * Effectif : la liste des joueurs, avec deux jeux de colonnes (séances ou matchs), puis
 * les briques de séance. En paysage sur tablette, elles passent à droite de la liste.
 */

import { useCallback, useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, ScrollView, Alert, Pressable } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useRouter, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsTablet } from '../../../hooks/useIsTablet';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../contexts/ActiveTeamContext';
import { useActiveSeason } from '../../../contexts/ActiveSeasonContext';
import {
  getPlayersByTeam,
  deletePlayer,
  getSquadBulkStats,
  type MatchTypeFilter,
  type PlayerSquadStat,
} from '../../../lib/services/players';
import { getFeedbackPlayerIds, markPlayerFeedbackRead } from '../../../lib/services/notifications';
import { haptics } from '../../../lib/design/haptics';
import { Text, Button, ChipGroup, EmptyState, SkeletonTable, type ChipOption } from '../../../components/ui';
import { lightColors, type ThemeColors } from '../../../lib/design/tokens';
import { layoutSize } from '../../../components/dashboard/bricks';
import { ClubTrainedMark } from '../../../components/players/ClubTrainedMark';
import { SquadSessionTiles } from '../../../components/squad/SquadSessionTiles';
import { buildSquadSessions } from '../../../components/squad/sessionStats';
import { usePlusMinus, useSquadSessionData } from '../../../components/squad/useSquadExtras';
import { positionRank, positionStyle } from '../../../components/players/positions';
import { encodePlayerOrder } from '../../../components/players/PlayerSwitcher';
import type { Player } from '../../../types';

// ─── Modèle de tri ────────────────────────────────────────────────────────────

type Columns = 'seances' | 'matchs';
type StatKey =
  | 'seances' | 'attendance' | 'form' | 'absent' | 'late'
  | 'matches' | 'goals' | 'assists' | 'mvp' | 'plusMinus';
type SortKey = 'name' | 'position' | StatKey;
type SortDir = 'asc' | 'desc';

const FILTERS: readonly ChipOption<MatchTypeFilter>[] = [
  { value: 'all', label: 'Tous' },
  { value: 'Championnat', label: 'Championnat' },
  { value: 'Coupe', label: 'Coupe' },
  { value: 'Amical', label: 'Amical' },
];

/** Deux jeux de colonnes. `label` reste court : la largeur est de 42 pt sur téléphone. */
const COLUMN_SETS: Record<Columns, { key: StatKey; label: string; full: string }[]> = {
  seances: [
    { key: 'seances', label: 'SÉA', full: 'séances suivies' },
    { key: 'attendance', label: 'PRÉS', full: 'part des séances suivies' },
    { key: 'form', label: 'FORME', full: 'forme physique sur 10, 5 dernières séances' },
    { key: 'absent', label: 'ABS', full: 'absences' },
    { key: 'late', label: 'RET', full: 'retards' },
  ],
  matchs: [
    { key: 'matches', label: 'MAT', full: 'matchs' },
    { key: 'goals', label: 'BUT', full: 'buts' },
    { key: 'assists', label: 'PD', full: 'passes décisives' },
    { key: 'mvp', label: 'MVP', full: 'MVP' },
    { key: 'plusMinus', label: '+/−', full: 'plus-moins, joueur sur le terrain' },
  ],
};

const COL_POS = 52;
const COL_STAT_PHONE = 42;
const COL_STAT_TABLET = 60;
const ROW_HEIGHT = 50;

export default function SquadScreen() {
  const router = useRouter();
  const isTablet = useIsTablet();
  const [width, setWidth] = useState(0);
  const size = layoutSize(width);
  const colStat = size === 'phone' ? COL_STAT_PHONE : COL_STAT_TABLET;
  const { theme } = useTheme();
  const c = theme.colors;
  const { activeTeamId, canEditActiveTeam } = useActiveTeam();
  const { activeSeason } = useActiveSeason();

  const [players, setPlayers] = useState<Player[]>([]);
  const [stats, setStats] = useState<Record<string, PlayerSquadStat>>({});
  const [columns, setColumns] = useState<Columns>('seances');
  const [filter, setFilter] = useState<MatchTypeFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackPlayerIds, setFeedbackPlayerIds] = useState<Set<string>>(new Set());

  // ── Chargement ────────────────────────────────────────────────────────────

  const loadPlayers = useCallback(async () => {
    if (!activeTeamId) {
      setPlayers([]);
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const roster = await getPlayersByTeam(activeTeamId);
      // Les joueurs partis quittent l'effectif affiché mais gardent leur historique.
      setPlayers(roster.filter((p) => p.status !== 'left'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
      setPlayers([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTeamId]);

  const loadStats = useCallback(async () => {
    if (!activeTeamId) return;
    setStatsLoading(true);
    try {
      setStats(await getSquadBulkStats(activeTeamId, filter, activeSeason));
    } catch {
      /* non bloquant : le tableau reste lisible sans les stats */
    } finally {
      setStatsLoading(false);
    }
  }, [activeTeamId, filter, activeSeason]);

  useEffect(() => {
    setLoading(true);
    loadPlayers();
  }, [loadPlayers]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useFocusEffect(
    useCallback(() => {
      getFeedbackPlayerIds().then((ids) => setFeedbackPlayerIds(new Set(ids)));
    }, [])
  );

  const { trainings, feedback, state: sessionState, refresh: refreshSessions } = useSquadSessionData(activeTeamId, activeSeason);
  const sessions = useMemo(() => buildSquadSessions(players.map((p) => p.id), trainings, feedback), [players, trainings, feedback]);
  const plusMinus = usePlusMinus(activeTeamId, activeSeason, filter, columns === 'matchs');

  /** Valeur d'une colonne, `null` quand elle est inconnue ou pas encore chargée. */
  const statOf = useCallback((id: string, key: StatKey): number | null => {
    const session = sessionState === 'ready' ? sessions.byPlayer.get(id) : undefined;
    const match = stats[id];
    switch (key) {
      case 'seances': return session?.sessions ?? null;
      case 'attendance': return session?.attendance ?? null;
      case 'form': return session?.form ?? null;
      case 'absent': return session?.absent ?? null;
      case 'late': return session?.late ?? null;
      case 'plusMinus': return plusMinus?.get(id) ?? null;
      default: return match?.[key] ?? 0;
    }
  }, [sessions, sessionState, stats, plusMinus]);

  const switchColumns = (next: Columns) => {
    if (next === columns) return;
    haptics.select();
    setColumns(next);
    // Le tri portait sur une colonne qui vient de disparaître.
    if (sortKey !== 'name' && sortKey !== 'position') { setSortKey('name'); setSortDir('asc'); }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPlayers();
    loadStats();
    void refreshSessions();
  }, [loadPlayers, loadStats, refreshSessions]);

  // ── Tri ───────────────────────────────────────────────────────────────────

  const toggleSort = (key: SortKey) => {
    haptics.select();
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      // Un nom se lit de A à Z, une performance du meilleur au moins bon.
      setSortDir(key === 'name' || key === 'position' ? 'asc' : 'desc');
    }
  };

  const sortedPlayers = useMemo(() => {
    return [...players].sort((a, b) => {
      if (sortKey === 'name') {
        const va = `${a.last_name} ${a.first_name}`;
        const vb = `${b.last_name} ${b.first_name}`;
        return sortDir === 'asc' ? va.localeCompare(vb, 'fr') : vb.localeCompare(va, 'fr');
      }
      const va = sortKey === 'position' ? positionRank(a.position) : statOf(a.id, sortKey);
      const vb = sortKey === 'position' ? positionRank(b.position) : statOf(b.id, sortKey);
      // Une valeur inconnue reste en bas, quel que soit le sens.
      if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
      return sortDir === 'asc' ? va - vb : vb - va;
    });
  }, [players, statOf, sortKey, sortDir]);

  const removePlayer = useCallback(
    (player: Player, close: () => void) => {
      if (!canEditActiveTeam) {
        close();
        return;
      }
      Alert.alert(
        'Retirer ce joueur ?',
        `${player.first_name} ${player.last_name} passera en « Parti » et quittera l'effectif actif.\n\n` +
          `Son historique est conservé : buts, présences et matchs restent dans les statistiques collectives. ` +
          `C'est la bonne pratique — une suppression définitive ferait perdre ces données.`,
        [
          { text: 'Annuler', style: 'cancel', onPress: close },
          {
            text: 'Marquer « Parti »',
            style: 'destructive',
            onPress: async () => {
              try {
                await deletePlayer(player.id);
                setPlayers((prev) => prev.filter((p) => p.id !== player.id));
                haptics.success();
                close();
              } catch (e) {
                haptics.error();
                setError(e instanceof Error ? e.message : 'Erreur');
              }
            },
          },
        ]
      );
    },
    [canEditActiveTeam]
  );

  // ── États non nominaux ────────────────────────────────────────────────────

  if (!activeTeamId) {
    return (
      <View style={[styles.root, { backgroundColor: c.bg.canvas }]}>
        <EmptyState
          icon="people-outline"
          title="Aucune équipe sélectionnée"
          description="Choisissez une équipe depuis l'accueil pour voir son effectif."
          action={{ label: "Aller à l'accueil", onPress: () => router.push('/(tabs)/') }}
        />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.root, { backgroundColor: c.bg.canvas }]}>
        <EmptyState
          icon="alert-circle-outline"
          tone="negative"
          title="Effectif indisponible"
          description={error}
          action={{ label: 'Réessayer', onPress: onRefresh }}
        />
      </View>
    );
  }

  // ── En-tête de colonne triable ────────────────────────────────────────────

  const sortHeader = (
    key: SortKey,
    label: string,
    fullLabel: string,
    width: number | 'flex',
    align: 'left' | 'center'
  ) => {
    const active = sortKey === key;
    return (
      <Pressable
        key={key}
        onPress={() => toggleSort(key)}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`Trier par ${fullLabel}${
          active ? `, actuellement ${sortDir === 'asc' ? 'croissant' : 'décroissant'}` : ''
        }`}
        hitSlop={{ top: 10, bottom: 10 }}
        style={[
          styles.headCell,
          align === 'center' && styles.headStat,
          width === 'flex' ? styles.flex : { width },
          align === 'center' ? styles.center : null,
        ]}
      >
        <Text variant="tableHeader" tone={active ? 'accent' : 'secondary'} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {label}
        </Text>
        {active && (
          <Ionicons
            name={sortDir === 'asc' ? 'arrow-up' : 'arrow-down'}
            size={9}
            color={c.accent.default}
          />
        )}
      </Pressable>
    );
  };

  const tiles = <SquadSessionTiles sessions={sessions} players={players} state={sessionState} size={size} />;

  // ── Rendu ─────────────────────────────────────────────────────────────────

  return (
    <View style={[styles.root, { backgroundColor: c.bg.canvas }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* Barre d'actions iPad : le Stack ne rend pas de header sur tablette,
          ces actions n'ont donc pas d'autre emplacement possible. */}
      {isTablet && (
        <View
          style={[
            styles.tabletBar,
            { backgroundColor: c.bg.surface, borderBottomColor: c.border.subtle, gap: theme.space.md },
          ]}
        >
          <Text variant="title" style={styles.flex}>
            Effectif
          </Text>
          {/* La planification de saison est une fonction des équipes, pas de
              l'effectif (arbitré le 2026-08-03). Son accès vit dans l'écran
              Équipes, et uniquement là : le raccourci qui existait ici était
              le seul point où iPhone et iPad divergeaient. */}
          {canEditActiveTeam && (
            <>
              <Button
                label="Cycle en cours"
                icon="flag-outline"
                variant="secondary"
                size="sm"
                onPress={() => router.push('/(tabs)/squad/cycle')}
              />
              <Button
                label="Importer"
                icon="cloud-upload-outline"
                variant="secondary"
                size="sm"
                onPress={() => router.push('/(tabs)/squad/import-players')}
              />
              <Button
                label="Joueur"
                icon="add"
                size="sm"
                onPress={() => router.push('/(tabs)/squad/new-player')}
              />
            </>
          )}
        </View>
      )}

      <View style={[styles.body, size === 'wide' && styles.bodyWide]}>
      <View style={styles.flex}>
      {/* Colonnes affichées, et compétition pour les matchs */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: c.bg.surface, borderBottomColor: c.border.subtle },
        ]}
      >
        <ColumnSwitch value={columns} onChange={switchColumns} />
        <View style={styles.flex} />
        <View style={styles.countCell}>
          {statsLoading ? (
            <Ionicons name="sync" size={13} color={c.text.tertiary} />
          ) : (
            <Text variant="caption" tone="tertiary" numeric>
              {`${players.length} joueur${players.length > 1 ? 's' : ''}`}
            </Text>
          )}
        </View>
      </View>
      {columns === 'matchs' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.chips, { backgroundColor: c.bg.surface, borderBottomColor: c.border.subtle }]}
          contentContainerStyle={styles.filterRow}
        >
          <ChipGroup label="Filtrer par compétition" options={FILTERS} value={filter} onChange={setFilter} />
        </ScrollView>
      )}

      {/* En-tête du tableau */}
      <View
        style={[
          styles.tableHead,
          { backgroundColor: c.bg.surface, borderBottomColor: c.border.strong },
        ]}
      >
        {sortHeader('position', 'POS', 'poste', COL_POS, 'center')}
        {sortHeader('name', 'NOM', 'nom', 'flex', 'left')}
        {COLUMN_SETS[columns].map((col) => sortHeader(col.key, col.label, col.full, colStat, 'center'))}
      </View>

      {loading && players.length === 0 ? (
        <SkeletonTable rows={8} />
      ) : (
        <FlatList
          data={sortedPlayers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={c.accent.default}
              colors={[c.accent.default]}
            />
          }
          ListFooterComponent={size !== 'wide' && players.length > 0 ? <View style={styles.footer}>{tiles}</View> : null}
          ListEmptyComponent={
            <EmptyState
              icon="people-outline"
              title="Effectif vide"
              description={
                canEditActiveTeam
                  ? 'Ajoutez un joueur, ou importez un effectif depuis un fichier Excel.'
                  : "Cette équipe n'a pas encore de joueurs."
              }
              action={
                canEditActiveTeam
                  ? {
                      label: 'Ajouter un joueur',
                      onPress: () => router.push('/(tabs)/squad/new-player'),
                    }
                  : undefined
              }
            />
          }
          renderItem={({ item, index }) => {
            const unexcused = stats[item.id]?.unexcusedCount ?? 0;
            const pos = positionStyle(item.position, c);
            const hasFeedback = feedbackPlayerIds.has(item.id);
            const hasUnexcused = unexcused > 0;

            const a11y = [
              `${item.first_name} ${item.last_name}`,
              pos.label,
              item.club_trained ? 'formé au club' : undefined,
              ...COLUMN_SETS[columns].map((col) => `${col.full} : ${formatStat(col.key, statOf(item.id, col.key))}`),
              hasFeedback ? 'nouveau retour à lire' : undefined,
              hasUnexcused ? `${unexcused} absence ou retard non prévenu` : undefined,
            ]
              .filter(Boolean)
              .join(', ');

            return (
              <Swipeable
                overshootRight={false}
                renderRightActions={
                  canEditActiveTeam
                    ? (_p, _d, swipeable) => (
                        <Pressable
                          onPress={() => removePlayer(item, () => swipeable.close())}
                          accessibilityRole="button"
                          accessibilityLabel={`Retirer ${item.first_name} ${item.last_name} de l'effectif`}
                          style={[styles.deleteAction, { backgroundColor: c.negative.fill }]}
                        >
                          <Ionicons name="person-remove-outline" size={18} color={c.text.onFill} />
                          <Text variant="caption" tone="onFill" weight="700">
                            Retirer
                          </Text>
                        </Pressable>
                      )
                    : undefined
                }
              >
                <Pressable
                  onPress={() => {
                    if (hasFeedback) {
                      markPlayerFeedbackRead(item.id).then(() =>
                        setFeedbackPlayerIds((prev) => {
                          const n = new Set(prev);
                          n.delete(item.id);
                          return n;
                        })
                      );
                    }
                    router.push({
                      pathname: '/(tabs)/squad/[playerId]',
                      params: { playerId: item.id, order: encodePlayerOrder(sortedPlayers) },
                    });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={a11y}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      // Le zébrage vient du thème : `bg.stripe` est calibré pour
                      // rester lisible en clair comme en sombre.
                      backgroundColor: pressed
                        ? c.accent.subtle
                        : index % 2 === 0
                          ? c.bg.surface
                          : c.bg.stripe,
                      borderBottomColor: c.border.subtle,
                    },
                  ]}
                >
                  <View style={[styles.posStripe, { backgroundColor: pos.color }]} />

                  <View style={[styles.cell, { width: COL_POS }, styles.center]}>
                    <View
                      style={[
                        styles.posBadge,
                        { borderColor: pos.color, borderRadius: theme.radius.sm },
                      ]}
                    >
                      <Text variant="caption" color={pos.color} weight="700">
                        {pos.abbr}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.cell, styles.flex, styles.nameCell]}>
                    <View style={styles.nameRow}>
                      <Text variant="body" weight="700" numberOfLines={1} style={styles.shrink}>
                        {item.last_name.toUpperCase()}
                      </Text>
                      {item.club_trained && <ClubTrainedMark color={c.positive.default} />}
                      {hasFeedback && (
                        <View style={[styles.dot, { backgroundColor: c.negative.default }]} />
                      )}
                      {hasUnexcused && (
                        <Ionicons name="alert-circle" size={14} color={c.warning.default} />
                      )}
                    </View>
                    <Text variant="caption" tone="tertiary" numberOfLines={1}>
                      {item.first_name}
                    </Text>
                  </View>

                  {COLUMN_SETS[columns].map((col) => {
                    const value = statOf(item.id, col.key);
                    return (
                      <View key={col.key} style={[styles.cell, { width: colStat }, styles.center]}>
                        <Text variant="tableCell" color={statColor(col.key, value, c)} weight={sortKey === col.key ? '800' : '600'} numeric numberOfLines={1} maxFontSizeMultiplier={1.2}>
                          {formatStat(col.key, value)}
                        </Text>
                      </View>
                    );
                  })}
                </Pressable>
              </Swipeable>
            );
          }}
        />
      )}
      </View>
      {size === 'wide' && (
        <ScrollView style={[styles.aside, { borderLeftColor: c.border.subtle }]} contentContainerStyle={styles.asideContent} showsVerticalScrollIndicator={false}>
          {tiles}
        </ScrollView>
      )}
      </View>
    </View>
  );
}

function formatStat(key: StatKey, value: number | null): string {
  if (value === null) return '—';
  if (key === 'attendance') return `${value}%`;
  if (key === 'form') return value.toFixed(1).replace('.', ',');
  if (key === 'plusMinus') return value > 0 ? `+${value}` : String(value).replace('-', '−');
  return String(value);
}

/** Présence et forme jugent, comme sur la webapp ; un compteur est juste plein ou effacé. */
function statColor(key: StatKey, value: number | null, c: ThemeColors): string {
  if (value === null) return c.text.tertiary;
  const level = (good: number, fair: number) => (value >= good ? c.positive.default : value >= fair ? c.warning.default : c.negative.default);
  if (key === 'attendance') return level(80, 60);
  if (key === 'form') return level(7, 5);
  if (key === 'plusMinus') return value > 0 ? c.positive.default : value < 0 ? c.negative.default : c.text.secondary;
  return value > 0 ? c.text.primary : c.text.tertiary;
}

/** Texte blanc sur violet pour le choix actif, texte plein sur le fond de page pour l'autre. */
function ColumnSwitch({ value, onChange }: { value: Columns; onChange: (next: Columns) => void }) {
  const c = useTheme().theme.colors;
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Colonnes affichées" style={[styles.switch, { backgroundColor: c.bg.canvas, borderColor: c.text.tertiary }]}>
      {([['seances', 'Séances'], ['matchs', 'Matchs']] as const).map(([key, label]) => {
        const active = key === value;
        return (
          <Pressable
            key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityState={{ selected: active }} hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.switchItem, active && { backgroundColor: lightColors.accent.default }]}
          >
            <Text variant="callout" weight="700" tone={active ? 'onFill' : 'primary'}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  body: { flex: 1 },
  bodyWide: { flexDirection: 'row' },
  aside: { flexGrow: 0, width: 300, borderLeftWidth: StyleSheet.hairlineWidth },
  asideContent: { padding: 8 },
  footer: { paddingHorizontal: 12, paddingTop: 12 },
  center: { alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingBottom: 40, flexGrow: 1 },

  tabletBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },

  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingLeft: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterRow: { paddingHorizontal: 12, paddingVertical: 8 },
  chips: { flexGrow: 0, flexShrink: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  switch: { flexDirection: 'row', gap: 2, borderRadius: 10, borderWidth: 1, padding: 2 },
  switchItem: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 7 },
  countCell: { paddingHorizontal: 14, minWidth: 44, alignItems: 'flex-end' },

  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingLeft: 3, // largeur du filet de poste
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headCell: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  headStat: { gap: 1 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW_HEIGHT,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  posStripe: { width: 3, alignSelf: 'stretch' },
  cell: { justifyContent: 'center' },
  nameCell: { paddingRight: 8, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  posBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },

  deleteAction: {
    width: 88,
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
});
