import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { Button, Field, Input, Sheet, Text } from '../ui';
import { defaultCycleDates, frToIso, isoToFr } from '../../lib/developmentCycle';
import { saveCycle, type DevelopmentCycle } from '../../lib/services/developmentPlans';
import type { Team } from '../../types';

export function CycleFormSheet({ visible, onClose, onSaved, cycle, teams, activeTeamId, season, startsOn }: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Absent : création. */
  cycle: DevelopmentCycle | null;
  /** Équipes modifiables par l'utilisateur. */
  teams: Team[];
  activeTeamId: string;
  season: string;
  /** Début proposé à la création. */
  startsOn: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [mid, setMid] = useState('');
  const [end, setEnd] = useState('');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const dates = cycle ?? { starts_on: startsOn, ...defaultCycleDates(startsOn) };
    setName(cycle?.name ?? 'Cycle');
    setStart(isoToFr(dates.starts_on));
    setMid(isoToFr(dates.midpoint_on));
    setEnd(isoToFr(dates.ends_on));
    setTeamIds(cycle?.team_ids ?? [activeTeamId]);
    setError(null);
  }, [visible, cycle, activeTeamId, startsOn]);

  const changeStart = (text: string) => {
    setStart(text);
    const iso = frToIso(text);
    if (!iso || cycle) return; // en modification, les autres dates sont un choix déjà fait
    const next = defaultCycleDates(iso);
    setMid(isoToFr(next.midpoint_on));
    setEnd(isoToFr(next.ends_on));
  };

  const iso = { s: frToIso(start), m: frToIso(mid), e: frToIso(end) };
  const wrong = (text: string, value: string | null) => (text.length >= 10 && !value ? 'Format attendu : JJ/MM/AAAA' : undefined);
  const ready = !!name.trim() && !!iso.s && !!iso.m && !!iso.e && teamIds.length > 0;

  const save = async () => {
    if (!iso.s || !iso.m || !iso.e) return;
    setSaving(true);
    setError(null);
    try {
      await saveCycle({
        id: cycle?.id ?? null, name, season: cycle?.season ?? season,
        starts_on: iso.s, midpoint_on: iso.m, ends_on: iso.e, team_ids: teamIds,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cycle non enregistré');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={cycle ? 'Modifier le cycle' : 'Nouveau cycle'} maxHeight="88%">
      <View style={{ gap: theme.space.lg }}>
        <Input label="Nom" value={name} onChangeText={setName} maxLength={60} />
        <Field label="Équipes" hint="Un joueur présent dans deux équipes garde un seul plan.">
          <View style={{ gap: theme.space.sm }}>
            {teams.map((t) => {
              const on = teamIds.includes(t.id);
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTeamIds((prev) => (on ? prev.filter((x) => x !== t.id) : [...prev, t.id]))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={t.name}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 }}
                >
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.accent.default : c.text.tertiary} />
                  <Text variant="body">{t.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>
        <Input label="Début" value={start} onChangeText={changeStart} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" error={wrong(start, iso.s)} />
        <Input label="Point à mi-parcours" value={mid} onChangeText={setMid} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" error={wrong(mid, iso.m)} />
        <Input label="Fin" value={end} onChangeText={setEnd} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" error={wrong(end, iso.e)} />
        {error && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
        <Button label={cycle ? 'Enregistrer' : 'Créer le cycle'} onPress={save} loading={saving} disabled={!ready || saving} size="lg" block />
      </View>
    </Sheet>
  );
}
