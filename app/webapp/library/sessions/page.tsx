'use client';

/** Menu Séances : la semaine à préparer, l'équilibre du travail et les séances à réutiliser. */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { sessionsService } from '@/lib/services';
import type { TrainingSessionRecord } from '@/lib/services/sessionsService';
import { TRAINING_THEMES, isTrainingOver, plannedLoad, sessionMinutes } from '@/lib/sessionPlan';
import { useActiveTeam } from '../../hooks/useActiveTeam';
import { useUrlTab } from '../../hooks/useUrlTab';
import { useTheme } from '../../contexts/ThemeContext';
import type { Team } from '../../contexts/ActiveTeamContext';
import { DetailDialog } from '../../components/DetailDialog';
import { useSessionsBoard } from './useSessionsBoard';
import { WeekBoard, addDays, mondayOf, preparation } from './components/WeekBoard';
import { MatchNeedTile } from './components/MatchNeedTile';
import { SessionLibrary, usageLabel } from './components/SessionLibrary';

const WEEKS = 4;
const MODELS = 4;
const MUTED = 'rgba(255,255,255,0.75)';

export default function SessionsPage() {
  const { activeTeam, loading } = useActiveTeam();
  const c = useTheme().theme.colors;
  if (!activeTeam) return <p role="status" className="py-12 text-center text-sm" style={{ color: c.text.secondary }}>{loading ? 'Chargement…' : 'Choisis une équipe dans le menu.'}</p>;
  return <SessionsBoard key={activeTeam.id} team={activeTeam} />;
}

