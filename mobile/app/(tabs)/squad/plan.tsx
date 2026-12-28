/** Plan d'un joueur sur un cycle, côté staff : préparer, partager, faire le point, clore. */
import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../../contexts/ThemeContext';
import { useLeaveGuard } from '../../../hooks/useLeaveGuard';
import { usePlanSaver, type SaveState } from '../../../hooks/usePlanSaver';
import { useStaffNote } from '../../../hooks/useStaffNote';
import { haptics } from '../../../lib/design/haptics';
import { isDeviceOffline } from '../../../lib/offline/networkReachability';
import { Badge, Button, Card, ChipGroup, EmptyState, Input, Screen, Section, SkeletonDetail, Text } from '../../../components/ui';
import { PlanEditor } from '../../../components/development/PlanEditor';
import { PlanReadView } from '../../../components/development/PlanReadView';
import { ReviewSheet } from '../../../components/development/ReviewSheet';
import {
  MOMENT_LABELS,
  OUTCOMES,
  closePlan,
  findReview,
  getPlayerPlan,
  missingForShare,
  openMoment,
  openReview,
  publishReview,
  sharePlan,
  startPlan,
  submitStaffReview,
  toDraft,
  type ObjectiveOutcome,
  type PlanDraft,
  type ReviewMoment,
  type StaffPlan,
} from '../../../lib/services/developmentPlans';

const SAVE_LABEL: Record<SaveState, string> = {
  saved: 'Enregistré',
  dirty: 'Non enregistré',
  saving: 'Enregistrement…',
  error: 'Non enregistré',
  conflict: 'Modifié ailleurs',
};

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');

export default function PlayerPlanScreen() {
  const { playerId, cycleId, name } = useLocalSearchParams<{ playerId: string; cycleId: string; name?: string }>();
  const { theme } = useTheme();
  const [plan, setPlan] = useState<StaffPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlan(await getPlayerPlan(playerId, cycleId));
      setError(null);
    } catch (e) {
      setError((await isDeviceOffline()) ? 'Tu es hors ligne.' : messageOf(e));
    } finally {
      setLoading(false);
    }
  }, [playerId, cycleId]);

  useEffect(() => { void load(); }, [load]);

  const start = async (copyPrevious: boolean) => {
    setStarting(true);
    try {
      await startPlan(cycleId, playerId, copyPrevious);
      await load();
    } catch (e) {
      Alert.alert('Plan non créé', messageOf(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg.canvas }}>
      <Stack.Screen options={{ title: name || 'Plan du joueur' }} />
      {loading ? (
        <Screen><SkeletonDetail /></Screen>
      ) : error ? (
        <Screen>
          <EmptyState icon="cloud-offline-outline" tone="negative" title={error}
            action={{ label: 'Réessayer', onPress: () => { setLoading(true); void load(); } }} />
        </Screen>
      ) : !plan ? (
        <Screen>
          <EmptyState
            icon="flag-outline"
            title="Aucun plan sur ce cycle"
            description="« Reprendre le précédent » garde le rôle, les points forts et les axes à poursuivre."
            action={{ label: starting ? 'Création…' : 'Reprendre le précédent', onPress: () => { if (!starting) void start(true); } }}
            secondaryAction={{ label: 'Partir de zéro', onPress: () => { if (!starting) void start(false); } }}
          />
        </Screen>
      ) : (
        // La clé remonte l'éditeur quand le serveur a une version plus récente que lui.
        <LoadedPlan key={`${plan.id}-${plan.version}-${plan.status}`} plan={plan} reload={load} />
      )}
    </View>
  );
}

