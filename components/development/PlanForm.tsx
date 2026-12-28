'use client';

/** Saisie du plan sur le web. Mêmes règles que mobile/components/development/PlanEditor.tsx. */
import { useId, useState } from 'react';
import { useTheme } from '@/app/webapp/contexts/ThemeContext';
import { PRINCIPLE_GROUPS } from '@/lib/tactics/principles';
import { PLAN_LIMITS, type ObjectiveDraft, type PlanDraft } from '@/lib/services/developmentPlansService';
import { Btn, Panel, TextField } from './fields';

const EMPTY_OBJECTIVE: ObjectiveDraft = {
  title: '', principle: null, criterion: '', player_action: '', staff_commitment: '',
};

/** Lignes remplies, plus une vide tant que la limite n'est pas atteinte. */
function LineList({ label, max, items, onChange }: {
  label: string; max: number; items: string[]; onChange: (next: string[]) => void;
}) {
  const rows = items.length < max ? [...items, ''] : items;
  return (
    <div className="flex flex-col gap-3">
      {rows.map((value, i) => (
        <TextField
          key={i}
          label={`${label} ${i + 1}`}
          optional={i > 0}
          value={value}
          maxLength={120}
          onChange={(t) => {
            const next = [...rows];
            next[i] = t;
            // Une ligne vidée disparaît à la sortie du champ, pas pendant la frappe.
            onChange(next.length > items.length && !next[next.length - 1] ? next.slice(0, -1) : next);
          }}
          onBlur={() => { if (items.some((x) => !x.trim())) onChange(items.filter((x) => x.trim())); }}
        />
      ))}
    </div>
  );
}

function PrincipleSelect({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const id = useId();
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        Principe<span className="font-normal" style={{ color: c.text.secondary }}> (facultatif)</span>
      </label>
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}
        className="mt-1 block min-h-11 w-full rounded-lg px-3 text-base"
        style={{ border: `1px solid ${c.border.strong}`, background: c.bg.surface, color: c.text.primary }}>
        <option value="">Aucun principe</option>
        {PRINCIPLE_GROUPS.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map((v) => <option key={v} value={v}>{v}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

/** Joueur blessé ou arrivé en cours de cycle : ses dates, sans bouger celles du groupe. */
function OwnDates({ startsOn, endsOn, onChange }: {
  startsOn: string | null; endsOn: string | null; onChange: (startsOn: string | null, endsOn: string | null) => void;
}) {
  const [open, setOpen] = useState(startsOn !== null);
  const [start, setStart] = useState(startsOn ?? '');
  const [end, setEnd] = useState(endsOn ?? '');
  // « 2000 » : pendant la frappe de l'année, le navigateur renvoie 0002, 0020, 0202.
  const valid = (s: string, e: string) => s >= '2000' && s < e;

  const apply = (s: string, e: string) => {
    setStart(s);
    setEnd(e);
    if (valid(s, e)) onChange(s, e);
  };

  if (!open) return <div><Btn tone="quiet" onClick={() => setOpen(true)}>Décaler les dates de ce joueur</Btn></div>;
  return (
    <Panel title="Dates de ce joueur">
      <p className="text-base">Son point et son bilan s&apos;ouvrent depuis ce plan, pas avec le groupe.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField type="date" label="Début" value={start} onChange={(v) => apply(v, end)} />
        <TextField type="date" label="Fin" value={end} onChange={(v) => apply(start, v)}
          error={start && end >= '2000' && !valid(start, end) ? 'La fin doit être après le début. Dates non enregistrées pour le moment.' : undefined} />
      </div>
      <div>
        <Btn tone="quiet" onClick={() => { setOpen(false); setStart(''); setEnd(''); onChange(null, null); }}>
          Revenir aux dates du groupe
        </Btn>
      </div>
    </Panel>
  );
}

export function PlanForm({ value, onChange, lockedPositions }: {
  value: PlanDraft;
  onChange: (next: PlanDraft) => void;
  /** Positions (1 ou 2) dont un avis existe. */
  lockedPositions: number[];
}) {
  const set = (patch: Partial<PlanDraft>) => onChange({ ...value, ...patch });
  const setObjective = (i: number, patch: Partial<ObjectiveDraft>) =>
    set({ objectives: value.objectives.map((o, j) => (j === i ? { ...o, ...patch } : o)) });

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Rôle">
        <TextField label="Rôle du joueur" hint="Un intitulé court. Exemple : « Ailier, créer le décalage »."
          value={value.role_title} maxLength={60} onChange={(role_title) => set({ role_title })} />
        <div className="grid gap-4 md:grid-cols-2">
          <LineList label="Avec ballon" max={PLAN_LIMITS.withBall} items={value.with_ball} onChange={(with_ball) => set({ with_ball })} />
          <LineList label="Sans ballon" max={PLAN_LIMITS.withoutBall} items={value.without_ball} onChange={(without_ball) => set({ without_ball })} />
        </div>
        <LineList label="Point fort" max={PLAN_LIMITS.strengths} items={value.strengths} onChange={(strengths) => set({ strengths })} />
      </Panel>

      {value.objectives.map((o, i) => {
        const locked = lockedPositions.includes(i + 1);
        // Retirer l'axe 1 ferait glisser l'axe 2 à sa place, donc sous ses avis.
        const removable = !lockedPositions.some((pos) => pos >= i + 1);
        return (
          <Panel key={i} title={`Axe ${i + 1}`}>
            {locked && <p className="text-base">Un avis existe déjà : le titre et le critère ne changent plus.</p>}
            <TextField label="Titre" value={o.title} maxLength={80} readOnly={locked} onChange={(title) => setObjective(i, { title })} />
            <PrincipleSelect value={o.principle} onChange={(principle) => setObjective(i, { principle })} />
            <TextField label="Critère observable" multiline maxLength={200} readOnly={locked} value={o.criterion}
              hint="Ce qu'on verra sur le terrain. Exemple : « Je joue en 2 touches quand je suis pressé. » À éviter : « être plus rigoureux »."
              onChange={(criterion) => setObjective(i, { criterion })} />
            <div className="grid gap-4 md:grid-cols-2">
              <TextField label="Ce que fait le joueur" optional multiline maxLength={200} value={o.player_action}
                onChange={(player_action) => setObjective(i, { player_action })} />
              <TextField label="Ce que fait le staff" optional multiline maxLength={200} value={o.staff_commitment}
                onChange={(staff_commitment) => setObjective(i, { staff_commitment })} />
            </div>
            {removable && (
              <div><Btn tone="quiet" onClick={() => set({ objectives: value.objectives.filter((_, j) => j !== i) })}>Retirer cet axe</Btn></div>
            )}
          </Panel>
        );
      })}

      {value.objectives.length < PLAN_LIMITS.objectives ? (
        <div>
          <Btn onClick={() => set({ objectives: [...value.objectives, EMPTY_OBJECTIVE] })}>
            {value.objectives.length === 0 ? 'Ajouter un axe' : 'Ajouter un second axe'}
          </Btn>
        </div>
      ) : (
        <p className="text-base">Deux axes au maximum : au-delà, rien ne progresse.</p>
      )}

      <OwnDates startsOn={value.starts_on} endsOn={value.ends_on} onChange={(starts_on, ends_on) => set({ starts_on, ends_on })} />
    </div>
  );
}
