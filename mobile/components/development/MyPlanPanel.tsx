/** Espace joueur, « Ma fiche », premier segment. */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../../contexts/ThemeContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { haptics } from '../../lib/design/haptics';
import { isDeviceOffline } from '../../lib/offline/networkReachability';
import { Badge, Button, Card, EmptyState, Screen, SkeletonDetail, Text } from '../ui';
import { PlanReadView } from './PlanReadView';
import { ReviewSheet } from './ReviewSheet';
import {
  MOMENT_LABELS,
  acknowledgeMyPlan,
  findReview,
  getMyPlan,
  openMoment,
  submitMyReview,
  type MyPlan,
} from '../../lib/services/developmentPlans';

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

export function MyPlanPanel() {
  const { theme } = useTheme();
  const { markRead } = useNotifications();
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acking, setAcking] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlan(await getMyPlan());
      setError(null);
      void markRead(['plan_shared', 'plan_review_due']);
    } catch {
      setError((await isDeviceOffline()) ? 'Tu es hors ligne.' : 'Ton plan ne se charge pas.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [markRead]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const acknowledge = async () => {
    if (!plan) return;
    setAcking(true);
    try {
      await acknowledgeMyPlan(plan.id);
      haptics.success();
      await load();
    } catch {
      haptics.error();
      setError('La confirmation n’est pas partie. Réessaie.');
    } finally {
      setAcking(false);
    }
  };

  if (loading) return <Screen><SkeletonDetail /></Screen>;

  if (!plan) {
    return (
      <Screen onRefresh={() => { setRefreshing(true); void load(); }} refreshing={refreshing}>
        {error ? (
          <EmptyState icon="cloud-offline-outline" title={error} tone="negative" action={{ label: 'Réessayer', onPress: () => { void load(); } }} />
        ) : (
          <EmptyState
            icon="flag-outline"
            title="Pas encore de plan"
            description="Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff."
          />
        )}
      </Screen>
    );
  }

  const moment = openMoment(plan);
  const answered = moment ? plan.objectives.every((o) => findReview(o, moment, 'player')) : false;
  const locked = moment ? plan.objectives.every((o) => findReview(o, moment, 'player')?.locked) : false;
  const updated = plan.shared_at !== null && new Date(plan.updated_at) > new Date(plan.shared_at);

  return (
    <>
      <Screen onRefresh={() => { setRefreshing(true); void load(); }} refreshing={refreshing}>
        <View style={{ gap: theme.space.md, paddingTop: theme.space.lg }}>
          {error && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
          <View style={{ gap: theme.space.xs }}>
            <Text variant="callout" tone="secondary">
              {plan.cycle_name}, du {day(plan.starts_on)} au {day(plan.ends_on)}
            </Text>
            {plan.status === 'closed' && <Badge label="Terminé" tone="neutral" size="sm" icon="checkmark-done-outline" />}
            {plan.status === 'shared' && updated && (
              <Text variant="caption" tone="tertiary">Mis à jour le {day(plan.updated_at)}</Text>
            )}
          </View>

          {/* Une seule action à la fois : lire d'abord, se situer ensuite. */}
          {plan.status === 'shared' && !plan.acknowledged_at ? (
            <Button label="J’ai lu mon plan" icon="checkmark-outline" onPress={acknowledge} loading={acking} disabled={acking} size="lg" block />
          ) : moment ? (
            <Card variant="raised" padding="lg" style={{ gap: theme.space.md }}>
              <Text variant="headline">{MOMENT_LABELS[moment]}</Text>
              <Text variant="body" tone="secondary">
                {answered ? 'Ton avis est enregistré. Le staff publiera le sien.' : 'Situe-toi sur chaque axe, en une minute.'}
              </Text>
              {!locked && (
                <Button
                  label={answered ? 'Modifier mon avis' : 'Faire mon point'}
                  variant={answered ? 'secondary' : 'primary'}
                  onPress={() => setReviewing(true)}
                  block
                />
              )}
            </Card>
          ) : null}

          <PlanReadView plan={plan} viewer="player" />
        </View>
      </Screen>

      {moment && (
        <ReviewSheet
          visible={reviewing}
          onClose={() => setReviewing(false)}
          author="player"
          moment={moment}
          objectives={plan.objectives}
          submit={submitMyReview}
          onDone={() => { setReviewing(false); void load(); }}
        />
      )}
    </>
  );
}