function SessionsBoard({ team }: { team: Team }) {
  const c = useTheme().theme.colors;
  const { canEditActiveTeam, writableTeamIds } = useActiveTeam();
  const { loading, error, reload, sessionById, library, trainings, matches, usageBySession } = useSessionsBoard(team);
  const [chosenMonday, setMonday] = useState<Date | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [detail, setDetail] = useUrlTab<'bibliotheque' | ''>('detail', ['bibliotheque'], '', { history: true });

  // Semaine en cours, ou celle du prochain entraînement si elle est terminée.
  const monday = useMemo(() => {
    if (chosenMonday) return chosenMonday;
    const upcoming = trainings.filter((t) => !isTrainingOver(t)).map((t) => +new Date(t.date));
    const current = mondayOf(new Date());
    const next = upcoming.length > 0 ? mondayOf(new Date(Math.min(...upcoming))) : current;
    return next;
  }, [chosenMonday, trainings]);

  const week = trainings.filter((t) => new Date(t.date) >= monday && new Date(t.date) < addDays(monday, 7));
  const minutesOf = (t: (typeof week)[number]) => {
    const session = sessionById.get(t.session_id ?? '');
    return session ? sessionMinutes(session.blocks) : t.session_duration ?? 0;
  };
  const loads = week.map((t) => plannedLoad(minutesOf(t), t.target_rpe_min, t.target_rpe_max)).filter((v): v is number => v !== null);
  const ready = week.filter((t) => preparation(t, sessionById.get(t.session_id ?? '')).ready).length;
  const figures: [string, string, boolean?][] = [
    [String(week.length), week.length > 1 ? 'Séances' : 'Séance'],
    [`${week.reduce((sum, t) => sum + minutesOf(t), 0)} min`, 'Volume'],
    [loads.length > 0 ? loads.reduce((a, b) => a + b, 0).toLocaleString('fr-FR') : '–', loads.length > 0 && loads.length < week.length ? `Charge visée (${loads.length} sur ${week.length})` : 'Charge visée'],
    [`${ready} sur ${week.length}`, 'Prêtes', ready < week.length],
  ];
  const nextMatch = matches.filter((m) => new Date(m.date).getTime() > Date.now()).sort((a, b) => +new Date(a.date) - +new Date(b.date))[0];

  const themeCounts = useMemo(() => {
    const since = addDays(new Date(), -7 * WEEKS);
    const counts = new Map<string, number>();
    trainings.filter((t) => isTrainingOver(t) && new Date(t.date) >= since).forEach((t) => counts.set(t.theme, (counts.get(t.theme) ?? 0) + 1));
    return counts;
  }, [trainings]);
  const maxTheme = Math.max(1, ...themeCounts.values());

  const starred = library.filter((s) => s.meta?.modele);
  const shown = (starred.length > 0 ? starred : library).slice(0, MODELS);

  const act = async (run: () => Promise<unknown>) => {
    setActionError(null);
    try { await run(); await reload(); } catch (e) { setActionError(e instanceof Error ? e.message : 'Action impossible'); }
  };
  const toggleModel = (s: TrainingSessionRecord) => act(() => sessionsService.saveSession({ id: s.id, clubId: s.club_id, name: s.name, meta: { ...s.meta, modele: !s.meta?.modele }, blocks: s.blocks }));
  const remove = (s: TrainingSessionRecord) => {
    const count = usageBySession.get(s.id)?.count ?? 0;
    const consequence = count > 0 ? ` ${count} entraînement${count > 1 ? 's' : ''} du calendrier perdr${count > 1 ? 'ont' : 'a'} son contenu.` : '';
    if (window.confirm(`Supprimer définitivement « ${s.name || 'Sans titre'} » ?${consequence}`)) void act(() => sessionsService.deleteSession(s.id));
  };

  if (loading) return <p role="status" className="py-12 text-center text-sm" style={{ color: c.text.secondary }}>Chargement…</p>;
  const panel = { background: c.bg.surface, borderColor: c.border.subtle };
  return (
    <div className="grid gap-2" style={{ color: c.text.primary }}>
      <header className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl px-4 py-3 text-white" style={{ background: '#1B2F52' }}>
        <div className="min-w-0 md:mr-auto">
          <h1 className="text-xl font-black leading-tight">Séances</h1>
          <p className="text-sm" style={{ color: MUTED }}>{team.name}{nextMatch ? `, prochain match le ${new Date(nextMatch.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}</p>
        </div>
        <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:w-auto sm:text-center">
          {figures.map(([value, label, warn]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs" style={{ color: MUTED }}>{label}</dt>
              <dd className="text-2xl font-bold leading-tight tabular-nums" style={{ color: warn ? '#FFC766' : undefined }}>{value}</dd>
            </div>
          ))}
        </dl>
        {canEditActiveTeam && <Link href="/webapp/library/sessions/new" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold hover:opacity-85" style={{ background: c.accent.fill, color: c.text.onFill }}>Nouvelle séance</Link>}
      </header>
      {(error || actionError) && <p role="alert" className="rounded-lg border px-3 py-2 text-[13px]" style={{ ...panel, borderColor: c.negative.default, color: c.negative.default }}>{error ?? actionError}</p>}

      <WeekBoard
        monday={monday} trainings={trainings} matches={matches} sessionById={sessionById} canEdit={canEditActiveTeam}
        onShift={(n) => setMonday(addDays(monday, 7 * n))} onToday={() => setMonday(mondayOf(new Date()))}
      />

      <div className="grid items-start gap-2 md:grid-cols-2 xl:grid-cols-3">
        <section aria-label="Équilibre des thèmes" className="min-w-0 rounded-xl border px-3.5 py-3 text-[13px]" style={panel}>
          <h2 className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">Équilibre des thèmes <span className="text-xs font-normal" style={{ color: c.text.secondary }}>{WEEKS} dernières semaines</span></h2>
          {themeCounts.size === 0 ? <p style={{ color: c.text.secondary }}>Aucun entraînement sur la période.</p> : TRAINING_THEMES.map((t) => {
            const n = themeCounts.get(t) ?? 0;
            return (
              <div key={t} className="flex items-center gap-2 py-0.5">
                <span className="w-20 shrink-0">{t}</span>
                <span aria-hidden className="h-2 flex-1 rounded-sm" style={{ background: c.bg.sunken }}><span className="block h-2 rounded-sm" style={{ width: `${(n / maxTheme) * 100}%`, background: c.accent.default }} /></span>
                <b className="w-5 text-right tabular-nums">{n}</b>
              </div>
            );
          })}
        </section>
        <MatchNeedTile themeCounts={themeCounts} weeks={WEEKS} canEdit={canEditActiveTeam} />
        <section aria-label="Séances à réutiliser" className="min-w-0 rounded-xl border px-3.5 py-3 text-[13px]" style={panel}>
          <h2 className="mb-1 flex items-baseline justify-between text-sm font-semibold">
            {starred.length > 0 ? 'Modèles' : 'Dernières séances'}
            <button type="button" onClick={() => setDetail('bibliotheque')} className="text-xs hover:underline" style={{ color: c.accent.default }}>Toutes les séances ({library.length})</button>
          </h2>
          {shown.length === 0 && <p style={{ color: c.text.secondary }}>Aucune séance enregistrée.</p>}
          {shown.map((s) => (
            <div key={s.id} className="flex items-center gap-3 py-1">
              <Link href={`/webapp/library/sessions/${s.id}`} className="min-w-0 flex-1 hover:opacity-75">
                <span className="block truncate font-medium">{s.name || 'Sans titre'}</span>
                <span className="block truncate text-xs" style={{ color: c.text.secondary }}>{sessionMinutes(s.blocks)} min, {usageLabel(usageBySession.get(s.id)).toLowerCase()}</span>
              </Link>
              {canEditActiveTeam && <Link href={`/webapp/library/sessions/new?modele=${s.id}`} className="shrink-0 text-xs font-semibold hover:underline" style={{ color: c.accent.default }}>Réutiliser</Link>}
            </div>
          ))}
        </section>
      </div>

      {detail === 'bibliotheque' && (
        <DetailDialog title="Toutes les séances" colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={() => setDetail('')}>
          <SessionLibrary sessions={library} usageBySession={usageBySession} canEdit={writableTeamIds.length > 0} onToggleModel={toggleModel} onDelete={remove} />
        </DetailDialog>
      )}
    </div>
  );
}
