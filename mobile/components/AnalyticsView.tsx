/**
 * AnalyticsView : analyse des matchs. Un tableau de bord (AnalyticsDashboard)
 * dont chaque brique ouvre sa section à la même place (AnalyticsDetails,
 * PlayersDetail), sous le même bandeau de filtres. Miroir de
 * app/webapp/manager/analytics/AnalyticsView.tsx, avec les mêmes calculs.
 *
 * La mise en page suit la largeur disponible, barre latérale déduite
 * (`layoutSize`), pas le type d'appareil : une tablette en écran partagé reçoit
 * la version téléphone.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useActiveTeam } from '../contexts/ActiveTeamContext';
import { useTheme } from '../contexts/ThemeContext';
import { isSeniorTeam } from '../lib/clubTraining';
import { haptics } from '../lib/design/haptics';
import { AnalyticsDashboard } from './analytics/AnalyticsDashboard';
import { CombosDetail, EfficiencyDetail, InsightsDetail, PeriodsDetail, ScenariosDetail, SeasonDetail, TypesDetail } from './analytics/AnalyticsDetails';
import { buildPlayerStats, parseMatchPlayers } from './analytics/aggregate';
import { generateComboInsightCards, generateInsights, mergeInsights } from './analytics/coachInsights';
import { computeAllComboStats } from './analytics/combos';
import { DETAIL_TITLES, decimal, layoutSize, type DetailKey, type LayoutSize } from './analytics/dashboardUi';
import { SectionBar } from './analytics/DetailShell';
import { GOAL_TYPES } from './analytics/goalTypes';
import { useMatchAnalytics } from './analytics/MatchAnalyticsContext';
import { PlayersDetail, type PlayersTab } from './analytics/PlayersDetail';
import { abbrevName } from './analytics/playerStats';
import { COMPETITION_FILTERS, LOCATION_FILTERS } from './analytics/SectionParts';
import { ShotZonesDetail } from './analytics/ShotZonesView';
import { buildSignals, buildTeamDashboard, type GoalTypeRow } from './analytics/teamDashboard';
import { fmPalette } from './players/fmPalette';
import { EmptyState, SkeletonStats, Text } from './ui';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const TYPE_TITLES: Record<GoalTypeRow['key'], string> = {
  offensive: 'Phase offensive', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité',
};

/** `active` : l'onglet Matchs est affiché. Masqué, il ne doit pas capter le retour Android. */
export function AnalyticsView({ active = true }: { active?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { activeTeamId, activeTeam, canEditActiveTeam } = useActiveTeam();
  const { matches, eventsByMatch, clubPlayers, clubPlayerIds, ratingRows, loading, refreshing, refresh } = useMatchAnalytics();

  const [filterLoc, setFilterLoc] = useState('all');
  const [filterComp, setFilterComp] = useState('all');
  const [detail, setDetail] = useState<DetailKey | null>(null);
  const [playersTab, setPlayersTab] = useState<PlayersTab>('stats');
  const [width, setWidth] = useState(0);
  const size = layoutSize(width);

  // Au retour, le tableau de bord reprend à la hauteur où il a été quitté.
  const dashboardY = useRef(0);
  const restoreY = useRef<number | null>(null);
  const dashboardScroll = useRef<ScrollView>(null);
  const detailScroll = useRef<ScrollView>(null);
  const detailY = useRef(0);
  const bandHeight = useRef(0);
  const openSection = useCallback((key: DetailKey) => {
    // Section suivante : on repart de son titre, barre des sections en haut de l'écran.
    detailScroll.current?.scrollTo({ y: Math.min(detailY.current, bandHeight.current), animated: false });
    setDetail(key);
  }, []);
  const openFromDashboard = useCallback((key: DetailKey) => { restoreY.current = dashboardY.current; openSection(key); }, [openSection]);
  const closeDetail = useCallback(() => { detailY.current = 0; setDetail(null); }, []);

  useEffect(() => {
    if (!detail || !active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeDetail(); return true; });
    return () => sub.remove();
  }, [detail, active, closeDetail]);

  // ── Sélection ───────────────────────────────────────────────────────────

  const filteredMatches = useMemo(
    () => matches.filter((m) =>
      (filterLoc === 'all' || norm(m.location ?? '') === norm(filterLoc))
      && (filterComp === 'all' || norm(m.competition ?? '') === norm(filterComp))),
    [matches, filterLoc, filterComp],
  );
  const filteredMatchIds = useMemo(() => new Set(filteredMatches.map((m) => m.id)), [filteredMatches]);
  const matchEvents = useMemo(() => filteredMatches.map((m) => eventsByMatch[m.id] ?? []), [filteredMatches, eventsByMatch]);
  const sheetPlayerIds = useMemo(
    () => [...new Set(matches.flatMap((m) => parseMatchPlayers(m).map((p) => p.id).filter(Boolean)))],
    [matches],
  );
  const playerById = useMemo(() => new Map(clubPlayers.map((p) => [p.id, p])), [clubPlayers]);
  const nameOf = useCallback((id: string) => {
    const p = playerById.get(id);
    return p ? abbrevName(`${p.first_name} ${p.last_name}`) : null;
  }, [playerById]);

  // ── Équipe ──────────────────────────────────────────────────────────────

  const dashboard = useMemo(() => buildTeamDashboard(filteredMatches, eventsByMatch, clubPlayers), [filteredMatches, eventsByMatch, clubPlayers]);

  const teamStats = useMemo(() => {
    const rows = dashboard.matches;
    const count = (result: 'W' | 'D' | 'L') => rows.filter((m) => m.result === result).length;
    return {
      played: rows.length,
      wins: count('W'), draws: count('D'), losses: count('L'),
      goalsFor: rows.reduce((s, m) => s + m.scored, 0),
      goalsAgainst: rows.reduce((s, m) => s + m.conceded, 0),
      cleanSheets: rows.filter((m) => m.conceded === 0).length,
      /** Du plus récent au plus ancien. */
      form: rows.slice(-5).reverse().map((m) => m.result),
    };
  }, [dashboard]);

  const goalsByType = useMemo((): GoalTypeRow[] => {
    const events = matchEvents.flat();
    const count = (event: string, type: string) => events.filter((e) => e.event_type === event && e.goal_type === type).length;
    return GOAL_TYPES.map((key) => ({ key, label: TYPE_TITLES[key], scored: count('goal', key), conceded: count('opponent_goal', key) }));
  }, [matchEvents]);

  // ── Joueurs ─────────────────────────────────────────────────────────────

  const players = useMemo(() => {
    const acc = new Map<string, { sum: number; n: number }>();
    ratingRows.forEach((r) => {
      if (!filteredMatchIds.has(r.match_id)) return;
      const cur = acc.get(r.player_id) ?? { sum: 0, n: 0 };
      acc.set(r.player_id, { sum: cur.sum + r.rating, n: cur.n + 1 });
    });
    const avgRatingByPlayer = new Map([...acc].map(([id, v]) => [id, v.sum / v.n]));
    return buildPlayerStats({ eventsByMatch, matches, filteredMatchIds, players: clubPlayers, clubPlayerIds, avgRatingByPlayer });
  }, [ratingRows, eventsByMatch, matches, filteredMatchIds, clubPlayers, clubPlayerIds]);

  // Un gardien ne se compare pas à un joueur de champ sur ces axes.
  const fieldPlayers = useMemo(
    () => players.filter((p) => !(playerById.get(p.playerId)?.position ?? '').toLowerCase().startsWith('gardien')),
    [players, playerById],
  );

  const combos = useMemo(() => computeAllComboStats(eventsByMatch, filteredMatchIds, playerById), [eventsByMatch, filteredMatchIds, playerById]);

  const signals = useMemo(() => buildSignals(dashboard, goalsByType), [dashboard, goalsByType]);
  const insights = useMemo(
    () => mergeInsights(signals, [...generateInsights(players, teamStats, goalsByType), ...generateComboInsightCards(combos, playerById)]),
    [signals, players, teamStats, goalsByType, combos, playerById],
  );

  // ─── États vides ───────────────────────────────────────────────────────────

  if (!activeTeamId || !activeTeam) {
    return (
      <View style={styles.centered}>
        <EmptyState icon="bar-chart-outline" title="Aucune équipe sélectionnée" description="Choisissez une équipe depuis l'accueil." />
      </View>
    );
  }
  if (loading) {
    return <View style={[styles.root, { padding: theme.space.lg }]}><SkeletonStats /></View>;
  }

  // ─── Rendu ─────────────────────────────────────────────────────────────────

  const band = (
    <View onLayout={(e) => { bandHeight.current = e.nativeEvent.layout.height; }}>
      <Band
        name={activeTeam.name} stats={teamStats} size={size}
        // Sur téléphone, une section ne garde que les filtres du bandeau : la place va aux chiffres.
        filtersOnly={detail !== null && size === 'phone'}
        filterComp={filterComp} onComp={setFilterComp} filterLoc={filterLoc} onLoc={setFilterLoc}
      />
    </View>
  );
  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[c.accent.default]} tintColor={c.accent.default} progressBackgroundColor={c.bg.surface} />
  );
  const gutter = { paddingHorizontal: size === 'phone' ? 12 : theme.space.lg };

  return (
    <View style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width === 0 ? null : matches.length === 0 ? (
        <ScrollView refreshControl={refreshControl}>
          <EmptyState icon="analytics-outline" title="Aucun match enregistré" description="Créez un match dans le Calendrier, puis suivez-le en direct pour générer des statistiques." />
        </ScrollView>
      ) : detail ? (
        <ScrollView
          key="detail" ref={detailScroll} stickyHeaderIndices={[1]} showsVerticalScrollIndicator={false} refreshControl={refreshControl}
          contentContainerStyle={[styles.content, gutter]} scrollEventThrottle={32}
          onScroll={(e) => { detailY.current = e.nativeEvent.contentOffset.y; }}
        >
          {band}
          <SectionBar detail={detail} size={size} onSelect={openSection} onBack={closeDetail} />
          <View style={styles.section}>
            <Text variant="title" accessibilityRole="header">{DETAIL_TITLES[detail]}</Text>
            {detail === 'matches' && <SeasonDetail data={dashboard} size={size} />}
            {detail === 'insights' && <InsightsDetail insights={insights} size={size} onOpen={openSection} />}
            {detail === 'periods' && <PeriodsDetail data={dashboard} size={size} matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} />}
            {detail === 'types' && <TypesDetail data={dashboard} size={size} goalsByType={goalsByType} matchEvents={matchEvents} />}
            {detail === 'efficiency' && <EfficiencyDetail data={dashboard} size={size} playerById={playerById} matchEvents={matchEvents} nameOf={nameOf} />}
            {detail === 'shots' && <ShotZonesDetail matches={matchEvents} size={size} />}
            {detail === 'players' && (
              <PlayersDetail
                size={size} tab={playersTab} onTab={setPlayersTab}
                players={players} fieldPlayers={fieldPlayers}
                matches={filteredMatches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds}
                matchEvents={matchEvents} nameOf={nameOf}
                clubTraining={isSeniorTeam(activeTeam) ? { teamId: activeTeam.id, canEdit: canEditActiveTeam, sheetPlayerIds } : null}
              />
            )}
            {detail === 'combos' && <CombosDetail combos={combos} size={size} playerById={playerById} matchEvents={matchEvents} nameOf={nameOf} />}
            {detail === 'scenarios' && <ScenariosDetail data={dashboard} size={size} />}
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          key="dashboard" ref={dashboardScroll} showsVerticalScrollIndicator={false} refreshControl={refreshControl}
          contentContainerStyle={[styles.content, gutter]} scrollEventThrottle={32}
          // Certaines briques ne prennent leur hauteur qu'une fois mesurées : on replace à chaque changement, jusqu'au premier geste.
          onContentSizeChange={() => { if (restoreY.current !== null) dashboardScroll.current?.scrollTo({ y: restoreY.current, animated: false }); }}
          onScrollBeginDrag={() => { restoreY.current = null; }}
          onScroll={(e) => { dashboardY.current = e.nativeEvent.contentOffset.y; }}
        >
          {band}
          <View style={styles.dashboard}>
            <AnalyticsDashboard
              size={size} data={dashboard} signals={signals} goalsByType={goalsByType} players={fieldPlayers}
              combos={combos} playerById={playerById} matchEvents={matchEvents} onOpen={openFromDashboard}
            />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// ─── Bandeau ──────────────────────────────────────────────────────────────────

function Band({ name, stats, size, filtersOnly, filterComp, onComp, filterLoc, onLoc }: {
  name: string;
  stats: { played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number; form: ('W' | 'D' | 'L')[] };
  size: LayoutSize; filtersOnly: boolean;
  filterComp: string; onComp: (v: string) => void; filterLoc: string; onLoc: (v: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bp = fmPalette(c, theme.scheme);
  const { played } = stats;
  const average = (goals: number) => (played > 0 ? decimal(goals / played) : '—');
  const headline = [
    { label: 'Matchs', value: String(played) },
    { label: 'V-N-D', value: `${stats.wins}-${stats.draws}-${stats.losses}` },
    { label: 'Victoires', value: played > 0 ? `${Math.round((stats.wins / played) * 100)} %` : '—' },
    { label: size === 'phone' ? 'Pour' : 'Marqués', value: average(stats.goalsFor) },
    { label: size === 'phone' ? 'Contre' : 'Encaissés', value: average(stats.goalsAgainst) },
  ];
  const fill = { W: c.positive.fill, D: c.warning.fill, L: c.negative.fill };
  const letter = { W: 'V', D: 'N', L: 'D' };
  const spoken = { W: 'victoire', D: 'nul', L: 'défaite' };

  const identity = (
    <View style={size === 'wide' ? styles.identity : styles.identityRow}>
      <Text variant="title" color={bp.onBrand} numberOfLines={1} style={styles.shrink}>{name}</Text>
      {stats.form.length > 0 && (
        <View style={styles.form} accessible accessibilityLabel={`Derniers matchs, du plus récent au plus ancien : ${stats.form.map((r) => spoken[r]).join(', ')}`}>
          {stats.form.map((r, i) => (
            <View key={i} style={[styles.formBadge, { backgroundColor: fill[r] }]}>
              <Text variant="caption" weight="700" color={c.text.onFill}>{letter[r]}</Text>
            </View>
          ))}
          {size !== 'phone' && <Text variant="caption" color={bp.onBrandMuted}> récent à gauche</Text>}
        </View>
      )}
    </View>
  );
  const numbers = (
    <View style={[styles.numbers, size === 'wide' && styles.numbersWide]}>
      {headline.map((k) => (
        <View key={k.label} style={styles.number} accessible accessibilityLabel={`${k.label} : ${k.value}`}>
          <Text variant="headline" color={bp.onBrand} numeric>{k.value}</Text>
          <Text variant="caption" color={bp.onBrandMuted} numberOfLines={1}>{k.label}</Text>
        </View>
      ))}
    </View>
  );
  const comp = <BandFilter label="Compétition" options={COMPETITION_FILTERS} active={filterComp} onSelect={onComp} allLabel="Toutes" />;
  const loc = <BandFilter label="Lieu" options={LOCATION_FILTERS} active={filterLoc} onSelect={onLoc} allLabel="Tous" />;

  return (
    <View style={[styles.band, size === 'wide' && styles.bandWide, { backgroundColor: bp.brand }]}>
      {!filtersOnly && identity}
      {!filtersOnly && numbers}
      {size === 'wide' ? <View style={styles.filtersWide}>{comp}{loc}</View> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {comp}
          <View style={[styles.filterGap, { backgroundColor: bp.onBrandBorder }]} />
          {loc}
        </ScrollView>
      )}
    </View>
  );
}

/** Filtre posé sur le bandeau de marque. */
function BandFilter({ label, options, active, onSelect, allLabel }: {
  label: string; options: readonly string[]; active: string; onSelect: (v: string) => void; allLabel: string;
}) {
  const { theme } = useTheme();
  const bp = fmPalette(theme.colors, theme.scheme);
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`Filtrer par ${label}`}>
      {options.map((v) => {
        const isActive = active === v;
        const text = v === 'all' ? allLabel : v;
        return (
          <Pressable
            key={v}
            onPress={() => { haptics.select(); onSelect(v); }}
            accessibilityRole="radio"
            accessibilityState={{ selected: isActive, checked: isActive }}
            accessibilityLabel={text}
            hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
            style={({ pressed }) => [styles.chip, { backgroundColor: isActive ? bp.onBrand : bp.onBrandFill, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text variant="caption" weight="600" color={isActive ? bp.brand : bp.onBrand}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  shrink: { flexShrink: 1 },
  centered: { flex: 1, justifyContent: 'center' },
  content: { flexGrow: 1, paddingBottom: 16 },
  dashboard: { flexGrow: 1, paddingTop: 8 },
  section: { gap: 12, paddingTop: 4 },

  band: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  bandWide: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identity: { gap: 6, flexShrink: 1 },
  identityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  form: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  formBadge: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  numbers: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  numbersWide: { flex: 1, justifyContent: 'space-evenly' },
  number: { alignItems: 'center' },
  filters: { alignItems: 'center', gap: 8 },
  filtersWide: { gap: 6 },
  filterGap: { width: 1, height: 20 },
  chips: { flexDirection: 'row', gap: 5 },
  chip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999 },
});
