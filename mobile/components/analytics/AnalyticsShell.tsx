/**
 * Cadre de l'Analyse : bandeau et filtres, puis le tableau de bord, dont chaque
 * brique ouvre sa section à la même place. Espaces coach et joueur.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { EmptyState, Text } from '../ui';
import { Band } from './AnalyticsBand';
import { DETAIL_NAV_LABELS, DETAIL_TITLES, layoutSize, type DetailKey, type LayoutSize } from './dashboardUi';
import { SectionBar } from './DetailShell';
import type { TeamSelection } from './useTeamSelection';

type Open = (key: DetailKey) => void;

export function AnalyticsShell({ name, selection, empty, emptyText, refreshing, refresh, active = true, sectionKeys, titles = DETAIL_TITLES, dashboard, section }: {
  name: string;
  selection: TeamSelection;
  /** Aucun match dans la saison, tous filtres confondus. */
  empty: boolean;
  emptyText: string;
  refreshing: boolean;
  refresh: () => void;
  /** Écran affiché. Masqué, il ne doit pas capter le retour Android. */
  active?: boolean;
  sectionKeys: readonly DetailKey[];
  titles?: Record<DetailKey, string>;
  dashboard: (size: LayoutSize, open: Open) => React.ReactNode;
  section: (key: DetailKey, size: LayoutSize, open: Open) => React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [detail, setDetail] = useState<DetailKey | null>(null);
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

  const band = (
    <View onLayout={(e) => { bandHeight.current = e.nativeEvent.layout.height; }}>
      <Band
        name={name} stats={selection.teamStats} size={size}
        // Sur téléphone, une section ne garde que les filtres du bandeau : la place va aux chiffres.
        filtersOnly={detail !== null && size === 'phone'}
        filterComp={selection.filterComp} onComp={selection.setFilterComp} filterLoc={selection.filterLoc} onLoc={selection.setFilterLoc}
      />
    </View>
  );
  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[c.accent.default]} tintColor={c.accent.default} progressBackgroundColor={c.bg.surface} />
  );
  const gutter = { paddingHorizontal: size === 'phone' ? 12 : theme.space.lg };

  return (
    <View style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width === 0 ? null : empty ? (
        <ScrollView refreshControl={refreshControl}>
          <EmptyState icon="analytics-outline" title="Aucun match enregistré" description={emptyText} />
        </ScrollView>
      ) : detail ? (
        <ScrollView
          key="detail" ref={detailScroll} stickyHeaderIndices={[1]} showsVerticalScrollIndicator={false} refreshControl={refreshControl}
          contentContainerStyle={[styles.content, gutter]} scrollEventThrottle={32}
          onScroll={(e) => { detailY.current = e.nativeEvent.contentOffset.y; }}
        >
          {band}
          <SectionBar keys={sectionKeys} labels={DETAIL_NAV_LABELS} detail={detail} size={size} onSelect={openSection} onBack={closeDetail} />
          <View style={styles.section}>
            <Text variant="title" accessibilityRole="header">{titles[detail]}</Text>
            {section(detail, size, openSection)}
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
            {dashboard(size, openFromDashboard)}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: 16 },
  dashboard: { flexGrow: 1, paddingTop: 8 },
  section: { gap: 12, paddingTop: 4 },
});
