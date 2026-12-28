/** Donner son avis axe par axe. Même feuille pour le joueur et pour le staff. */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Button, ChipGroup, Input, Sheet, Text, type ChipOption } from '../ui';
import {
  MOMENT_LABELS,
  REVIEW_LEVELS,
  findReview,
  type PlanObjective,
  type ReviewLevel,
  type ReviewMoment,
} from '../../lib/services/developmentPlans';

type Answer = { level: ReviewLevel | null; comment: string };

const LEVEL_CHIPS: readonly ChipOption<string>[] = REVIEW_LEVELS.map((l) => ({
  value: String(l.value),
  label: l.label,
}));

export interface ReviewSheetProps {
  visible: boolean;
  onClose: () => void;
  author: 'player' | 'staff';
  moment: ReviewMoment;
  objectives: PlanObjective[];
  submit: (objectiveId: string, moment: ReviewMoment, level: ReviewLevel, comment: string) => Promise<void>;
  onDone: () => void;
}

export function ReviewSheet({ visible, onClose, author, moment, objectives, submit, onDone }: ReviewSheetProps) {
  const { theme } = useTheme();
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editable = objectives.filter((o) => !findReview(o, moment, author)?.locked);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setAnswers(
      Object.fromEntries(
        objectives.map((o) => {
          const mine = findReview(o, moment, author);
          return [o.id, { level: mine?.level ?? null, comment: mine?.comment ?? '' }];
        }),
      ),
    );
    // Réinitialisé à l'ouverture seulement : un rechargement ne doit pas effacer la saisie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const patch = (id: string, next: Partial<Answer>) =>
    setAnswers((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }));

  const ready = editable.length > 0 && editable.every((o) => answers[o.id]?.level != null);

  const send = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const o of editable) {
        const a = answers[o.id];
        if (a.level != null) await submit(o.id, moment, a.level, a.comment);
      }
      haptics.success();
      onDone();
    } catch (e) {
      haptics.error();
      setError(e instanceof Error ? e.message : "L'avis n'a pas été enregistré. Réessaie.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={MOMENT_LABELS[moment]}
      subtitle={
        author === 'player'
          ? 'Ton avis à toi. Le staff donne le sien sans voir le tien.'
          : "L'avis du joueur s'affiche une fois le tien enregistré. Il ne se modifie plus ensuite."
      }
      maxHeight="88%"
    >
      <View style={{ gap: theme.space.xxl }}>
        {editable.map((o) => (
          <View key={o.id} style={{ gap: theme.space.md }}>
            <Text variant="headline">{o.title}</Text>
            <Text variant="body" tone="secondary">{o.criterion}</Text>
            <ChipGroup
              label={`Niveau sur l'axe ${o.title}`}
              options={LEVEL_CHIPS}
              value={String(answers[o.id]?.level ?? '')}
              onChange={(v) => patch(o.id, { level: Number(v) as ReviewLevel })}
            />
            <Input
              label="Commentaire"
              optional
              value={answers[o.id]?.comment ?? ''}
              onChangeText={(comment) => patch(o.id, { comment })}
              maxLength={300}
              multiline
            />
          </View>
        ))}
        {error && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
        <Button label="Enregistrer mon avis" onPress={send} loading={saving} disabled={!ready || saving} size="lg" block />
      </View>
    </Sheet>
  );
}
