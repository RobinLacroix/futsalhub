'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  getFeedbackSessionByToken,
  submitTrainingFeedback
} from '@/lib/services/trainingFeedbackService';
import { reportPainByToken } from '@/lib/services/painReportsService';
import BodyMap, { type PainSelection } from '@/components/BodyMap';
import HealthConsent, { useHealthConsent } from '@/components/HealthConsent';
import { toPayload } from '@/lib/painMap';

type FeedbackKeys = 'auto_evaluation' | 'rpe' | 'physical_form' | 'pleasure';
const LABELS: Record<FeedbackKeys, string> = {
  auto_evaluation: 'Auto-évaluation globale',
  rpe: 'Intensité d\'effort perçu (RPE)',
  physical_form: 'Forme physique ressentie',
  pleasure: 'Plaisir'
};

const INITIAL = 5;
const MIN = 1;
const MAX = 10;

export default function FeedbackSessionPage() {
  const params = useParams();
  const token = params.token as string;
  const [session, setSession] = useState<Awaited<ReturnType<typeof getFeedbackSessionByToken>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState({
    auto_evaluation: INITIAL,
    rpe: INITIAL,
    physical_form: INITIAL,
    pleasure: INITIAL
  });
  const [mvpVote, setMvpVote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pain, setPain] = useState<PainSelection>({});
  const [onset, setOnset] = useState<'aigu' | 'chronique' | null>(null);

  // Lien public, sans compte : l'accord est demandé à chaque déclaration.
  const consent = useHealthConsent(false);
  const consentMissing = Object.keys(pain).length > 0 && !consent.ok;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await getFeedbackSessionByToken(token);
      if (!cancelled) {
        setSession(data);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  const isMatch = session != null && !('error' in session) && session.kind === 'match';
  const canSubmit = !isMatch || !!mvpVote;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || consentMissing) return;
    setSubmitting(true);
    setSubmitError(null);
    const result = await submitTrainingFeedback(token, values, mvpVote);
    if (result.success) {
      const zones = toPayload(pain);
      if (zones.length > 0) {
        await reportPainByToken(token, zones, null, onset, consent.checked);
      }
      setSubmitting(false);
      setSubmitted(true);
    } else {
      setSubmitting(false);
      setSubmitError(result.error || 'Erreur lors de l\'envoi');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 safe-area-padding">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-white border-t-transparent" />
      </div>
    );
  }

  if (session == null || 'error' in session) {
    const message =
      session && 'error' in session
        ? session.error === 'expired'
          ? 'Ce lien a expiré.'
          : session.error === 'already_used'
            ? 'Vous avez déjà répondu à ce questionnaire.'
            : 'Lien invalide.'
        : 'Lien invalide.';
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center">
        <p className="text-lg">{message}</p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="rounded-full bg-green-500/20 p-4 mb-4">
          <svg className="w-12 h-12 text-green-400 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold mb-2">Merci !</h1>
        <p className="text-slate-300">Vos réponses ont bien été enregistrées.</p>
      </div>
    );
  }

  const trainingDate = session.training_date
    ? format(new Date(session.training_date), 'EEEE d MMMM yyyy', { locale: fr })
    : '';

  return (
    <div className="min-h-screen bg-slate-900 text-white pb-8 safe-area-padding">
      <div className="max-w-md mx-auto px-4 pt-6">
        <h1 className="text-xl font-bold mb-1">
          {session.kind === 'match' ? 'Questionnaire de fin de match' : 'Questionnaire de fin de séance'}
        </h1>
        <p className="text-slate-400 text-sm mb-6">
          {session.player_name && <span>{session.player_name} · </span>}
          {trainingDate}
          {session.theme && ` · ${session.theme}`}
        </p>

        <p className="text-slate-300 text-sm mb-6">
          Indiquez votre ressenti pour cette séance (1 = très faible, 10 = très élevé). Curseur par défaut : 5.
        </p>

        <form onSubmit={handleSubmit} className="space-y-8">
          {session.kind === 'match' && (
            <div>
              <div className="flex justify-between items-baseline mb-2">
                <label className="text-sm font-medium text-slate-200">
                  Meilleur joueur du match
                </label>
                <span className="text-xs font-semibold text-amber-400 uppercase tracking-wide">Obligatoire</span>
              </div>
              <p className="text-slate-400 text-xs mb-3">Tu ne peux pas voter pour toi-même.</p>
              <div className="space-y-2">
                {(session.teammates ?? []).map(mate => (
                  <button
                    key={mate.id}
                    type="button"
                    onClick={() => setMvpVote(mate.id)}
                    className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-colors ${
                      mvpVote === mate.id
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    {mate.name}
                  </button>
                ))}
                {(session.teammates ?? []).length === 0 && (
                  <p className="text-slate-500 text-sm">Aucun coéquipier à désigner pour ce match.</p>
                )}
              </div>
            </div>
          )}

          {(Object.keys(LABELS) as FeedbackKeys[]).map(key => (
            <div key={key}>
              <div className="flex justify-between items-center mb-2">
                <label htmlFor={key} className="text-sm font-medium text-slate-200">
                  {LABELS[key]}
                </label>
                <span className="text-lg font-bold tabular-nums">{values[key]}/10</span>
              </div>
              <input
                id={key}
                type="range"
                min={MIN}
                max={MAX}
                value={values[key]}
                onChange={e => setValues(v => ({ ...v, [key]: Number(e.target.value) }))}
                className="w-full h-3 rounded-lg appearance-none cursor-pointer bg-slate-700 accent-blue-500"
              />
            </div>
          ))}

          {/* Body-map douleur (optionnel) */}
          <div className="rounded-2xl bg-white p-4 text-slate-900">
            <p className="text-sm font-bold mb-0.5">Une douleur à signaler ?</p>
            <p className="text-xs text-slate-500 mb-3">
              Optionnel. Touche une zone, puis choisis son intensité de 1 à 10.
            </p>
            <BodyMap value={pain} onChange={setPain} />
            {Object.keys(pain).length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">Depuis quand ?</p>
                <div className="flex gap-2">
                  {([['aigu', 'Récent / aigu'], ['chronique', 'Qui traîne / chronique']] as const).map(([v, lbl]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setOnset(o => (o === v ? null : v))}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${onset === v ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {Object.keys(pain).length > 0 && (
              <HealthConsent checked={consent.checked} onChange={consent.setChecked} textColor="#475569" borderColor="#e2e8f0" background="#ffffff" />
            )}
          </div>

          {submitError && (
            <p className="text-red-400 text-sm">{submitError}</p>
          )}

          <button
            type="submit"
            disabled={submitting || !canSubmit || consentMissing}
            className="w-full py-4 rounded-xl bg-blue-600 text-white font-semibold text-lg active:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Envoi en cours...' : !canSubmit ? 'Choisis le meilleur joueur du match' : consentMissing ? "Coche l'accord ou retire la douleur" : 'Envoyer mes réponses'}
          </button>
        </form>
      </div>
    </div>
  );
}
