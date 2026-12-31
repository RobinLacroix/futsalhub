/** Espace joueur, « Ma fiche » : la carte du plan, qui l'ouvre en entier au toucher. */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../../contexts/ThemeContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { haptics } from '../../lib/design/haptics';
import { isDeviceOffline } from '../../lib/offline/networkReachability';
import { Badge, Button, Card, EmptyState, Sheet, Text } from '../ui';
import { DashboardTile } from '../players/PlayerDashboard';
import { fmPalette } from '../players/fmPalette';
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

export function MyPlanCard() {
  const { theme } = useTheme();
  const { markRead } = useNotifications();
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acking, setAcking] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlan(await getMyPlan());
      setError(null);
    } catch {
      setError((await isDeviceOffline()) ? 'Tu es hors ligne.' : 'Ton plan ne se charge pas.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const moment = plan ? openMoment(plan) : null;
  const answered = !!plan && !!moment && plan.objectives.every((o) => findReview(o, moment, 'player'));
  const locked = !!plan && !!moment && plan.objectives.every((o) => findReview(o, moment, 'player')?.locked);
  const updated = !!plan?.shared_at && new Date(plan.updated_at) > new Date(plan.shared_at);
  const toRead = plan?.status === 'shared' && !plan.acknowledged_at;
  /** Ce que le joueur a à faire, sinon rien : la carte ne réclame que ce qui l'attend. */
  const todo = toRead ? 'À lire' : moment && !answered ? `${MOMENT_LABELS[moment]} à faire` : null;
  const text = loading ? 'Chargement…'
    : plan ? plan.role_title || 'Rôle à définir'
    : error ? `${error} Toucher pour réessayer.`
    : 'Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff.';

  const press = () => {
    if (loading) return;
    if (!plan && error) { void load(); return; }
    setOpen(true);
    void markRead(['plan_shared', 'plan_review_due']);
  };

  return (
    <>
      <DashboardTile
        title="Mon plan"
        hint={plan ? `jusqu’au ${day(plan.ends_on)}` : undefined}
        summary={[todo, text, ...(plan?.objectives ?? []).map((o) => `Axe ${o.position} : ${o.title}`)].filter(Boolean).join('. ')}
        onPress={press}
        p={fmPalette(theme.colors, theme.scheme)}
        style={{ flexGrow: 1 }}
      >
        {todo && <Badge label={todo} tone="accent" size="sm" />}
        {plan?.status === 'closed' && <Badge label="Terminé" tone="neutral" size="sm" icon="checkmark-done-outline" />}
        <Text variant={plan ? 'headline' : 'caption'} tone={plan ? 'primary' : 'tertiary'} numberOfLines={2}>{text}</Text>
        {plan?.objectives.map((o) => (
          <Text key={o.id} variant="callout" tone="secondary" numberOfLines={1}>Axe {o.position} : {o.title}</Text>
        ))}
      </DashboardTile>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Mon plan" maxHeight="92%"
        subtitle={plan ? `${plan.cycle_name}, du ${day(plan.starts_on)} au ${day(plan.ends_on)}` : undefined}
      >
        {!plan ? (
          <EmptyState
            icon="flag-outline"
            title="Pas encore de plan"
            description="Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff."
            compact
          />
        ) : (
          <>
            {error && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
            {plan.status === 'closed' && <Badge label="Terminé" tone="neutral" size="sm" icon="checkmark-done-outline" />}
            {plan.status === 'shared' && updated && (
              <Text variant="caption" tone="tertiary">Mis à jour le {day(plan.updated_at)}</Text>
            )}

            {/* Une seule action à la fois : lire d'abord, se situer ensuite. */}
            {toRead ? (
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

            {/* Dans la feuille : iOS n'empile pas deux modales sœurs. */}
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
        )}
      </Sheet>
    </>
  );
}
