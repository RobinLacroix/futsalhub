/** Correction après match : ajouter, modifier ou supprimer une action. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { makeStyles, useTheme } from '../../../../contexts/ThemeContext';
import {
  Button,
  Card,
  ChipGroup,
  EmptyState,
  Field,
  Input,
  Screen,
  Sheet,
  SkeletonList,
  Text,
} from '../../../../components/ui';
import {
  GOAL_TYPES,
  OPPONENT_ACTIONS,
  PLAYER_ACTIONS,
  POWER_PLAY_ACTIONS,
  ShotPitch,
  playerDisplayName,
} from '../../../../components/recorder';
import { getEventsByMatchId } from '../../../../lib/services/matchEvents';
import { correctMatchEvent } from '../../../../lib/services/matchCorrection';
import { getMatchById } from '../../../../lib/services/matches';
import { getPlayersByIds } from '../../../../lib/services/players';
import { editableEvents, parseClock, type EventDraft } from '../../../../lib/matchCorrection';
import {
  SPOT_KEYS,
  SPOT_LABELS,
  isOpponentShot,
  isSetPiece,
  isShot,
  reliableLocation,
  spotLocation,
  spotOf,
  type ShotMark,
  type SpotShot,
} from '../../../../lib/shotLocation';
import { formatSeconds, parseMatchPlayers } from '../../../../utils/matchUtils';
import type { Match, MatchEvent, MatchEventType, Player } from '../../../../types';

const ACTIONS = [...PLAYER_ACTIONS, ...OPPONENT_ACTIONS, ...POWER_PLAY_ACTIONS];
const actionOf = (t: MatchEventType) => ACTIONS.find((a) => a.eventType === t);
/** Action sans joueur : adverse, ou début / fin d'un jeu à 5. */
const isTeamAction = (t: MatchEventType) =>
  t.startsWith('opponent_') || POWER_PLAY_ACTIONS.some((a) => a.eventType === t);
const isGoal = (t: MatchEventType) => t === 'goal' || t === 'opponent_goal';
const NO_PLAYER = 'none';

type Form = Omit<EventDraft, 'match_time_seconds'> & { clock: string };

const EMPTY_FORM: Form = {
  event_type: 'goal',
  half: 1,
  clock: '',
  player_id: null,
  goal_type: null,
  location_x: null,
  location_y: null,
};

