'use client';

/** Vue du cycle : ce qu'il reste à faire, joueur par joueur. Miroir de mobile/app/(tabs)/squad/cycle.tsx. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { addDays, format, parseISO } from 'date-fns';
import { useActiveTeam } from '../../../hooks/useActiveTeam';
import { useActiveSeasonContext } from '../../../contexts/ActiveSeasonContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { CycleForm } from '@/components/development/CycleForm';
import { Btn, ErrorNote, Panel } from '@/components/development/fields';
import {
  MOMENT_LABELS,
  closeCycle,
  currentCycle,
  getCycleOverview,
  getTeamCycles,
  openReview,
  type CycleRow,
  type DevelopmentCycle,
} from '@/lib/services/developmentPlansService';
import {
  cyclePeriod,
  isoToFr,
  matchesFilter,
  nextGroupMoment,
  rowMoment,
  rowStatus,
  urgency,
  type CycleFilter,
} from '@/lib/developmentCycle';

const FILTERS: { value: CycleFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'none', label: 'Sans plan' },
  { value: 'unread', label: 'Non lu' },
  { value: 'todo', label: 'Point à faire' },
];

export default function CyclePage() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { activeTeam, teams, canEditTeam, canEditActiveTeam, loading: teamsLoading } = useActiveTeam();
  const { activeSeason } = useActiveSeasonContext();
  const teamId = activeTeam?.id;
  const today = format(new Date(), 'yyyy-MM-dd');

  // Deux cycles ouverts se suivent quand le premier attend encore des bilans.
  const [openCycles, setOpenCycles] = useState<DevelopmentCycle[]>([]);
  const [cycle, setCycle] = useState<DevelopmentCycle | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [rows, setRows] = useState<CycleRow[]>([]);
  const [filter, setFilter] = useState<CycleFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [form, setForm] = useState<'create' | 'edit' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!teamId || !canEditActiveTeam) return;
    try {
      const open = (await getTeamCycles(teamId)).filter((x) => !x.closed_at);
      const current = open.find((x) => x.id === chosenId) ?? currentCycle(open, today);
      setRows(current ? await getCycleOverview(current.id) : []);
      setOpenCycles(open);
      setCycle(current);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le cycle ne se charge pas.');
    } finally {
      setLoading(false);
    }
  }, [teamId, canEditActiveTeam, today, chosenId]);
  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter)).sort((a, b) => urgency(a) - urgency(b) || a.last_name.localeCompare(b.last_name, 'fr')),
    [rows, filter],
  );
  const next = nextGroupMoment(rows);
  const toOpen = next
    ? rows.filter((r) => r.status === 'shared' && !r.starts_on && !(next === 'midpoint' ? r.midpoint_opened_at : r.final_opened_at)).length
    : 0;

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Une erreur est survenue.');
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    if (!cycle || !next) return;
    const text = `Ouvrir le ${MOMENT_LABELS[next].toLowerCase()} ? ${toOpen} joueur${toOpen > 1 ? 's' : ''} à prévenir. Les joueurs aux dates décalées ne sont pas concernés.`;
    if (window.confirm(text)) void act(() => openReview(cycle.id, next));
  };

  const editable = teams.filter((t) => canEditTeam(t.id));

  let body;
  if (!teamsLoading && !canEditActiveTeam) {
    body = <p>Réservé au staff de cette équipe.</p>;
  } else if (loading || teamsLoading || !teamId) {
    body = <p>Chargement…</p>;
  } else if (error) {
    body = <div className="flex flex-col items-start gap-3"><ErrorNote>{error}</ErrorNote><Btn onClick={() => void load()}>Réessayer</Btn></div>;
  } else if (form) {
    body = (
      <CycleForm
        cycle={form === 'edit' ? cycle : null}
        teams={editable}
        activeTeamId={teamId}
        season={activeSeason}
        startsOn={form === 'create' && cycle && cycle.ends_on >= today ? format(addDays(parseISO(cycle.ends_on), 1), 'yyyy-MM-dd') : today}
        onCancel={() => setForm(null)}
        onSaved={() => { setForm(null); void load(); }}
      />
    );
  } else if (!cycle) {
    body = (
      <Panel title="Aucun cycle en cours">
        <p>Un cycle fixe la période sur laquelle chaque joueur travaille ses axes. Six semaines par défaut.</p>
        <div><Btn tone="primary" onClick={() => setForm('create')}>Créer un cycle</Btn></div>
      </Panel>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold">{cycle.name}</h1>
          <p style={{ color: c.text.secondary }}>{cyclePeriod(cycle)}, point le {isoToFr(cycle.midpoint_on)}</p>
        </div>
        {openCycles.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Choisir le cycle">
            {openCycles.map((x) => (
              <Btn key={x.id} tone={x.id === cycle.id ? 'primary' : 'secondary'} aria-pressed={x.id === cycle.id} onClick={() => setChosenId(x.id)}>
                {x.name}, {isoToFr(x.starts_on)}
              </Btn>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les joueurs">
          {FILTERS.map((f) => (
            <Btn key={f.value} tone={filter === f.value ? 'primary' : 'secondary'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label} {rows.filter((r) => matchesFilter(r, f.value)).length}
            </Btn>
          ))}
        </div>
        {next && <div><Btn onClick={open} disabled={busy}>Ouvrir le {MOMENT_LABELS[next].toLowerCase()}</Btn></div>}
        {actionError && <ErrorNote>{actionError}</ErrorNote>}

        {visible.length === 0 ? <p>Rien à faire ici.</p> : (
          <ul className="overflow-hidden rounded-xl" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}` }}>
            {visible.map((r, i) => {
              const m = rowMoment(r);
              const gap = m ? r[m].max_gap : null;
              const axes = r.objectives.filter(Boolean).join(' · ');
              return (
                <li key={r.player_id} style={{ borderTop: i ? `1px solid ${c.border.subtle}` : undefined }}>
                  <Link href={`/webapp/manager/squad/${r.player_id}/plan?cycle=${cycle.id}`} className="block px-4 py-3 hover:underline">
                    <span className="block text-base font-semibold">{r.first_name} {r.last_name}</span>
                    <span className="block text-sm" style={{ color: c.text.secondary }}>
                      {[rowStatus(r), gap !== null && gap > 0 ? 'Écart à discuter' : ''].filter(Boolean).join(' · ')}
                    </span>
                    {axes && <span className="block text-sm" style={{ color: c.text.secondary }}>{axes}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap gap-3">
          <Btn tone="quiet" onClick={() => setForm('edit')} disabled={busy}>Modifier les dates ou les équipes</Btn>
          {!openCycles.some((x) => x.starts_on > cycle.ends_on) && (
            <Btn tone="quiet" onClick={() => setForm('create')} disabled={busy}>Préparer le cycle suivant</Btn>
          )}
          {rows.length > 0 && !rows.some((r) => r.status === 'shared') && cycle.ends_on <= today && (
            <Btn onClick={() => void act(() => closeCycle(cycle.id))} disabled={busy}>Terminer le cycle</Btn>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl" style={{ color: c.text.primary }}>
      <Link href="/webapp/manager/squad" className="mb-4 inline-flex min-h-11 items-center underline">Retour à l&apos;effectif</Link>
      {body}
    </div>
  );
}
