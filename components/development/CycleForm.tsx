'use client';

import { useState } from 'react';
import { Btn, ErrorNote, Panel, TextField } from './fields';
import { defaultCycleDates } from '@/lib/developmentCycle';
import { saveCycle, type DevelopmentCycle } from '@/lib/services/developmentPlansService';

export function CycleForm({ cycle, teams, activeTeamId, season, startsOn, onCancel, onSaved }: {
  /** Absent : création. */
  cycle: DevelopmentCycle | null;
  /** Équipes modifiables par l'utilisateur. */
  teams: { id: string; name: string }[];
  activeTeamId: string;
  season: string;
  /** Début proposé à la création. */
  startsOn: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(cycle?.name ?? 'Cycle');
  const [dates, setDates] = useState(() => cycle
    ? { starts_on: cycle.starts_on, midpoint_on: cycle.midpoint_on, ends_on: cycle.ends_on }
    : { starts_on: startsOn, ...defaultCycleDates(startsOn) });
  const [teamIds, setTeamIds] = useState<string[]>(cycle?.team_ids ?? [activeTeamId]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changeStart = (starts_on: string) =>
    // En modification, les autres dates sont un choix déjà fait.
    setDates((d) => (cycle || starts_on < '2000' ? { ...d, starts_on } : { starts_on, ...defaultCycleDates(starts_on) }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveCycle({ id: cycle?.id ?? null, name, season: cycle?.season ?? season, ...dates, team_ids: teamIds });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cycle non enregistré');
    } finally {
      setSaving(false);
    }
  };

  const ready = !!name.trim() && !!dates.starts_on && !!dates.midpoint_on && !!dates.ends_on && teamIds.length > 0;

  return (
    <Panel title={cycle ? 'Modifier le cycle' : 'Nouveau cycle'}>
      <TextField label="Nom" value={name} maxLength={60} onChange={setName} />
      <fieldset>
        <legend className="text-sm font-semibold">Équipes</legend>
        <p className="text-sm">Un joueur présent dans deux équipes garde un seul plan.</p>
        <div className="flex flex-wrap gap-x-6">
          {teams.map((t) => (
            <label key={t.id} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-base">
              <input type="checkbox" checked={teamIds.includes(t.id)}
                onChange={(e) => setTeamIds((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))} />
              {t.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField type="date" label="Début" value={dates.starts_on} onChange={changeStart} />
        <TextField type="date" label="Point à mi-parcours" value={dates.midpoint_on} onChange={(midpoint_on) => setDates((d) => ({ ...d, midpoint_on }))} />
        <TextField type="date" label="Fin" value={dates.ends_on} onChange={(ends_on) => setDates((d) => ({ ...d, ends_on }))} />
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex flex-wrap gap-3">
        <Btn tone="primary" onClick={save} disabled={!ready || saving}>
          {saving ? 'Enregistrement…' : cycle ? 'Enregistrer' : 'Créer le cycle'}
        </Btn>
        <Btn onClick={onCancel} disabled={saving}>Annuler</Btn>
      </div>
    </Panel>
  );
}
