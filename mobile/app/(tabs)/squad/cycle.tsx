/** Vue du cycle : ce qu'il reste à faire, joueur par joueur. */
import { useCallback, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { addDays, format, parseISO } from 'date-fns';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../contexts/ActiveTeamContext';
import { useActiveSeason } from '../../../contexts/ActiveSeasonContext';
import { haptics } from '../../../lib/design/haptics';
import { isDeviceOffline } from '../../../lib/offline/networkReachability';
import { Badge, Button, Card, ChipGroup, EmptyState, Screen, SkeletonList, Text } from '../../../components/ui';
import { CycleFormSheet } from '../../../components/development/CycleFormSheet';
import {
  MOMENT_LABELS,
  closeCycle,
  currentCycle,
  getCycleOverview,
  getTeamCycles,
  openReview,
  type CycleRow,
  type DevelopmentCycle,
} from '../../../lib/services/developmentPlans';
import {
  cyclePeriod,
  isoToFr,
  matchesFilter,
  nextGroupMoment,
  rowMoment,
  rowStatus,
  urgency,
  type CycleFilter,
} from '../../../lib/developmentCycle';
import { usePlayerRouteBase } from '../../../components/players/PlayerLink';

const FILTERS: { value: CycleFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'none', label: 'Sans plan' },
  { value: 'unread', label: 'Non lu' },
  { value: 'todo', label: 'Point à faire' },
];