function LoadedPlan({ plan, reload: reloadPlan }: { plan: StaffPlan; reload: () => Promise<void> }) {
  const { theme } = useTheme();
  const isDraft = plan.status === 'draft';
  const [draft, setDraft] = useState<PlanDraft>(() => toDraft(plan));
  const [editing, setEditing] = useState(isDraft);
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const { state, message, change, flush } = usePlanSaver(plan.id, plan.version, isDraft);
  const staffNote = useStaffNote(plan.id, plan.staff_note);
  // Recharger remonte l'écran : la note du staff doit être partie avant, sinon elle serait effacée.
  const reload = async () => { if (await staffNote.save()) await reloadPlan(); };

  useLeaveGuard(staffNote.dirty || (state !== 'saved' && state !== 'saving'), {
    title: 'Quitter sans enregistrer ?',
    message: 'Tes dernières modifications ne sont pas enregistrées.',
    stay: 'Rester',
    leave: 'Quitter',
  });

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      haptics.error();
      Alert.alert(failure, messageOf(e));
      return; // pas de rechargement : il effacerait une saisie non enregistrée
    } finally {
      setBusy(false);
    }
    haptics.success();
    await reload();
  };

  const edit = (next: PlanDraft) => { setDraft(next); change(next); };

  const share = () => {
    const missing = missingForShare(draft);
    if (missing) { Alert.alert('Plan incomplet', missing); return; }
    Alert.alert('Partager ce plan ?', 'Le joueur le verra dans Ma fiche. Ta note staff reste invisible.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Partager',
        onPress: () => { void run(async () => {
          // Sans ce garde-fou, on partagerait un plan dont la dernière phrase n'est pas partie.
          if (!(await flush())) throw new Error('Tes dernières modifications ne sont pas enregistrées.');
          await sharePlan(plan.id);
        }, 'Plan non partagé'); },
      },
    ]);
  };

  const moment = openMoment(plan);
  const lockedPositions = plan.objectives.filter((o) => o.reviews.length > 0).map((o) => o.position);

  return (
    <>
      <Screen form>
        <View style={{ gap: theme.space.md, paddingTop: theme.space.lg }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm, alignItems: 'center' }}>
            <Badge label={isDraft ? 'Brouillon' : plan.status === 'closed' ? 'Terminé' : 'Partagé'} tone={isDraft ? 'warning' : 'accent'} />
            {plan.status === 'shared' && (
              <Badge
                label={plan.acknowledged_at ? 'Lu' : 'Non lu'}
                tone={plan.acknowledged_at ? 'positive' : 'neutral'}
                icon={plan.acknowledged_at ? 'checkmark-outline' : 'time-outline'}
              />
            )}
            {editing && <Text variant="callout" tone="secondary" accessibilityLiveRegion="polite">{SAVE_LABEL[state]}</Text>}
          </View>

          {message && (
            <Card variant="flat" padding="md" style={{ gap: theme.space.sm }}>
              <Text variant="callout" tone="negative" accessibilityRole="alert">{message}</Text>
              {state === 'conflict' ? (
                <Button label="Recharger la dernière version" variant="secondary" onPress={() => { void reload(); }} />
              ) : (
                <Button label="Réessayer" variant="secondary" onPress={() => { void flush(); }} />
              )}
            </Card>
          )}

          {editing ? (
            <PlanEditor value={draft} onChange={edit} lockedPositions={lockedPositions} />
          ) : (
            <PlanReadView plan={plan} viewer="staff" />
          )}

          {isDraft && <Button label="Partager au joueur" icon="paper-plane-outline" onPress={share} loading={busy} disabled={busy} size="lg" block />}

          {plan.status === 'shared' && editing && (
            <View style={{ gap: theme.space.sm }}>
              <Button
                label="Mettre à jour le plan"
                onPress={() => {
                  const missing = missingForShare(draft);
                  if (missing) { Alert.alert('Plan incomplet', missing); return; }
                  void flush().then((ok) => { if (ok) { haptics.success(); void reload(); setEditing(false); } });
                }}
                loading={state === 'saving'}
                disabled={state === 'saved' || state === 'saving'}
                size="lg"
                block
              />
              <Text variant="caption" tone="tertiary">Changer un axe demande au joueur une nouvelle lecture.</Text>
            </View>
          )}

          {plan.status === 'shared' && !editing && (
            <SharedActions plan={plan} moment={moment} busy={busy} run={run}
              onReview={() => setReviewing(true)} onEdit={() => setEditing(true)} />
          )}

          <StaffNote value={staffNote} />
        </View>
      </Screen>

      {moment && (
        <ReviewSheet
          visible={reviewing}
          onClose={() => setReviewing(false)}
          author="staff"
          moment={moment}
          objectives={plan.objectives}
          submit={submitStaffReview}
          onDone={() => { setReviewing(false); void reload(); }}
        />
      )}
    </>
  );
}

