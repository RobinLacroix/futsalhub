'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { TrainingSessionRecord } from '@/lib/services/sessionsService';
import { isBlockEmpty, isTrainingOver, sessionMinutes } from '@/lib/sessionPlan';
import type { Match, Training } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';
import { BlocksBar } from './BlocksBar';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const time = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const editorHref = (t: Training) => `/webapp/library/sessions/${t.session_id ?? 'new'}?entrainement=${t.id}`;

/** État de préparation d'un entraînement, en mots. */
export function preparation(t: Training, session: TrainingSessionRecord | undefined): { ready: boolean; label: string } {
  if (!session || session.blocks.length === 0) return { ready: false, label: 'Sans contenu' };
  const empty = session.blocks.filter(isBlockEmpty).length;
  if (empty > 0) return { ready: false, label: `${empty} bloc${empty > 1 ? 's' : ''} à remplir` };
  return { ready: true, label: isTrainingOver(t) ? 'Réalisée' : 'Prête' };
}

/** Sept jours : chaque entraînement s'ouvre sur sa séance, un jour vide permet d'en créer une. */
export function WeekBoard({ monday, trainings, matches, sessionById, canEdit, onShift, onToday }: {
  monday: Date;
  trainings: Training[];
  matches: Match[];
  sessionById: Map<string, TrainingSessionRecord>;
  canEdit: boolean;
  onShift: (weeks: -1 | 1) => void;
  onToday: () => void;
}) {
  const c = useTheme().theme.colors;
  const today = new Date();
  const sunday = addDays(monday, 6);
  const range = `${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: monday.getMonth() === sunday.getMonth() ? undefined : 'long' })} au ${sunday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const nav = 'flex h-8 w-8 items-center justify-center rounded-lg border hover:opacity-70';
  return (
    <section aria-label="Semaine" className="rounded-xl border px-3.5 py-3" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">Semaine du {range}</h2>
        {!sameDay(monday, mondayOf(today)) && <button type="button" onClick={onToday} className="px-2 text-xs font-semibold hover:underline" style={{ color: c.accent.default }}>Cette semaine</button>}
        <button type="button" aria-label="Semaine précédente" onClick={() => onShift(-1)} className={nav} style={{ borderColor: c.border.subtle }}><ChevronLeft size={15} /></button>
        <button type="button" aria-label="Semaine suivante" onClick={() => onShift(1)} className={nav} style={{ borderColor: c.border.subtle }}><ChevronRight size={15} /></button>
      </div>
      <div className="grid gap-1.5 lg:grid-cols-7">
        {WEEKDAYS.map((label, i) => {
          const date = addDays(monday, i);
          const dayTrainings = trainings.filter((t) => sameDay(new Date(t.date), date)).sort((a, b) => +new Date(a.date) - +new Date(b.date));
          const dayMatches = matches.filter((m) => sameDay(new Date(m.date), date));
          const isToday = sameDay(date, today);
          const free = dayTrainings.length + dayMatches.length === 0;
          const future = isToday || date > today;
          return (
            <div
              key={label} aria-current={isToday ? 'date' : undefined}
              // Sur téléphone, seuls les jours occupés et aujourd'hui sont listés.
              className={`min-w-0 flex-col gap-1.5 rounded-lg border p-1.5 lg:flex lg:min-h-[148px] ${free && !isToday ? 'hidden' : 'flex'}`}
              style={{ background: c.bg.canvas, borderColor: isToday ? c.accent.default : 'transparent' }}
            >
              <span className="text-xs font-semibold" style={{ color: free && !isToday ? c.text.secondary : c.text.primary }}>{label} {date.getDate()}</span>
              {dayTrainings.map((t) => {
                const session = sessionById.get(t.session_id ?? '');
                const state = preparation(t, session);
                const minutes = session ? sessionMinutes(session.blocks) : t.session_duration;
                return (
                  <Link
                    key={t.id} href={editorHref(t)} className="block min-w-0 rounded-lg border px-2 py-1.5 text-xs hover:opacity-75"
                    style={{ background: c.bg.surface, borderColor: state.ready || isTrainingOver(t) ? c.border.subtle : c.warning.default, borderStyle: session ? 'solid' : 'dashed' }}
                  >
                    <span className="line-clamp-2 text-[13px] font-semibold leading-snug">{session?.name || t.theme || 'Entraînement'}</span>
                    {session && <span className="my-1.5 block"><BlocksBar blocks={session.blocks} /></span>}
                    <span className="block" style={{ color: c.text.secondary }}>{time(new Date(t.date))}{minutes ? `, ${minutes} min` : ''}</span>
                    <span className="block font-semibold" style={{ color: state.ready ? c.positive.default : isTrainingOver(t) ? c.text.secondary : c.warning.default }}>{state.label}</span>
                    {!session && canEdit && !isTrainingOver(t) && <span className="block font-semibold" style={{ color: c.accent.default }}>Préparer</span>}
                  </Link>
                );
              })}
              {dayMatches.map((m) => (
                <Link key={m.id} href={`/webapp/manager/calendar?evenement=${m.id}`} className="block min-w-0 rounded-lg px-2 py-1.5 text-xs text-white hover:opacity-85" style={{ background: '#1B2F52' }}>
                  <span className="line-clamp-2 text-[13px] font-semibold leading-snug">{m.title || m.opponent_team || 'Match'}</span>
                  <span className="block" style={{ color: 'rgba(255,255,255,0.75)' }}>Match, {time(new Date(m.date))}</span>
                </Link>
              ))}
              {free && future && canEdit && (
                <Link
                  href={`/webapp/library/sessions/new?date=${isoDay(date)}`} aria-label={`Nouvelle séance le ${date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
                  className="flex min-h-9 flex-1 items-center justify-center rounded-lg hover:bg-black/5" style={{ color: c.text.tertiary }}
                >
                  <Plus size={15} />
                </Link>
              )}
            </div>
          );
        })}
      </div>
      {trainings.every((t) => new Date(t.date) < monday || new Date(t.date) >= addDays(monday, 7)) && (
        <p className="mt-2 text-[13px]" style={{ color: c.text.secondary }}>Aucun entraînement cette semaine.</p>
      )}
    </section>
  );
}
