'use client';

/** Plan d'un joueur, côté staff : saisir, partager, faire le point, clore, imprimer. */
import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { format } from 'date-fns';
import { useActiveTeam } from '../../../../hooks/useActiveTeam';
import { usePlanSaver, type SaveState } from '../../../../hooks/usePlanSaver';
import { useStaffNote } from '../../../../hooks/useStaffNote';
import { useUnsavedGuard } from '../../../../hooks/useUnsavedGuard';
import { useTheme } from '../../../../contexts/ThemeContext';
import { PlanDocument } from '@/components/development/PlanDocument';
import { PlanForm } from '@/components/development/PlanForm';
import { ReviewForm } from '@/components/development/ReviewForm';
import { Btn, ErrorNote, Panel, TextField } from '@/components/development/fields';
import { cyclePeriod } from '@/lib/developmentCycle';
import { playersService } from '@/lib/services/playersService';
import {
  MOMENT_LABELS,
  OUTCOMES,
  closePlan,
  currentCycle,
  findReview,
  getPlayerPlan,
  getTeamCycles,
  missingForShare,
  openMoment,
  openReview,
  publishReview,
  sharePlan,
  startPlan,
  submitStaffReview,
  toDraft,
  type DevelopmentCycle,
  type ObjectiveOutcome,
  type PlanDraft,
  type ReviewMoment,
  type StaffPlan,
} from '@/lib/services/developmentPlansService';

const SAVE_LABEL: Record<SaveState, string> = {
  saved: 'Enregistré',
  dirty: 'Non enregistré',
  saving: 'Enregistrement…',
  error: 'Non enregistré',
  conflict: 'Modifié ailleurs',
};
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');

