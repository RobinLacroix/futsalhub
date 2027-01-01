/**
 * La semaine à préparer. Tablette en paysage : sept colonnes. Sinon : les sept jours en une ligne,
 * puis les rendez-vous. Toucher un jour libre à venir y crée une séance.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import type { TrainingSessionRecord } from '../../lib/services/sessionsService';
import { isTrainingOver, sessionMinutes } from '../../lib/sessionPlan';
import type { Match, Training } from '../../types';
import { BAND_MUTED, Block, Muted, useBandColors, type LayoutSize } from '../dashboard/bricks';
import { IconButton, Text } from '../ui';
import { BlocksBar, TextLink, editorRoute, preparation } from './sessionUi';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const time = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const byDate = (a: { date: string }, b: { date: string }) => +new Date(a.date) - +new Date(b.date);

export function WeekBoard({ monday, trainings, matches, sessionById, canEdit, size, onShift, onToday }: {
  monday: Date;
  trainings: Training[];
  matches: Match[];
  sessionById: Map<string, TrainingSessionRecord>;
  canEdit: boolean;
  size: LayoutSize;
  onShift: (weeks: -1 | 1) => void;
  onToday: () => void;
}) {
  const c = useTheme().theme.colors;
  const router = useRouter();
  const today = new Date();
  const sunday = addDays(monday, 6);
  const range = `${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: monday.getMonth() === sunday.getMonth() ? undefined : 'short' })} au ${sunday.toLocaleDateString('fr-FR', { day: 'numeric', month: size === 'phone' ? 'short' : 'long' })}`;

  const days = WEEKDAYS.map((label, i) => {
    const date = addDays(monday, i);
    const list = [
      ...trainings.filter((t) => sameDay(new Date(t.date), date)).sort(byDate).map((t) => (
        <TrainingCard key={t.id} training={t} session={sessionById.get(t.session_id ?? '')} canEdit={canEdit} day={size === 'wide' ? undefined : date} />
      )),
      ...matches.filter((m) => sameDay(new Date(m.date), date)).sort(byDate).map((m) => <MatchCard key={m.id} match={m} day={size === 'wide' ? undefined : date} />),
    ];
    const isToday = sameDay(date, today);
    return { label, date, list, isToday, creatable: canEdit && list.length === 0 && (isToday || date > today) };
  });
  const create = (date: Date) => router.push(editorRoute({ date: isoDay(date) }));
  const createLabel = (date: Date) => `Nouvelle séance le ${date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`;
  const cards = days.flatMap((d) => d.list);

  return (
    <Block style={styles.block}>
      <View style={styles.head}>
        <Text variant="callout" weight="700" numberOfLines={1} style={styles.flex} accessibilityRole="header">{size === 'phone' ? 'Du' : 'Semaine du'} {range}</Text>
        {!sameDay(monday, mondayOf(today)) && <TextLink label={size === 'phone' ? "Auj." : 'Cette semaine'} onPress={onToday} />}
        <IconButton icon="chevron-back" label="Semaine précédente" variant="surface" onPress={() => onShift(-1)} />
        <IconButton icon="chevron-forward" label="Semaine suivante" variant="surface" onPress={() => onShift(1)} />
      </View>
      {size === 'wide' ? (
        <View style={styles.week}>
          {days.map((d) => (
            <View key={d.label} style={[styles.column, { backgroundColor: c.bg.canvas, borderColor: d.isToday ? c.accent.default : 'transparent' }]}>
              <Text variant="caption" weight="700" tone={d.list.length > 0 || d.isToday ? 'primary' : 'secondary'}>{d.label} {d.date.getDate()}</Text>
              {d.list}
              {d.creatable && (
                <Pressable onPress={() => create(d.date)} accessibilityRole="button" accessibilityLabel={createLabel(d.date)} style={({ pressed }) => [styles.add, pressed && { opacity: 0.4 }]}>
                  <Ionicons name="add" size={18} color={c.text.secondary} />
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ) : (
        <>
          <View style={styles.week}>
            {days.map((d) => (
              <Pressable
                key={d.label} disabled={!d.creatable} onPress={() => create(d.date)}
                accessibilityRole={d.creatable ? 'button' : 'text'}
                accessibilityLabel={d.creatable ? createLabel(d.date) : `${d.label} ${d.date.getDate()}${d.list.length > 0 ? `, ${d.list.length} rendez-vous` : ''}`}
                style={({ pressed }) => [styles.day, { backgroundColor: d.list.length > 0 ? c.accent.subtle : c.bg.canvas, borderColor: d.isToday ? c.accent.default : 'transparent' }, pressed && { opacity: 0.5 }]}
              >
                <Text variant="caption" tone={d.list.length > 0 ? 'primary' : 'secondary'}>{d.label}</Text>
                <Text variant="callout" weight="700" tone={d.list.length > 0 || d.isToday ? 'primary' : 'secondary'} numeric>{d.date.getDate()}</Text>
                <View style={styles.dayMark}>
                  {d.list.length > 0 ? <View style={[styles.dot, { backgroundColor: c.accent.default }]} /> : d.creatable && <Ionicons name="add" size={13} color={c.text.secondary} />}
                </View>
              </Pressable>
            ))}
          </View>
          {cards.length === 0 ? <Muted>Aucun rendez-vous cette semaine.</Muted> : (
            <View style={styles.cards}>{cards.map((card) => <View key={card.key} style={size === 'medium' ? styles.half : styles.full}>{card}</View>)}</View>
          )}
        </>
      )}
    </Block>
  );
}

const weekday = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });

function TrainingCard({ training: t, session, canEdit, day }: { training: Training; session?: TrainingSessionRecord; canEdit: boolean; day?: Date }) {
  const c = useTheme().theme.colors;
  const router = useRouter();
  const over = isTrainingOver(t);
  const state = preparation(t, session);
  const minutes = session ? sessionMinutes(session.blocks) : t.session_duration;
  const title = session?.name || t.theme || 'Entraînement';
  const when = [day && weekday(day), time(new Date(t.date)), minutes ? `${minutes} min` : null].filter(Boolean).join(', ');
  const tone = state.ready ? 'positive' : over ? 'secondary' : 'warning';
  return (
    <Pressable
      onPress={() => router.push(editorRoute({ sessionId: t.session_id, entrainement: t.id }))}
      accessibilityRole="button" accessibilityLabel={`${title}, ${when}, ${state.label}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? c.bg.sunken : c.bg.surface, borderColor: state.ready || over ? c.border.subtle : c.warning.default, borderStyle: session ? 'solid' : 'dashed' },
      ]}
    >
      <Text variant="callout" weight="700" numberOfLines={2}>{title}</Text>
      {session && <BlocksBar blocks={session.blocks} />}
      <View style={day ? styles.cardRow : undefined}>
        <Muted>{when}</Muted>
        <Text variant="caption" weight="700" tone={tone}>{state.label}</Text>
      </View>
      {!session && canEdit && !over && <Text variant="callout" weight="700" tone="accent">Préparer</Text>}
    </Pressable>
  );
}

function MatchCard({ match: m, day }: { match: Match; day?: Date }) {
  const bp = useBandColors();
  const router = useRouter();
  const title = m.title || m.opponent_team || 'Match';
  const when = [day && weekday(day), 'match', time(new Date(m.date))].filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={() => router.push(`/(tabs)/calendar/matchDetail/${m.id}` as never)} accessibilityRole="button" accessibilityLabel={`${title}, ${when}`}
      style={({ pressed }) => [styles.card, { backgroundColor: bp.brand, borderColor: bp.brand, opacity: pressed ? 0.7 : 1 }]}
    >
      <Text variant="callout" weight="700" color={bp.onBrand} numberOfLines={2}>{title}</Text>
      <Text variant="caption" color={BAND_MUTED}>{when.charAt(0).toUpperCase() + when.slice(1)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  week: { flexDirection: 'row', gap: 4 },
  column: { flex: 1, minWidth: 0, minHeight: 150, borderWidth: 1, borderRadius: 8, padding: 5, gap: 5 },
  add: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  day: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: 8, paddingVertical: 5 },
  dayMark: { height: 14, justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  full: { width: '100%' },
  half: { flexGrow: 1, flexBasis: '45%' },
  card: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 8, gap: 5 },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8 },
});