export default function CycleScreen() {
  const router = useRouter();
  const base = usePlayerRouteBase();
  const { theme } = useTheme();
  const { activeTeamId, teams, canEditTeam, canEditActiveTeam } = useActiveTeam();
  const { activeSeason } = useActiveSeason();
  const today = format(new Date(), 'yyyy-MM-dd');

  const [cycle, setCycle] = useState<DevelopmentCycle | null>(null);
  // Deux cycles ouverts se suivent quand le premier attend encore des bilans.
  const [openCycles, setOpenCycles] = useState<DevelopmentCycle[]>([]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [rows, setRows] = useState<CycleRow[]>([]);
  const [filter, setFilter] = useState<CycleFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<'create' | 'edit' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!activeTeamId || !canEditActiveTeam) { setLoading(false); return; }
    try {
      const open = (await getTeamCycles(activeTeamId)).filter((c) => !c.closed_at);
      const current = open.find((c) => c.id === chosenId) ?? currentCycle(open, today);
      setOpenCycles(open);
      setRows(current ? await getCycleOverview(current.id) : []);
      setCycle(current);
      setError(null);
    } catch (e) {
      setError((await isDeviceOffline()) ? 'Tu es hors ligne.' : e instanceof Error ? e.message : 'Le cycle ne se charge pas.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTeamId, canEditActiveTeam, today, chosenId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter)).sort((a, b) => urgency(a) - urgency(b) || a.last_name.localeCompare(b.last_name, 'fr')),
    [rows, filter],
  );
  const options = FILTERS.map((f) => ({ ...f, label: `${f.label} ${rows.filter((r) => matchesFilter(r, f.value)).length}` }));
  const next = nextGroupMoment(rows);
  const toOpen = next
    ? rows.filter((r) => r.status === 'shared' && !r.starts_on && !(next === 'midpoint' ? r.midpoint_opened_at : r.final_opened_at)).length
    : 0;

  const act = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    try {
      await action();
      haptics.success();
      await load();
    } catch (e) {
      haptics.error();
      Alert.alert(failure, e instanceof Error ? e.message : 'Une erreur est survenue.');
    } finally {
      setBusy(false);
    }
  };

  const confirmOpen = () => {
    if (!cycle || !next) return;
    Alert.alert(`Ouvrir le ${MOMENT_LABELS[next].toLowerCase()} ?`, `${toOpen} joueur${toOpen > 1 ? 's' : ''} à prévenir. Les joueurs aux dates décalées ne sont pas concernés.`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Ouvrir', onPress: () => { void act(() => openReview(cycle.id, next), 'Point non ouvert'); } },
    ]);
  };

  if (loading) return <Screen><SkeletonList rows={8} /></Screen>;

  if (error) {
    return (
      <Screen>
        <EmptyState icon="cloud-offline-outline" tone="negative" title={error} action={{ label: 'Réessayer', onPress: () => { setLoading(true); void load(); } }} />
      </Screen>
    );
  }

  if (!canEditActiveTeam) {
    return <Screen><EmptyState icon="lock-closed-outline" title="Réservé au staff de cette équipe" /></Screen>;
  }

  return (
    <>
      <Screen onRefresh={() => { setRefreshing(true); void load(); }} refreshing={refreshing}>
        {!cycle ? (
          <EmptyState
            icon="flag-outline"
            title="Aucun cycle en cours"
            description="Un cycle fixe la période sur laquelle chaque joueur travaille ses axes. Six semaines par défaut."
            action={{ label: 'Créer un cycle', onPress: () => setForm('create') }}
          />
        ) : (
          <View style={{ gap: theme.space.md, paddingTop: theme.space.lg }}>
            <View style={{ gap: theme.space.xs }}>
              <Text variant="title" accessibilityRole="header">{cycle.name}</Text>
              <Text variant="callout" tone="secondary">{cyclePeriod(cycle)}, point le {isoToFr(cycle.midpoint_on)}</Text>
            </View>

            {openCycles.length > 1 && (
              <ChipGroup label="Choisir le cycle" options={openCycles.map((c) => ({ value: c.id, label: `${c.name}, ${isoToFr(c.starts_on)}` }))} value={cycle.id} onChange={setChosenId} />
            )}

            <ChipGroup label="Filtrer les joueurs" options={options} value={filter} onChange={setFilter} />

            {next && (
              <Button label={`Ouvrir le ${MOMENT_LABELS[next].toLowerCase()}`} variant="secondary" icon="megaphone-outline" onPress={confirmOpen} disabled={busy} block />
            )}

            {visible.length === 0 && <EmptyState icon="checkmark-done-outline" title="Rien à faire ici" compact />}
            {visible.map((r) => {
              const m = rowMoment(r);
              const gap = m ? r[m].max_gap : null;
              const status = rowStatus(r);
              const name = `${r.first_name} ${r.last_name}`;
              return (
                <Card
                  key={r.player_id}
                  variant="raised"
                  padding="md"
                  accessibilityLabel={`${name}, ${status}`}
                  onPress={() => router.push({ pathname: `${base}/plan`, params: { playerId: r.player_id, cycleId: cycle.id, name } })}
                  style={{ gap: theme.space.xs }}
                >
                  <Text variant="headline">{name}</Text>
                  <Text variant="callout" tone="secondary">{status}</Text>
                  {r.objectives.filter(Boolean).length > 0 && (
                    <Text variant="callout" tone="tertiary">{r.objectives.filter(Boolean).join(' · ')}</Text>
                  )}
                  {gap !== null && gap > 0 && (
                    <View style={{ alignSelf: 'flex-start' }}>
                      <Badge label="Écart à discuter" tone="warning" size="sm" icon="chatbubbles-outline" />
                    </View>
                  )}
                </Card>
              );
            })}

            <Button label="Modifier les dates ou les équipes" variant="ghost" icon="create-outline" onPress={() => setForm('edit')} disabled={busy} />
            {!openCycles.some((c) => c.starts_on > cycle.ends_on) && (
              <Button label="Préparer le cycle suivant" variant="ghost" icon="add" onPress={() => setForm('create')} disabled={busy} />
            )}
            {rows.length > 0 && !rows.some((r) => r.status === 'shared') && cycle.ends_on <= today && (
              <Button label="Terminer le cycle" variant="secondary" onPress={() => { void act(() => closeCycle(cycle.id), 'Cycle non terminé'); }} disabled={busy} block />
            )}
          </View>
        )}
      </Screen>

      <CycleFormSheet
        visible={form !== null}
        onClose={() => setForm(null)}
        onSaved={() => { setForm(null); void load(); }}
        cycle={form === 'edit' ? cycle : null}
        teams={teams.filter((t) => canEditTeam(t.id))}
        activeTeamId={activeTeamId}
        season={activeSeason}
        startsOn={form === 'create' && cycle && cycle.ends_on >= today ? format(addDays(parseISO(cycle.ends_on), 1), 'yyyy-MM-dd') : today}
      />
    </>
  );
}