export default function PlayerPlanPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const cycleId = useSearchParams().get('cycle');
  const { activeTeam, canEditActiveTeam, loading: teamsLoading } = useActiveTeam();
  const teamId = activeTeam?.id;
  const { theme } = useTheme();
  const c = theme.colors;
  const [name, setName] = useState('');
  const [cycle, setCycle] = useState<DevelopmentCycle | null>(null);
  const [plan, setPlan] = useState<StaffPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    if (!teamId || !canEditActiveTeam) return;
    try {
      const [player, cycles] = await Promise.all([playersService.getPlayerById(playerId), getTeamCycles(teamId)]);
      const current = cycles.find((x) => x.id === cycleId) ?? currentCycle(cycles, format(new Date(), 'yyyy-MM-dd'));
      setPlan(current ? await getPlayerPlan(playerId, current.id) : null);
      setCycle(current);
      setName(player ? `${player.first_name} ${player.last_name}` : '');
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  }, [playerId, teamId, cycleId, canEditActiveTeam]);
  useEffect(() => { void load(); }, [load]);

  const start = async (copyPrevious: boolean) => {
    if (!cycle) return;
    setStarting(true);
    try {
      await startPlan(cycle.id, playerId, copyPrevious);
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setStarting(false);
    }
  };

  let body;
  if (!teamsLoading && !canEditActiveTeam) {
    body = <p>Réservé au staff de cette équipe.</p>;
  } else if (loading) {
    body = <p>Chargement…</p>;
  } else if (error) {
    body = <div className="flex flex-col items-start gap-3"><ErrorNote>{error}</ErrorNote><Btn onClick={() => void load()}>Réessayer</Btn></div>;
  } else if (!cycle) {
    body = <p>Aucun cycle en cours. <Link href="/webapp/manager/squad/cycle" className="underline">Créer un cycle</Link></p>;
  } else {
    body = (
      <>
        <h1 className="text-2xl font-bold">{name}</h1>
        <p className="mb-4" style={{ color: c.text.secondary }}>
          {cycle.name}, {cyclePeriod(plan?.starts_on && plan.ends_on ? { ...cycle, starts_on: plan.starts_on, ends_on: plan.ends_on } : cycle)}
        </p>
        {plan ? (
          // La clé remonte l'éditeur quand le serveur a une version plus récente que lui.
          <LoadedPlan key={`${plan.id}-${plan.version}-${plan.status}`} plan={plan} reload={load} />
        ) : (
          <Panel title="Aucun plan sur ce cycle">
            <p>« Reprendre le précédent » garde le rôle, les points forts et les axes à poursuivre.</p>
            <div className="flex flex-wrap gap-3">
              <Btn tone="primary" disabled={starting} onClick={() => void start(true)}>Reprendre le précédent</Btn>
              <Btn disabled={starting} onClick={() => void start(false)}>Partir de zéro</Btn>
            </div>
          </Panel>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pb-12" style={{ color: c.text.primary }}>
      <div className="mb-4 flex gap-6 print:hidden">
        <Link href="/webapp/manager/squad/cycle" className="inline-flex min-h-11 items-center underline">Cycle en cours</Link>
        <Link href={`/webapp/manager/squad/${playerId}`} className="inline-flex min-h-11 items-center underline">Fiche du joueur</Link>
      </div>
      {body}
      <style jsx global>{`
        @media print {
          aside, header { display: none !important; }
          body, main { background: #fff !important; margin: 0 !important; padding: 0 !important; }
        }
      `}</style>
    </div>
  );
}

/** Le plan tel qu'il est saisi, pour l'aperçu d'un brouillon. */
function preview(plan: StaffPlan, d: PlanDraft): StaffPlan {
  return {
    ...plan,
    ...d,
    objectives: d.objectives.map((o, i) => ({
      ...o, id: plan.objectives[i]?.id ?? `axe-${i}`, position: i + 1, outcome: null, reviews: plan.objectives[i]?.reviews ?? [],
    })),
  };
}

function LoadedPlan({ plan, reload: reloadPlan }: { plan: StaffPlan; reload: () => Promise<void> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const isDraft = plan.status === 'draft';
  const [draft, setDraft] = useState<PlanDraft>(() => toDraft(plan));
  const [editing, setEditing] = useState(isDraft);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { state, message, change, flush, discard } = usePlanSaver(plan.id, plan.version, isDraft);
  const staffNote = useStaffNote(plan.id, plan.staff_note);
  // Recharger remonte l'écran : la note du staff doit être partie avant, sinon elle serait effacée.
  const reload = async () => { if (await staffNote.save()) await reloadPlan(); };

  // Un brouillon en attente part tout seul à la sortie de la page, sauf s'il a déjà échoué.
  useUnsavedGuard(staffNote.failed || state === 'error' || state === 'conflict' || (!isDraft && state === 'dirty'));

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (e) {
      setActionError(messageOf(e));
      return; // pas de rechargement : il effacerait une saisie non enregistrée
    } finally {
      setBusy(false);
    }
    await reload();
  };

  const share = () => {
    const missing = missingForShare(draft);
    if (missing) { setActionError(missing); return; }
    if (!window.confirm('Partager ce plan ? Le joueur le verra dans Ma fiche. Ta note staff reste invisible.')) return;
    void run(async () => {
      // Sans ce garde-fou, on partagerait un plan dont la dernière phrase n'est pas partie.
      if (!(await flush())) throw new Error('Tes dernières modifications ne sont pas enregistrées.');
      await sharePlan(plan.id);
    });
  };

  const update = async () => {
    const missing = missingForShare(draft);
    if (missing) { setActionError(missing); return; }
    setActionError(null);
    if (await flush()) { setEditing(false); await reload(); }
  };

  const status = isDraft ? 'Brouillon' : plan.status === 'closed' ? 'Terminé' : plan.acknowledged_at ? 'Partagé, lu' : 'Partagé, non lu';
  const lockedPositions = plan.objectives.filter((o) => o.reviews.length > 0).map((o) => o.position);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        <span className="font-semibold">{status}</span>
        <span role="status" style={{ color: c.text.secondary }}>{editing ? SAVE_LABEL[state] : ''}</span>
        {!editing && <Btn onClick={() => window.print()}>Imprimer ou enregistrer en PDF</Btn>}
        {isDraft && <Btn onClick={() => setEditing((e) => !e)}>{editing ? 'Aperçu' : 'Revenir à la saisie'}</Btn>}
      </div>

      {message && (
        <Panel>
          <ErrorNote>{message}</ErrorNote>
          <div>
            {state === 'conflict'
              ? <Btn onClick={() => { discard(); void reload(); }}>Recharger la dernière version</Btn>
              : <Btn onClick={() => { setActionError(null); void flush(); }}>Réessayer</Btn>}
          </div>
        </Panel>
      )}

      {editing
        ? <PlanForm value={draft} lockedPositions={lockedPositions} onChange={(next) => { setActionError(null); setDraft(next); change(next); }} />
        : <PlanDocument plan={isDraft ? preview(plan, draft) : plan} viewer="staff" />}

      <div className="flex flex-col gap-4 print:hidden">
        {actionError && <ErrorNote>{actionError}</ErrorNote>}
        {isDraft && <div><Btn tone="primary" onClick={share} disabled={busy}>Partager au joueur</Btn></div>}

        {plan.status === 'shared' && editing && (
          <div>
            <div className="flex flex-wrap gap-3">
              <Btn tone="primary" onClick={() => void update()} disabled={state === 'saved' || state === 'saving'}>Mettre à jour le plan</Btn>
              <Btn onClick={() => { discard(); setDraft(toDraft(plan)); setActionError(null); setEditing(false); }} disabled={state === 'saving'}>
                Annuler les modifications
              </Btn>
            </div>
            <p className="mt-2 text-sm" style={{ color: c.text.secondary }}>Changer un axe demande au joueur une nouvelle lecture.</p>
          </div>
        )}
        {plan.status === 'shared' && !editing && (
          <SharedActions plan={plan} busy={busy} run={run} reload={reload} onEdit={() => setEditing(true)} />
        )}
        <StaffNote value={staffNote} />
      </div>
    </div>
  );
}

function SharedActions({ plan, busy, run, reload, onEdit }: {
  plan: StaffPlan;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
  onEdit: () => void;
}) {
  const [outcomes, setOutcomes] = useState<Record<number, ObjectiveOutcome>>({});
  const moment = openMoment(plan);
  const toReview = moment ? plan.objectives.filter((o) => !findReview(o, moment, 'staff')?.locked) : [];
  const staffDone = moment ? plan.objectives.every((o) => findReview(o, moment, 'staff')) : false;
  const finalPublished = plan.objectives.length > 0 && plan.objectives.every((o) => findReview(o, 'final', 'staff')?.published_at);
  const next: ReviewMoment | null = moment ? null : !plan.midpoint_opened_at ? 'midpoint' : !plan.final_opened_at ? 'final' : null;

  return (
    <>
      {moment && (
        <Panel title={MOMENT_LABELS[moment]}>
          {toReview.length > 0 && <p>L&apos;avis du joueur s&apos;affiche une fois le tien enregistré. Il ne se modifie plus ensuite.</p>}
          {toReview.map((o) => (
            <ReviewForm key={`${o.id}-${moment}`} objective={o} moment={moment} author="staff" submit={submitStaffReview} onSaved={reload} />
          ))}
          {staffDone && (
            <>
              {plan.objectives.some((o) => !findReview(o, moment, 'player')) && (
                <p>Le joueur n&apos;a pas répondu partout. Après publication, il ne pourra plus le faire.</p>
              )}
              <div><Btn tone="primary" disabled={busy} onClick={() => void run(() => publishReview(plan.id, moment))}>Publier au joueur</Btn></div>
            </>
          )}
        </Panel>
      )}

      {finalPublished && (
        <Panel title="Décision par axe">
          {plan.objectives.map((o) => (
            <fieldset key={o.id}>
              <legend className="text-base font-semibold">{o.title}</legend>
              <div className="flex flex-wrap gap-x-5">
                {OUTCOMES.map((x) => (
                  <label key={x.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-base">
                    <input type="radio" name={`decision-${o.id}`} checked={outcomes[o.position] === x.value}
                      onChange={() => setOutcomes((prev) => ({ ...prev, [o.position]: x.value }))} />
                    {x.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div>
            <Btn tone="primary" disabled={busy || plan.objectives.some((o) => !outcomes[o.position])} onClick={() => void run(() => closePlan(plan.id, outcomes))}>
              Terminer le plan
            </Btn>
          </div>
        </Panel>
      )}

      <div className="flex flex-wrap gap-3">
        <Btn onClick={onEdit} disabled={busy}>Modifier le plan</Btn>
        {next && (
          <Btn disabled={busy} onClick={() => void run(() => openReview(plan.cycle_id, next, plan.id))}>
            Ouvrir le {MOMENT_LABELS[next].toLowerCase()} pour ce joueur
          </Btn>
        )}
        {!finalPublished && (
          <Btn tone="quiet" disabled={busy} onClick={() => {
            if (window.confirm('Clore sans bilan ? Pour un joueur qui quitte le groupe. Le plan reste dans son historique.')) void run(() => closePlan(plan.id));
          }}>
            Clore sans bilan
          </Btn>
        )}
      </div>
    </>
  );
}

function StaffNote({ value }: { value: ReturnType<typeof useStaffNote> }) {
  const { note, dirty, failed, change, save } = value;
  return (
    <Panel title="Note du staff">
      <TextField label="Jamais visible du joueur" multiline rows={4} maxLength={4000} value={note} onChange={change} onBlur={() => void save()}
        hint={dirty ? 'Enregistrement…' : 'Enregistré'}
        error={failed ? 'Note non enregistrée' : undefined} />
      {failed && <div><Btn onClick={() => void save()}>Réessayer</Btn></div>}
    </Panel>
  );
}