function SharedActions({ plan, moment, busy, run, onReview, onEdit }: {
  plan: StaffPlan;
  moment: ReviewMoment | null;
  busy: boolean;
  run: (action: () => Promise<unknown>, failure: string) => Promise<void>;
  onReview: () => void;
  onEdit: () => void;
}) {
  const { theme } = useTheme();
  const [outcomes, setOutcomes] = useState<Record<number, ObjectiveOutcome>>({});
  const staffDone = moment ? plan.objectives.every((o) => findReview(o, moment, 'staff')) : false;
  const finalPublished = plan.objectives.length > 0 && plan.objectives.every((o) => findReview(o, 'final', 'staff')?.published_at);
  const next: ReviewMoment | null = moment ? null : !plan.midpoint_opened_at ? 'midpoint' : !plan.final_opened_at ? 'final' : null;

  return (
    <View style={{ gap: theme.space.md }}>
      {moment && !staffDone && (
        <Button label={`Donner mon avis, ${MOMENT_LABELS[moment].toLowerCase()}`} onPress={onReview} size="lg" block />
      )}
      {moment && staffDone && (
        <>
          <Button
            label="Publier au joueur"
            icon="paper-plane-outline"
            onPress={() => { void run(() => publishReview(plan.id, moment), 'Point non publié'); }}
            loading={busy}
            disabled={busy}
            size="lg"
            block
          />
          {plan.objectives.some((o) => !findReview(o, moment, 'player')) && (
            <Text variant="callout" tone="secondary">Le joueur n&apos;a pas répondu partout. Après publication, il ne pourra plus le faire.</Text>
          )}
        </>
      )}

      {finalPublished && (
        <Card variant="raised" padding="lg" style={{ gap: theme.space.lg }}>
          <Text variant="headline">Décision par axe</Text>
          {plan.objectives.map((o) => (
            <View key={o.id} style={{ gap: theme.space.sm }}>
              <Text variant="body">{o.title}</Text>
              <ChipGroup label={`Décision pour ${o.title}`} options={OUTCOMES} value={(outcomes[o.position] ?? '') as ObjectiveOutcome}
                onChange={(v) => setOutcomes((prev) => ({ ...prev, [o.position]: v }))} />
            </View>
          ))}
          <Button
            label="Terminer le plan"
            onPress={() => { void run(() => closePlan(plan.id, outcomes), 'Plan non terminé'); }}
            loading={busy}
            disabled={busy || plan.objectives.some((o) => !outcomes[o.position])}
            block
          />
        </Card>
      )}

      {next && (
        <View style={{ gap: theme.space.sm }}>
          <Button label={`Ouvrir le ${MOMENT_LABELS[next].toLowerCase()}`} variant="secondary"
            onPress={() => { void run(() => openReview(plan.cycle_id, next, plan.id), 'Point non ouvert'); }} disabled={busy} block />
          <Text variant="caption" tone="tertiary">Pour ce joueur seulement.</Text>
        </View>
      )}
      <Button label="Modifier le plan" variant="secondary" icon="create-outline" onPress={onEdit} disabled={busy} block />
      {!finalPublished && (
        <Button
          label="Clore sans bilan"
          variant="ghost"
          disabled={busy}
          onPress={() =>
            Alert.alert('Clore sans bilan ?', 'Pour un joueur qui quitte le groupe. Le plan reste dans son historique.', [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Clore', style: 'destructive', onPress: () => { void run(() => closePlan(plan.id), 'Plan non clos'); } },
            ])
          }
        />
      )}
    </View>
  );
}

function StaffNote({ value }: { value: ReturnType<typeof useStaffNote> }) {
  const { note, dirty, failed, change, save } = value;
  return (
    <Section title="Note du staff" subtitle="Jamais visible du joueur.">
      <Input
        label="Note"
        value={note}
        onChangeText={change}
        onBlur={() => { void save(); }}
        maxLength={4000}
        multiline
        inputStyle={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }}
        hint={dirty ? 'Enregistrement…' : 'Enregistré'}
        error={failed ? 'Note non enregistrée' : undefined}
      />
      {failed && <Button label="Réessayer" variant="secondary" onPress={() => { void save(); }} />}
    </Section>
  );
}
