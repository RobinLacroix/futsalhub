'use client';

/** Espace joueur, « Ma fiche » : la brique du plan, qui l'ouvre en entier au clic. */
import { useCallback, useEffect, useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { ReviewForm } from '@/components/development/ReviewForm';
import { PlanDocument } from '@/components/development/PlanDocument';
import { DetailDialog } from '../../components/DetailDialog';
import { Muted, Tile } from '../../components/player-dashboard/PlayerDashboard';
import {
  MOMENT_LABELS,
  acknowledgeMyPlan,
  findReview,
  getMyPlan,
  openMoment,
  submitMyReview,
  type MyPlan,
} from '@/lib/services/developmentPlansService';

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

export function MyPlanCard() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [ackError, setAckError] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlan(await getMyPlan());
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const acknowledge = async () => {
    if (!plan) return;
    setAckError(false);
    try { await acknowledgeMyPlan(plan.id); await load(); } catch { setAckError(true); }
  };

  const moment = plan ? openMoment(plan) : null;
  const toReview = plan && moment ? plan.objectives.filter((o) => !findReview(o, moment, 'player')?.locked) : [];
  const button = { background: c.accent.fill, color: c.text.onFill };

  const toRead = plan?.status === 'shared' && !plan.acknowledged_at;
  const answered = !!plan && !!moment && plan.objectives.every((o) => findReview(o, moment, 'player'));
  /** Ce que le joueur a à faire, sinon rien : la brique ne réclame que ce qui l'attend. */
  const todo = toRead ? 'À lire' : moment && !answered ? `${MOMENT_LABELS[moment]} à faire` : null;

  const press = () => {
    if (state === 'loading') return;
    if (state === 'error') { setState('loading'); void load(); return; }
    setOpen(true);
  };

  return (
    <>
      <Tile title="Mon plan" hint={plan ? `jusqu’au ${day(plan.ends_on)}` : undefined} onClick={press}>
        {todo && (
          <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: c.accent.subtle, color: c.accent.default }}>{todo}</span>
        )}
        {plan ? (
          <>
            <span className="block max-w-full truncate text-sm font-semibold" style={{ color: c.text.primary }}>{plan.role_title || 'Rôle à définir'}</span>
            {plan.objectives.map((o) => <Muted key={o.id}>Axe {o.position} : {o.title || 'à compléter'}</Muted>)}
          </>
        ) : (
          <span className="text-xs" style={{ color: c.text.secondary }}>
            {state === 'loading' ? 'Chargement…'
              : state === 'error' ? 'Ton plan ne se charge pas. Clique pour réessayer.'
              : 'Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff.'}
          </span>
        )}
      </Tile>

      {open && (
        <DetailDialog
          title="Mon plan"
          colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }}
          onClose={() => setOpen(false)}
        >
          {!plan ? (
            <p className="py-8 text-center" style={{ color: c.text.secondary }}>Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff.</p>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-3">
              {toRead && (
                <button type="button" onClick={acknowledge} className="min-h-11 rounded-lg px-4 text-base font-semibold" style={button}>
                  J&apos;ai lu mon plan
                </button>
              )}
              {ackError && <p role="alert" style={{ color: c.negative.default }}>La confirmation n&apos;est pas partie. Réessaie.</p>}
              {plan.acknowledged_at && moment && toReview.length > 0 && (
                <>
                  <h3 className="text-lg font-bold">{MOMENT_LABELS[moment]}</h3>
                  {toReview.map((o) => <ReviewForm key={`${o.id}-${moment}`} objective={o} moment={moment} author="player" submit={submitMyReview} onSaved={load} />)}
                </>
              )}
              <PlanDocument plan={plan} viewer="player" />
            </div>
          )}
        </DetailDialog>
      )}
    </>
  );
}
