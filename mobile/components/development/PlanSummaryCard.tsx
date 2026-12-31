/** Première section de la fiche joueur côté staff : l'état du plan et l'accès direct. */
import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { format } from 'date-fns';
import { Button, EmptyState, SkeletonList, Text } from '../ui';
import { currentCycle, getPlayerPlan, getTeamCycles, type DevelopmentCycle, type StaffPlan } from '../../lib/services/developmentPlans';
import { usePlayerRouteBase } from '../players/PlayerLink';
import { DashboardTile } from '../players/PlayerDashboard';
import type { FMPalette } from '../players/fmPalette';

function usePlanSummary(playerId: string, teamId: string) {
  const [cycle, setCycle] = useState<DevelopmentCycle | null>(null);
  const [plan, setPlan] = useState<StaffPlan | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    try {
      const current = currentCycle(await getTeamCycles(teamId), format(new Date(), 'yyyy-MM-dd'));
      setPlan(current ? await getPlayerPlan(playerId, current.id) : null);
      setCycle(current);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [playerId, teamId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return { cycle, plan, state, load };
}

interface PlanSummaryProps { playerId: string; playerName: string; teamId: string }

/** Même contenu en brique du tableau de bord tablette : elle ouvre le plan lui-même. */
export function PlanSummaryTile({ playerId, playerName, teamId, p }: PlanSummaryProps & { p: FMPalette }) {
  const router = useRouter();
  const base = usePlayerRouteBase();
  const { cycle, plan, state, load } = usePlanSummary(playerId, teamId);
  const role = plan ? plan.role_title || 'Rôle à définir' : null;
  const text =
    state === 'loading' ? 'Chargement…'
    : state === 'error' ? 'Le plan ne se charge pas, toucher pour réessayer'
    : !cycle ? 'Aucun cycle en cours'
    : role ?? 'Aucun plan sur ce cycle';

  const open = () => {
    if (state === 'loading') return;
    if (state === 'error') void load();
    else if (!cycle) router.push(`${base}/cycle`);
    else router.push({ pathname: `${base}/plan`, params: { playerId, cycleId: cycle.id, name: playerName } });
  };

  return (
    <DashboardTile title="Plan individuel" summary={text} onPress={open} p={p} style={{ flexGrow: 1 }}>
      <Text variant="callout" weight={role ? '700' : undefined} tone={role ? 'primary' : 'tertiary'} numberOfLines={2}>{text}</Text>
      {plan?.objectives.slice(0, 2).map((o) => (
        <Text key={o.id} variant="caption" tone="secondary" numberOfLines={1}>Axe {o.position} : {o.title || 'à compléter'}</Text>
      ))}
    </DashboardTile>
  );
}

export function PlanSummaryCard({ playerId, playerName, teamId }: PlanSummaryProps) {
  const router = useRouter();
  const base = usePlayerRouteBase();
  const { cycle, plan, state, load } = usePlanSummary(playerId, teamId);

  if (state === 'loading') return <SkeletonList rows={2} />;
  if (state === 'error') {
    return <EmptyState icon="cloud-offline-outline" title="Le plan ne se charge pas" tone="negative" compact action={{ label: 'Réessayer', onPress: () => { void load(); } }} />;
  }
  if (!cycle) {
    return <EmptyState icon="flag-outline" title="Aucun cycle en cours" compact action={{ label: 'Créer un cycle', onPress: () => router.push(`${base}/cycle`) }} />;
  }
  return (
    <>
      {plan ? (
        <>
          <Text variant="headline">{plan.role_title || 'Rôle à définir'}</Text>
          {plan.objectives.map((o) => (
            <Text key={o.id} variant="body" tone="secondary">Axe {o.position} : {o.title || 'à compléter'}</Text>
          ))}
        </>
      ) : (
        <Text variant="body" tone="secondary">Aucun plan sur « {cycle.name} ».</Text>
      )}
      <Button
        label={plan ? 'Ouvrir le plan' : 'Préparer le plan'}
        variant="secondary"
        icon="flag-outline"
        onPress={() => router.push({ pathname: `${base}/plan`, params: { playerId, cycleId: cycle.id, name: playerName } })}
        block
      />
    </>
  );
}
