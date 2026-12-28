'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { ReviewForm } from '@/components/development/ReviewForm';
import { PlanDocument } from '@/components/development/PlanDocument';
import {
  MOMENT_LABELS,
  acknowledgeMyPlan,
  findReview,
  getMyPlan,
  openMoment,
  submitMyReview,
  type MyPlan,
} from '@/lib/services/developmentPlansService';

export function MyPlanPanel() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [ackError, setAckError] = useState(false);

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

  return (
    <section className="mb-6" style={{ color: c.text.primary }} aria-busy={state === 'loading'}>
      <h2 className="mb-3 text-xl font-bold">Mon plan</h2>
      {state === 'loading' && <p style={{ color: c.text.secondary }}>Chargement…</p>}
      {state === 'error' && (
        <p role="alert">
          Ton plan ne se charge pas.{' '}
          <button type="button" className="min-h-11 underline" onClick={() => { setState('loading'); void load(); }}>Réessayer</button>
        </p>
      )}
      {state === 'ready' && !plan && (
        <p style={{ color: c.text.secondary }}>Ton rôle et tes axes de travail apparaîtront ici après ton entretien avec le staff.</p>
      )}
      {state === 'ready' && plan && (
        <div className="flex flex-col gap-3">
          {plan.status === 'shared' && !plan.acknowledged_at && (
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
    </section>
  );
}