export default function MatchEventsScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const s = useStyles();
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();

  const [match, setMatch] = useState<Match | null>(null);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Action ouverte. `'new'` pour un ajout, `null` feuille fermée. */
  const [target, setTarget] = useState<MatchEvent | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, evs] = await Promise.all([getMatchById(matchId), getEventsByMatchId(matchId)]);
      const ids = new Set([
        ...(m ? parseMatchPlayers(m).map((p) => p.id) : []),
        ...evs.flatMap((e) => (e.player_id ? [e.player_id] : [])),
      ]);
      const ps = await getPlayersByIds([...ids]);
      setMatch(m);
      setEvents(evs);
      setPlayers(ps.sort((a, b) => a.last_name.localeCompare(b.last_name)));
      setError(m ? null : 'Match introuvable.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => editableEvents(events), [events]);
  const nameOf = (id: string | null | undefined) => {
    const p = players.find((x) => x.id === id);
    return p ? playerDisplayName(p, players) : null;
  };

  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const openNew = () => {
    setForm(EMPTY_FORM);
    setTarget('new');
  };
  const openEvent = (e: MatchEvent) => {
    setForm({
      event_type: e.event_type,
      half: e.half,
      clock: formatSeconds(e.match_time_seconds),
      player_id: e.player_id ?? null,
      goal_type: e.goal_type ?? null,
      location_x: reliableLocation(e)?.x ?? null,
      location_y: reliableLocation(e)?.y ?? null,
    });
    setTarget(e);
  };

  const run = async (previous: MatchEvent | null, draft: EventDraft | null) => {
    setSaving(true);
    try {
      await correctMatchEvent(matchId, previous, draft);
      setTarget(null);
    } catch (e) {
      Alert.alert('Correction incomplète', e instanceof Error ? e.message : 'Réessaie.');
    } finally {
      // Relu même après un échec : l'écran montre ce qui est vraiment en base.
      await load();
      setSaving(false);
    }
  };

  const type = form.event_type;
  const seconds = parseClock(form.clock);
  const missing =
    seconds === null
      ? 'Indique le temps, par exemple 12:30.'
      : PLAYER_ACTIONS.find((a) => a.eventType === type)?.requiresPlayer && !form.player_id
        ? 'Choisis le joueur.'
        : isGoal(type) && !form.goal_type
          ? 'Choisis la phase du but.'
          : null;

  const save = () => {
    if (missing || seconds === null || !target) return;
    const { clock: _clock, ...rest } = form;
    run(target === 'new' ? null : target, {
      ...rest,
      match_time_seconds: seconds,
      player_id: isTeamAction(type) ? null : form.player_id,
      goal_type: isGoal(type) ? form.goal_type : null,
      location_x: isShot(type) ? form.location_x : null,
      location_y: isShot(type) ? form.location_y : null,
    });
  };

  const confirmDelete = () => {
    if (!target || target === 'new') return;
    Alert.alert('Supprimer cette action ?', 'Le score et les statistiques seront recalculés.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => run(target, null) },
    ]);
  };

  const spot =
    form.location_x != null && form.location_y != null
      ? spotOf({ x: form.location_x, y: form.location_y }, isOpponentShot(type))
      : null;
  const marks: ShotMark[] =
    form.location_x != null && form.location_y != null
      ? [
          {
            x: form.location_x,
            y: form.location_y,
            spot,
            kind: isGoal(type) ? 'goal' : type.endsWith('on_target') ? 'on' : 'off',
          },
        ]
      : [];

  return (
    <Screen edgeTop={false} contentContainerStyle={{ paddingTop: theme.space.lg }}>
      {loading ? (
        <SkeletonList />
      ) : error ? (
        <EmptyState icon="alert-circle-outline" title={error} />
      ) : (
        <View style={s.list}>
          <Text variant="title" numeric>
            {match?.score_team ?? 0} – {match?.score_opponent ?? 0}
          </Text>
          <Text variant="callout" tone="secondary">
            Touche une action pour la corriger. Les temps de jeu ne changent pas.
          </Text>
          <Button label="Ajouter une action" icon="add" onPress={openNew} block />

          {rows.length === 0 && (
            <EmptyState
              icon="list-outline"
              title="Aucune action enregistrée"
              description="Ce match n'a pas été suivi en direct."
              compact
            />
          )}
          {([1, 2] as const).map((half) => {
            const list = rows.filter((e) => e.half === half);
            if (list.length === 0) return null;
            return (
              <Card key={half} variant="flat" padding="md">
                <Text variant="caption" tone="secondary" weight="700">
                  {half === 1 ? '1re' : '2e'} mi-temps
                </Text>
                {list.map((e) => {
                  const a = actionOf(e.event_type);
                  const phase = GOAL_TYPES.find((g) => g.value === e.goal_type)?.label;
                  const loc = isShot(e.event_type) ? reliableLocation(e) : null;
                  const from = loc && spotOf(loc, isOpponentShot(e.event_type));
                  const detail = [nameOf(e.player_id), phase, from && SPOT_LABELS[from]].filter(Boolean).join(' · ');
                  return (
                    <Pressable
                      key={e.id}
                      onPress={() => openEvent(e)}
                      style={({ pressed }) => [s.row, pressed && s.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatSeconds(e.match_time_seconds)}, ${a?.label ?? e.event_type}${detail ? `, ${detail}` : ''}. Corriger`}
                    >
                      <Text variant="tableCell" numeric tone="secondary" style={s.time}>
                        {formatSeconds(e.match_time_seconds)}
                      </Text>
                      {a && <Ionicons name={a.icon} size={16} color={a.tone(c)} />}
                      <View style={s.flex}>
                        <Text variant="body" weight="600" numberOfLines={1}>
                          {a?.label ?? e.event_type}
                        </Text>
                        {detail ? (
                          <Text variant="caption" tone="secondary" numberOfLines={1}>
                            {detail}
                          </Text>
                        ) : null}
                      </View>
                      {reliableLocation(e) && (
                        <Ionicons name="location" size={14} color={c.text.tertiary} />
                      )}
                      <Ionicons name="chevron-forward" size={16} color={c.text.tertiary} />
                    </Pressable>
                  );
                })}
              </Card>
            );
          })}
        </View>
      )}

      <Sheet
        visible={!!target}
        onClose={() => !saving && setTarget(null)}
        title={target === 'new' ? 'Ajouter une action' : "Corriger l'action"}
        maxHeight="90%"
      >
        <Field label="Action">
          <ChipGroup
            label="Action"
            options={ACTIONS.map((a) => ({ value: a.eventType, label: a.label }))}
            value={type}
            onChange={(v) =>
              patch({
                event_type: v,
                // La position se lit depuis le but visé : elle ne vaut plus rien
                // si le tir change de camp.
                ...(isOpponentShot(v) !== isOpponentShot(type)
                  ? { location_x: null, location_y: null }
                  : null),
              })
            }
          />
        </Field>

        <Field label="Mi-temps">
          <ChipGroup
            label="Mi-temps"
            options={[
              { value: '1', label: '1re' },
              { value: '2', label: '2e' },
            ]}
            value={String(form.half) as '1' | '2'}
            onChange={(v) => patch({ half: v === '2' ? 2 : 1 })}
          />
        </Field>
        <Input
          label="Temps au chrono"
          hint="Minutes et secondes depuis le début de la mi-temps"
          value={form.clock}
          onChangeText={(clock) => patch({ clock })}
          placeholder="12:30"
          keyboardType="numbers-and-punctuation"
          returnKeyType="done"
        />

        {!isTeamAction(type) && (
          <Field
            label="Joueur"
            hint={type === 'assist' ? 'Mets le même temps que le but pour les relier' : undefined}
          >
            <ChipGroup
              label="Joueur"
              options={[
                ...players.map((p) => ({ value: p.id, label: playerDisplayName(p, players) })),
                { value: NO_PLAYER, label: 'Non attribué' },
              ]}
              value={form.player_id ?? NO_PLAYER}
              onChange={(v) => patch({ player_id: v === NO_PLAYER ? null : v })}
            />
          </Field>
        )}

        {isGoal(type) && (
          <Field label="Phase">
            <ChipGroup
              label="Phase"
              options={GOAL_TYPES.map((g) => ({ value: g.value as string, label: g.label }))}
              value={form.goal_type ?? ''}
              onChange={(v) =>
                patch({
                  goal_type: v as Form['goal_type'],
                  // Un penalty ou un jet franc est toujours un CPA.
                  ...(v !== 'cpa' && isSetPiece(spot) ? { location_x: null, location_y: null } : null),
                })
              }
            />
          </Field>
        )}

        {isShot(type) && (
          <Field label="Position du tir" optional hint="But visé en haut, vu par le tireur">
            <ShotPitch
              width={Math.min(width - 80, 260)}
              opponent={isOpponentShot(type)}
              marks={marks}
              onPick={(l) => patch({ location_x: l.x, location_y: l.y })}
            />
            <ChipGroup
              label="Tir particulier"
              options={SPOT_KEYS.map((k) => ({ value: k as string, label: SPOT_LABELS[k] }))}
              value={spot ?? ''}
              onChange={(v) => {
                const l = spotLocation(v as SpotShot, isOpponentShot(type));
                patch({
                  location_x: l.x,
                  location_y: l.y,
                  ...(isGoal(type) && isSetPiece(v as SpotShot) ? { goal_type: 'cpa' as const } : null),
                });
              }}
            />
            {marks.length > 0 && (
              <Button
                label="Effacer la position"
                variant="ghost"
                onPress={() => patch({ location_x: null, location_y: null })}
              />
            )}
          </Field>
        )}

        {missing && (
          <Text variant="caption" tone="secondary">
            {missing}
          </Text>
        )}
        <Button label="Enregistrer" onPress={save} disabled={!!missing} loading={saving} block />
        {target !== 'new' && (
          <Button
            label="Supprimer l'action"
            icon="trash-outline"
            variant="ghost"
            onPress={confirmDelete}
            disabled={saving}
            block
          />
        )}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  list: { gap: t.space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  time: { width: 48 },
}));
