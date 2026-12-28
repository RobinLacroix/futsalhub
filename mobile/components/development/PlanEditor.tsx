/** Saisie du plan par le staff. Brouillon : autosave. Plan partagé : bouton « Mettre à jour ». */
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Button, Card, ChipGroup, Field, Input, Sheet, Text } from '../ui';
import { PRINCIPLE_GROUPS } from '../../lib/tactics/principles';
import { frToIso, isoToFr } from '../../lib/developmentCycle';
import { PLAN_LIMITS, type ObjectiveDraft, type PlanDraft } from '../../lib/services/developmentPlans';

const EMPTY_OBJECTIVE: ObjectiveDraft = {
  title: '', principle: null, criterion: '', player_action: '', staff_commitment: '',
};

/** Lignes remplies, plus une vide tant que la limite n'est pas atteinte. */
function LineList({ label, max, items, onChange }: {
  label: string; max: number; items: string[]; onChange: (next: string[]) => void;
}) {
  const { theme } = useTheme();
  const rows = items.length < max ? [...items, ''] : items;
  return (
    <View style={{ gap: theme.space.sm }}>
      {rows.map((value, i) => (
        <Input
          key={i}
          label={`${label} ${i + 1}`}
          optional={i > 0}
          value={value}
          maxLength={120}
          onChangeText={(t) => {
            const next = [...rows];
            next[i] = t;
            // Une ligne vidée disparaît à la sortie du champ, pas pendant la frappe.
            onChange(i === rows.length - 1 && !t ? next.slice(0, -1) : next);
          }}
          onBlur={() => onChange(rows.filter((x) => x.trim()))}
        />
      ))}
    </View>
  );
}

function ObjectiveFields({ index, value, locked, removable, onChange, onRemove }: {
  index: number; value: ObjectiveDraft; locked: boolean; removable: boolean;
  onChange: (next: ObjectiveDraft) => void; onRemove: () => void;
}) {
  const { theme } = useTheme();
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<ObjectiveDraft>) => onChange({ ...value, ...patch });

  return (
    <Card variant="raised" padding="lg" style={{ gap: theme.space.md }}>
      <Text variant="headline" accessibilityRole="header">Axe {index + 1}</Text>
      {locked && (
        <Text variant="callout" tone="secondary">
          Un avis existe déjà : le titre et le critère ne changent plus.
        </Text>
      )}
      <Input label="Titre" value={value.title} maxLength={80} editable={!locked} onChangeText={(title) => set({ title })} />
      <Field label="Principe" optional>
        <Button
          label={value.principle ?? 'Choisir un principe'}
          variant="secondary"
          icon="library-outline"
          onPress={() => setPicking(true)}
          block
        />
      </Field>
      <Input
        label="Critère observable"
        hint="Ce qu'on verra sur le terrain. Exemple : « Je joue en 2 touches quand je suis pressé. » À éviter : « être plus rigoureux »."
        value={value.criterion}
        maxLength={200}
        editable={!locked}
        multiline
        onChangeText={(criterion) => set({ criterion })}
      />
      <Input label="Ce que fait le joueur" optional value={value.player_action} maxLength={200} multiline
        onChangeText={(player_action) => set({ player_action })} />
      <Input label="Ce que fait le staff" optional value={value.staff_commitment} maxLength={200} multiline
        onChangeText={(staff_commitment) => set({ staff_commitment })} />
      {removable && <Button label="Retirer cet axe" variant="ghost" icon="trash-outline" onPress={onRemove} />}

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Principe" scrollable={false}>
        <ScrollView contentContainerStyle={{ gap: theme.space.lg }}>
          {value.principle && (
            <Button label="Aucun principe" variant="ghost" onPress={() => { set({ principle: null }); setPicking(false); }} />
          )}
          {PRINCIPLE_GROUPS.map((g) => (
            <View key={g.label} style={{ gap: theme.space.sm }}>
              <Text variant="callout" tone="secondary" weight="600">{g.label}</Text>
              <ChipGroup
                label={g.label}
                options={g.items.map((v) => ({ value: v as string, label: v }))}
                value={value.principle ?? ''}
                onChange={(principle) => { set({ principle }); setPicking(false); }}
              />
            </View>
          ))}
        </ScrollView>
      </Sheet>
    </Card>
  );
}

