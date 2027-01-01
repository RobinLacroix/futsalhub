/**
 * Menu Séances : la semaine à préparer, l'équilibre du travail et les séances à réutiliser.
 * Jumeau web : `app/webapp/library/sessions/page.tsx`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../contexts/ActiveTeamContext';
import { useSessionsBoard } from '../../../hooks/useSessionsBoard';
import { TRAINING_THEMES, isTrainingOver, plannedLoad, sessionMinutes } from '../../../lib/sessionPlan';
import { deleteSession, saveSession, type TrainingSessionRecord } from '../../../lib/services/sessionsService';
import { BAND_MUTED, BandFigure, BandFrame, Block, Muted, useBandColors, useLayoutSize } from '../../../components/dashboard/bricks';
import { MatchNeedTile } from '../../../components/sessions/MatchNeedTile';
import { SessionLibrarySheet, usageLabel } from '../../../components/sessions/SessionLibrarySheet';
import { WeekBoard, addDays, mondayOf } from '../../../components/sessions/WeekBoard';
import { TextLink, editorRoute, plural, preparation, thousands, type EditorTarget } from '../../../components/sessions/sessionUi';
import { Button, Card, EmptyState, Screen, SkeletonStats, Text } from '../../../components/ui';

const WEEKS = 4;
const MODELS = 4;

export default function SessionsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const c = theme.colors;
  const bp = useBandColors();
  const { activeTeam, canEditActiveTeam, writableTeamIds } = useActiveTeam();
  const { loading, error, reload, sessionById, library, trainings, matches, usageBySession } = useSessionsBoard(activeTeam);
  const { size, onLayout } = useLayoutSize();
  const [chosenMonday, setMonday] = useState<Date | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { setMonday(null); }, [activeTeam?.id]);

  // Semaine du prochain entraînement, sinon la semaine en cours.
  const monday = useMemo(() => {
    if (chosenMonday) return chosenMonday;
    const upcoming = trainings.filter((t) => !isTrainingOver(t)).map((t) => +new Date(t.date));
    return mondayOf(upcoming.length > 0 ? new Date(Math.min(...upcoming)) : new Date());
  }, [chosenMonday, trainings]);

  const week = trainings.filter((t) => new Date(t.date) >= monday && new Date(t.date) < addDays(monday, 7));
  const minutesOf = (t: (typeof week)[number]) => {
    const session = sessionById.get(t.session_id ?? '');
    return session ? sessionMinutes(session.blocks) : t.session_duration ?? 0;
  };
  const volume = week.reduce((sum, t) => sum + minutesOf(t), 0);
  const loads = week.map((t) => plannedLoad(minutesOf(t), t.target_rpe_min, t.target_rpe_max)).filter((v): v is number => v !== null);
  const ready = week.filter((t) => preparation(t, sessionById.get(t.session_id ?? '')).ready).length;
  const nextMatch = matches.filter((m) => +new Date(m.date) > Date.now()).sort((a, b) => +new Date(a.date) - +new Date(b.date))[0];

  const themeCounts = useMemo(() => {
    const since = addDays(new Date(), -7 * WEEKS);
    const counts = new Map<string, number>();
    trainings.filter((t) => isTrainingOver(t) && new Date(t.date) >= since).forEach((t) => counts.set(t.theme, (counts.get(t.theme) ?? 0) + 1));
    return counts;
  }, [trainings]);
  const maxTheme = Math.max(1, ...themeCounts.values());

  const starred = library.filter((s) => s.meta.modele);
  const models = (starred.length > 0 ? starred : library).slice(0, MODELS);

  const open = useCallback((target: EditorTarget) => { setLibraryOpen(false); router.push(editorRoute(target)); }, [router]);
  const act = async (run: () => Promise<unknown>) => {
    try { await run(); await reload(); } catch (e) { Alert.alert('Erreur', e instanceof Error ? e.message : 'Action impossible'); }
  };
  const toggleModel = (s: TrainingSessionRecord) => void act(() => saveSession({ id: s.id, clubId: s.club_id, name: s.name, meta: { ...s.meta, modele: !s.meta.modele }, blocks: s.blocks }));
  const remove = (s: TrainingSessionRecord) => {
    const count = usageBySession.get(s.id)?.count ?? 0;
    const consequence = count > 0 ? ` ${plural(count, 'entraînement')} du calendrier perdr${count > 1 ? 'ont' : 'a'} son contenu.` : '';
    Alert.alert('Supprimer la séance ?', `« ${s.name || 'Sans titre'} » sera supprimée définitivement.${consequence}`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void act(() => deleteSession(s.id)) },
    ]);
  };
  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };

  const themes = (
    <Block style={styles.grow}>
      <View style={styles.between}><Text variant="callout" weight="700" accessibilityRole="header">Équilibre des thèmes</Text><Muted>{WEEKS} semaines</Muted></View>
      {themeCounts.size === 0 ? <Muted>Aucun entraînement sur la période.</Muted> : TRAINING_THEMES.map((t) => {
        const n = themeCounts.get(t) ?? 0;
        return (
          <View key={t} style={styles.theme} accessible accessibilityLabel={`${t} : ${n}`}>
            <Text variant="callout" style={styles.themeName} numberOfLines={1}>{t}</Text>
            <View style={[styles.track, { backgroundColor: c.bg.sunken }]}><View style={[styles.fill, { width: `${(n / maxTheme) * 100}%`, backgroundColor: c.accent.default }]} /></View>
            <Text variant="callout" weight="700" numeric>{n}</Text>
          </View>
        );
      })}
    </Block>
  );
  const needs = <MatchNeedTile themeCounts={themeCounts} weeks={WEEKS} canEdit={canEditActiveTeam} />;
  const reuse = (
    <Block style={styles.grow}>
      <View style={styles.between}>
        <Text variant="callout" weight="700" accessibilityRole="header">{starred.length > 0 ? 'Modèles' : 'Dernières séances'}</Text>
        <TextLink label={`Toutes (${library.length})`} onPress={() => setLibraryOpen(true)} />
      </View>
      {models.length === 0 && <Muted>Aucune séance enregistrée.</Muted>}
      {models.map((s) => (
        <View key={s.id} style={styles.model}>
          <Pressable onPress={() => open({ sessionId: s.id })} accessibilityRole="button" style={({ pressed }) => [styles.flex, pressed && { opacity: 0.5 }]}>
            <Text variant="callout" weight="600" numberOfLines={1}>{s.name || 'Sans titre'}</Text>
            <Muted numberOfLines={1}>{sessionMinutes(s.blocks)} min, {usageLabel(usageBySession.get(s.id)).toLowerCase()}</Muted>
          </Pressable>
          {canEditActiveTeam && <TextLink label="Réutiliser" onPress={() => open({ modele: s.id })} />}
        </View>
      ))}
    </Block>
  );

  return (
    <Screen onRefresh={() => void onRefresh()} refreshing={refreshing} fullWidth bleed>
      <View onLayout={onLayout} style={{ gap: 8, paddingTop: theme.space.sm, paddingHorizontal: size === 'phone' ? 12 : theme.space.lg }}>
        {size && (loading ? <Card variant="flat" padding="none"><SkeletonStats count={4} columns={2} /></Card> : error ? (
          <EmptyState icon="cloud-offline-outline" title="Séances indisponibles" description={error} action={{ label: 'Réessayer', onPress: () => void onRefresh() }} tone="negative" compact />
        ) : (
          <>
            <BandFrame size={size === 'wide' ? 'wide' : 'phone'}>
              <View style={size === 'wide' ? styles.shrink : styles.between}>
                <View style={styles.shrink}>
                  <Text variant="title" color={bp.onBrand}>Séances</Text>
                  <Text variant="callout" color={BAND_MUTED} numberOfLines={1}>{activeTeam?.name}{nextMatch ? `, match le ${new Date(nextMatch.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : ''}</Text>
                </View>
                {size !== 'wide' && canEditActiveTeam && <Button label="Nouvelle" icon="add" size="sm" onPress={() => open({})} />}
              </View>
              <View style={[styles.figures, size === 'wide' && { gap: 24 }]}>
                <BandFigure value={String(week.length)} label={week.length > 1 ? 'Séances' : 'Séance'} />
                <BandFigure value={week.length > 0 && volume === 0 ? '–' : `${volume} min`} label="Volume" />
                <BandFigure value={loads.length > 0 ? thousands(loads.reduce((a, b) => a + b, 0)) : '–'} label={loads.length > 0 && loads.length < week.length ? `Charge (${loads.length}/${week.length})` : 'Charge visée'} />
                <BandFigure value={`${ready} sur ${week.length}`} label="Prêtes" color={ready < week.length ? '#FFC766' : undefined} />
              </View>
              {size === 'wide' && canEditActiveTeam && <Button label="Nouvelle séance" icon="add" size="sm" onPress={() => open({})} />}
            </BandFrame>
            <WeekBoard
              monday={monday} trainings={trainings} matches={matches} sessionById={sessionById} canEdit={canEditActiveTeam} size={size}
              onShift={(n) => setMonday(addDays(monday, 7 * n))} onToday={() => setMonday(mondayOf(new Date()))}
            />
            {size === 'wide' ? <View style={styles.row}><View style={styles.share}>{themes}</View><View style={styles.share}>{needs}</View><View style={styles.share}>{reuse}</View></View>
              : size === 'medium' ? <><View style={styles.row}><View style={styles.share}>{themes}</View><View style={styles.share}>{needs}</View></View>{reuse}</>
              : <>{needs}{themes}{reuse}</>}
          </>
        ))}
      </View>
      <SessionLibrarySheet
        visible={libraryOpen} sessions={library} usageBySession={usageBySession} canEdit={writableTeamIds.length > 0} onClose={() => setLibraryOpen(false)}
        onOpen={(s) => open({ sessionId: s.id })} onReuse={(s) => open({ modele: s.id })} onToggleModel={toggleModel} onDelete={remove}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', gap: 8 },
  share: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  figures: { flexDirection: 'row', justifyContent: 'space-between' },
  theme: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themeName: { width: 88 },
  track: { flex: 1, height: 8, borderRadius: 2 },
  fill: { height: 8, borderRadius: 2 },
  model: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
});
