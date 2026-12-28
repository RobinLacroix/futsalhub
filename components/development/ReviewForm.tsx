'use client';

/** Avis sur un axe. Même formulaire pour le joueur et pour le staff. */
import { useState } from 'react';
import { useTheme } from '@/app/webapp/contexts/ThemeContext';
import { Btn, ErrorNote, TextField } from './fields';
import {
  REVIEW_LEVELS,
  findReview,
  type PlanObjective,
  type ReviewLevel,
  type ReviewMoment,
} from '@/lib/services/developmentPlansService';

export function ReviewForm({ objective, moment, author, submit, onSaved }: {
  objective: PlanObjective;
  moment: ReviewMoment;
  author: 'player' | 'staff';
  submit: (objectiveId: string, moment: ReviewMoment, level: ReviewLevel, comment: string) => Promise<void>;
  onSaved: () => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const mine = findReview(objective, moment, author);
  const [level, setLevel] = useState<ReviewLevel | null>(mine?.level ?? null);
  const [comment, setComment] = useState(mine?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (level === null) return;
    setSaving(true);
    setError(null);
    try {
      await submit(objective.id, moment, level, comment);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'avis n'a pas été enregistré. Réessaie.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <fieldset className="flex flex-col gap-2 rounded-xl p-4" style={{ border: `1px solid ${c.border.subtle}`, background: c.bg.surface }}>
      <legend className="px-1 text-base font-semibold">{objective.title}</legend>
      <p className="text-base" style={{ color: c.text.secondary }}>{objective.criterion}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {REVIEW_LEVELS.map((l) => (
          <label key={l.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-base">
            <input type="radio" name={`${objective.id}-${moment}`} checked={level === l.value} onChange={() => setLevel(l.value)} />
            {l.label}
          </label>
        ))}
      </div>
      <TextField label="Commentaire" optional multiline maxLength={300} value={comment} onChange={setComment} />
      {error && <ErrorNote>{error}</ErrorNote>}
      <div>
        <Btn tone="primary" onClick={save} disabled={level === null || saving}>
          {saving ? 'Enregistrement…' : mine ? 'Modifier mon avis' : 'Enregistrer mon avis'}
        </Btn>
      </div>
    </fieldset>
  );
}
