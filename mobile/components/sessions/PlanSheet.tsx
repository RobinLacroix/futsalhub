/** Quand et pour qui : un entraînement déjà au calendrier, ou un nouveau, créé à l'enregistrement de la séance. */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { format } from 'date-fns';
import { useTheme } from '../../contexts/ThemeContext';
import type { SessionEditor } from '../../hooks/useSessionEditor';
import { isTrainingOver } from '../../lib/sessionPlan';
import type { Team } from '../../types';
import { Muted } from '../dashboard/bricks';
import { DateTimeField, hasNativePicker } from '../match/DateTimeField';
import { Button, ChipGroup, IconButton, Input, Sheet, Text } from '../ui';

const when = (d: string | Date) => `${new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}, ${new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

function tomorrowEvening() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return d;
}

/** « 05/01/2027 » et « 19:00 », quand le sélecteur natif manque. */
function parseTyped(day: string, hour: string): Date | null {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(day.trim());
  const h = /^(\d{1,2}):(\d{2})$/.exec(hour.trim());
  if (!d || !h) return null;
  const date = new Date(+d[3], +d[2] - 1, +d[1], +h[1], +h[2]);
  return date.getMonth() === +d[2] - 1 && +h[1] < 24 && +h[2] < 60 ? date : null;
}

export function PlanSheet({ visible, editor, teams, defaultTeamId, onClose }: {
  visible: boolean;
  editor: SessionEditor;
  /** Équipes que l'utilisateur peut modifier. */
  teams: Team[];
  defaultTeamId: string;
  onClose: () => void;
}) {
  const c = useTheme().theme.colors;
  const { training, newTraining, attached, teamNameById } = editor;
  const [teamId, setTeamId] = useState('');
  const [date, setDate] = useState(tomorrowEvening);
  const [typed, setTyped] = useState({ day: '', hour: '' });
  const [location, setLocation] = useState('');
  const [convoke, setConvoke] = useState(false);

  // À chaque ouverture, le formulaire repart de ce qui est choisi.
  useEffect(() => {
    if (!visible) return;
    const start = newTraining?.date ?? tomorrowEvening();
    setTeamId(newTraining?.teamId ?? (teams.some((t) => t.id === defaultTeamId) ? defaultTeamId : teams[0]?.id ?? ''));
    setDate(start);
    setTyped({ day: format(start, 'dd/MM/yyyy'), hour: format(start, 'HH:mm') });
    setLocation(newTraining?.location ?? '');
    setConvoke((newTraining?.convokedIds.length ?? 0) > 0);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const writable = new Set(teams.map((t) => t.id));
  const upcoming = editor.trainings.filter((t) => !isTrainingOver(t) && writable.has(t.team_id ?? '')).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const ready = editor.readyPlayers ?? [];
  // Seul l'effectif de l'équipe active est chargé.
  const canConvoke = teamId === defaultTeamId && ready.length > 0;
  const chosen = hasNativePicker ? date : parseTyped(typed.day, typed.hour);

  return (
    <Sheet visible={visible} onClose={onClose} title="Date et équipe" maxHeight="90%">
      <Text variant="headline">Déjà au calendrier</Text>
      {upcoming.length === 0 && <Muted>Aucun entraînement à venir.</Muted>}
      {upcoming.slice(0, 12).map((t) => {
        const active = t.id === training?.id;
        const used = !!t.session_id && !attached.some((a) => a.id === t.id);
        const team = teamNameById.get(t.team_id ?? '') ?? 'Équipe inconnue';
        return (
          <Pressable
            key={t.id} disabled={used} onPress={() => { editor.chooseTraining(t); onClose(); }}
            accessibilityRole="button" accessibilityState={{ selected: active, disabled: used }} accessibilityLabel={`${when(t.date)}, ${team}${used ? ', a déjà une séance' : ''}`}
            style={({ pressed }) => [styles.option, { borderColor: active ? c.accent.default : c.border.subtle, backgroundColor: active ? c.accent.subtle : c.bg.surface, opacity: used ? 0.5 : pressed ? 0.6 : 1 }]}
          >
            <View style={styles.flex}><Text variant="callout" weight="700">{when(t.date)}</Text><Muted>{team}</Muted></View>
            <Muted>{used ? 'A déjà une séance' : t.theme}</Muted>
          </Pressable>
        );
      })}

      {teams.length > 0 && (
        <>
          <Text variant="headline" style={styles.section}>Nouvel entraînement</Text>
          {teams.length > 1 && <ChipGroup label="Équipe" value={teamId} onChange={setTeamId} options={teams.map((t) => ({ value: t.id, label: t.name }))} />}
          <DateTimeField
            value={date} onChange={setDate} dateText={typed.day} timeText={typed.hour}
            onDateTextChange={(day) => setTyped((v) => ({ ...v, day }))} onTimeTextChange={(hour) => setTyped((v) => ({ ...v, hour }))}
          />
          <Input label="Lieu" value={location} onChangeText={setLocation} optional />
          {canConvoke && (
            <View style={styles.option}>
              <View style={styles.flex}>
                <Text variant="callout" weight="600">Convoquer les {ready.length} joueurs aptes</Text>
                <Muted>Ils reçoivent une notification dès l&apos;enregistrement.</Muted>
              </View>
              <Switch value={convoke} onValueChange={setConvoke} accessibilityLabel={`Convoquer les ${ready.length} joueurs aptes`} trackColor={{ true: c.accent.fill }} />
            </View>
          )}
          <Button
            label="Choisir cette date" disabled={!teamId || !chosen} block
            onPress={() => { editor.chooseNew({ teamId, date: chosen!, location: location.trim(), convokedIds: convoke && canConvoke ? ready : [] }); onClose(); }}
          />
          <Muted>L&apos;entraînement est créé quand tu enregistres la séance.</Muted>
        </>
      )}

      {attached.length > 0 && (
        <>
          <Text variant="headline" style={styles.section}>Entraînements qui utilisent cette séance</Text>
          {attached.map((t) => (
            <View key={t.id} style={styles.used}>
              <Text variant="callout" style={styles.flex}>{when(t.date)}, {teamNameById.get(t.team_id ?? '') ?? 'Équipe inconnue'}</Text>
              {writable.has(t.team_id ?? '') && <IconButton icon="close" label={`Détacher l'entraînement du ${when(t.date)}`} onPress={() => void editor.detach(t)} />}
            </View>
          ))}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  section: { marginTop: 10 },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  used: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
