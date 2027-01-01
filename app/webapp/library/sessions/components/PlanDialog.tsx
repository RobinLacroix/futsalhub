'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { NewTrainingPlan } from '@/lib/services/sessionPlanService';
import type { Training } from '@/types';
import { isTrainingOver } from '@/lib/sessionPlan';
import { useTheme } from '../../../contexts/ThemeContext';
import type { Team } from '../../../contexts/ActiveTeamContext';
import { DetailDialog } from '../../../components/DetailDialog';

const day = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** Valeur d'un champ date : l'heure locale, pas l'heure UTC. */
export const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Quand et pour qui : un entraînement déjà au calendrier, ou un nouveau, créé à l'enregistrement de la séance. */
export function PlanDialog({ teams, teamNameById, trainings, attached, current, draft, defaultTeamId, readyPlayers, onChooseExisting, onChooseNew, onDetach, onClose }: {
  /** Équipes que l'utilisateur peut modifier. */
  teams: Team[];
  teamNameById: Map<string, string>;
  trainings: Training[];
  attached: Training[];
  current: Training | null;
  draft: NewTrainingPlan | null;
  defaultTeamId: string;
  /** Joueurs aptes de l'équipe active, seule équipe dont l'effectif est chargé. */
  readyPlayers: string[];
  onChooseExisting: (t: Training) => void;
  onChooseNew: (plan: NewTrainingPlan) => void;
  onDetach: (t: Training) => void;
  onClose: () => void;
}) {
  const c = useTheme().theme.colors;
  const [teamId, setTeamId] = useState(draft?.teamId ?? (teams.some((t) => t.id === defaultTeamId) ? defaultTeamId : teams[0]?.id ?? ''));
  const [date, setDate] = useState(() => {
    if (draft) return toLocalInput(draft.date);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(19, 0, 0, 0);
    return toLocalInput(tomorrow);
  });
  const [location, setLocation] = useState(draft?.location ?? '');
  const [convoke, setConvoke] = useState((draft?.convokedIds.length ?? 0) > 0);
  const writable = new Set(teams.map((t) => t.id));
  const upcoming = trainings.filter((t) => !isTrainingOver(t) && writable.has(t.team_id ?? '')).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const field = { background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary };
  const canConvoke = teamId === defaultTeamId && readyPlayers.length > 0;
  const valid = !!teamId && !Number.isNaN(new Date(date).getTime());

  return (
    <DetailDialog title="Date et équipe" colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={onClose}>
      <div className="grid gap-5 md:grid-cols-2">
        <section>
          <h3 className="mb-2 text-sm font-semibold">Déjà au calendrier</h3>
          {upcoming.length === 0 && <p className="text-[13px]" style={{ color: c.text.secondary }}>Aucun entraînement à venir.</p>}
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {upcoming.map((t) => {
              const active = t.id === current?.id;
              const used = !!t.session_id && !attached.some((a) => a.id === t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button" aria-pressed={active} disabled={used} onClick={() => { onChooseExisting(t); onClose(); }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-[13px] hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ borderColor: active ? c.accent.default : c.border.subtle, background: active ? c.accent.subtle : c.bg.surface }}
                  >
                    <span><b className="font-semibold">{day(t.date)}</b><br />{teamNameById.get(t.team_id ?? '') ?? 'Équipe inconnue'}</span>
                    <span className="shrink-0 text-xs" style={{ color: c.text.secondary }}>{used ? 'A déjà une séance' : t.theme}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold">Nouvel entraînement</h3>
          {teams.length === 0 ? <p className="text-[13px]" style={{ color: c.text.secondary }}>Tu n&apos;as pas les droits pour créer un entraînement.</p> : (
            <form className="space-y-3 text-xs" style={{ color: c.text.secondary }} onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              onChooseNew({ teamId, date: new Date(date), location: location.trim(), convokedIds: convoke && canConvoke ? readyPlayers : [] });
              onClose();
            }}>
              <label className="block">Équipe
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border px-2 text-sm" style={field}>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label className="block">Date et heure
                <input type="datetime-local" required value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border px-2 text-sm" style={field} />
              </label>
              <label className="block">Lieu
                <input value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border px-2 text-sm" style={field} />
              </label>
              {canConvoke && (
                <label className="flex items-start gap-2 text-[13px]" style={{ color: c.text.primary }}>
                  <input type="checkbox" checked={convoke} onChange={(e) => setConvoke(e.target.checked)} className="mt-0.5 h-4 w-4" />
                  <span>Convoquer les {readyPlayers.length} joueurs aptes<br /><span className="text-xs" style={{ color: c.text.secondary }}>Ils reçoivent une notification dès l&apos;enregistrement.</span></span>
                </label>
              )}
              <button type="submit" disabled={!valid} className="h-10 rounded-lg px-4 text-sm font-semibold disabled:opacity-50" style={{ background: c.accent.fill, color: c.text.onFill }}>Choisir cette date</button>
              <p>L&apos;entraînement est créé quand tu enregistres la séance.</p>
            </form>
          )}
        </section>
      </div>
      {attached.length > 0 && (
        <section className="mt-5 border-t pt-4" style={{ borderColor: c.border.subtle }}>
          <h3 className="mb-2 text-sm font-semibold">Entraînements qui utilisent cette séance</h3>
          <ul className="flex flex-wrap gap-1.5">
            {attached.map((t) => (
              <li key={t.id} className="inline-flex items-center gap-1 rounded-full border py-0.5 pl-3 pr-1 text-xs" style={{ borderColor: c.border.strong }}>
                {day(t.date)}, {teamNameById.get(t.team_id ?? '') ?? 'Équipe inconnue'}
                {writable.has(t.team_id ?? '') && (
                  <button type="button" aria-label={`Détacher l'entraînement du ${day(t.date)}`} onClick={() => onDetach(t)} className="flex h-6 w-6 items-center justify-center rounded-full hover:opacity-60"><X size={12} /></button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </DetailDialog>
  );
}