/** Joueur blessé ou arrivé en cours de cycle : ses dates, sans bouger celles du groupe. */
function OwnDates({ startsOn, endsOn, onChange }: {
  startsOn: string | null; endsOn: string | null; onChange: (startsOn: string | null, endsOn: string | null) => void;
}) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(startsOn !== null);
  const [start, setStart] = useState(startsOn ? isoToFr(startsOn) : '');
  const [end, setEnd] = useState(endsOn ? isoToFr(endsOn) : '');

  // Rien ne part vers la base tant que les deux dates ne forment pas une période valide.
  const apply = (s: string, e: string) => {
    setStart(s);
    setEnd(e);
    const from = frToIso(s);
    const to = frToIso(e);
    if (from && to && from < to) onChange(from, to);
  };
  const from = frToIso(start);
  const to = frToIso(end);
  const error = end.length >= 10 && (!from || !to || from >= to)
    ? 'Deux dates JJ/MM/AAAA, la fin après le début. Non enregistrées pour le moment.'
    : undefined;

  if (!open) {
    return <Button label="Décaler les dates de ce joueur" variant="ghost" icon="calendar-outline" onPress={() => setOpen(true)} />;
  }
  return (
    <Card variant="raised" padding="lg" style={{ gap: theme.space.md }}>
      <Text variant="headline" accessibilityRole="header">Dates de ce joueur</Text>
      <Text variant="callout" tone="secondary">Son point et son bilan s&apos;ouvrent depuis ce plan, pas avec le groupe.</Text>
      <Input label="Début" value={start} onChangeText={(t) => apply(t, end)} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
      <Input label="Fin" value={end} onChangeText={(t) => apply(start, t)} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" error={error} />
      <Button label="Revenir aux dates du groupe" variant="ghost"
        onPress={() => { setOpen(false); setStart(''); setEnd(''); onChange(null, null); }} />
    </Card>
  );
}

export function PlanEditor({ value, onChange, lockedPositions }: {
  value: PlanDraft;
  onChange: (next: PlanDraft) => void;
  /** Positions (1 ou 2) dont un avis existe. */
  lockedPositions: number[];
}) {
  const { theme } = useTheme();
  const set = (patch: Partial<PlanDraft>) => onChange({ ...value, ...patch });
  const setObjective = (i: number, o: ObjectiveDraft) =>
    set({ objectives: value.objectives.map((x, j) => (j === i ? o : x)) });

  return (
    <View style={{ gap: theme.space.md }}>
      <Card variant="raised" padding="lg" style={{ gap: theme.space.lg }}>
        <Input label="Rôle" hint="Un intitulé court. Exemple : « Ailier, créer le décalage »."
          value={value.role_title} maxLength={60} onChangeText={(role_title) => set({ role_title })} />
        <LineList label="Avec ballon" max={PLAN_LIMITS.withBall} items={value.with_ball} onChange={(with_ball) => set({ with_ball })} />
        <LineList label="Sans ballon" max={PLAN_LIMITS.withoutBall} items={value.without_ball} onChange={(without_ball) => set({ without_ball })} />
        <LineList label="Point fort" max={PLAN_LIMITS.strengths} items={value.strengths} onChange={(strengths) => set({ strengths })} />
      </Card>

      {value.objectives.map((o, i) => (
        <ObjectiveFields
          key={i}
          index={i}
          value={o}
          locked={lockedPositions.includes(i + 1)}
          // Retirer l'axe 1 ferait glisser l'axe 2 à sa place, donc sous ses avis.
          removable={!lockedPositions.some((pos) => pos >= i + 1)}
          onChange={(next) => setObjective(i, next)}
          onRemove={() => set({ objectives: value.objectives.filter((_, j) => j !== i) })}
        />
      ))}

      {value.objectives.length < PLAN_LIMITS.objectives ? (
        <Button
          label={value.objectives.length === 0 ? 'Ajouter un axe' : 'Ajouter un second axe'}
          icon="add"
          variant="secondary"
          onPress={() => set({ objectives: [...value.objectives, EMPTY_OBJECTIVE] })}
          block
        />
      ) : (
        <Text variant="callout" tone="secondary">Deux axes au maximum : au-delà, rien ne progresse.</Text>
      )}

      <OwnDates startsOn={value.starts_on} endsOn={value.ends_on} onChange={(starts_on, ends_on) => set({ starts_on, ends_on })} />
    </View>
  );
}
