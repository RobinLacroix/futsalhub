/**
 * Rotations dans le Bilan, pendant la saisie : la frise du rapport de match,
 * prolongée jusqu'au chrono en cours.
 */

import { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { RotationChart } from '../charts/RotationChart';
import type { LineupEvent } from '../../lib/matchRotations';
import { FIELD_SIZE, isGoalkeeper, playerDisplayName } from './recorderModel';
import type { MatchRecorder } from './useMatchRecorder';

type LiveState = Pick<MatchRecorder, 'momentumEvents' | 'half' | 'seconds' | 'playersOnField' | 'convoquedIds'>;

/**
 * Le journal des actions, plus deux repères que lui seul ne donne pas :
 * - l'instant présent, sinon la frise s'arrête à la dernière action ;
 * - le cinq de départ, quand la première action du match est un changement.
 */
export function liveLineupEvents(r: LiveState): LineupEvent[] {
  const events: LineupEvent[] = [
    ...r.momentumEvents,
    {
      event_type: 'now',
      half: r.half,
      match_time_seconds: r.seconds,
      players_on_field: r.playersOnField,
      // Toujours après les actions saisies à la même seconde.
      created_at: '9999',
    },
  ];

  const first = r.momentumEvents
    .filter((e) => e.half === 1 && e.players_on_field?.length)
    .sort((a, b) => a.match_time_seconds - b.match_time_seconds)[0];
  const starters = r.convoquedIds.slice(0, FIELD_SIZE);
  const entered = first?.players_on_field?.filter((id) => !starters.includes(id)) ?? [];
  if (
    first?.event_type === 'substitution' &&
    first.player_id &&
    starters.includes(first.player_id) &&
    entered.length === 1
  ) {
    events.push({ event_type: 'kickoff', half: 1, match_time_seconds: 0, players_on_field: starters });
  }
  return events;
}

export function LiveRotations({ recorder }: { recorder: MatchRecorder }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { momentumEvents, half, seconds, playersOnField, convoquedIds, convoquedPlayers } = recorder;

  const events = useMemo(
    () => liveLineupEvents({ momentumEvents, half, seconds, playersOnField, convoquedIds }),
    [momentumEvents, half, seconds, playersOnField, convoquedIds]
  );
  const players = useMemo(
    () =>
      convoquedPlayers.map((p) => ({
        id: p.id,
        name: playerDisplayName(p, convoquedPlayers),
        number: p.number ?? null,
        isGoalkeeper: isGoalkeeper(p.position),
      })),
    [convoquedPlayers]
  );

  if (!events.some((e) => e.match_time_seconds > 0)) {
    return (
      <Text variant="caption" tone="tertiary">
        Les passages de chaque joueur s&apos;affichent dès que le chrono tourne.
      </Text>
    );
  }

  return (
    <RotationChart
      // Au changement de période, la vue suit la mi-temps en cours.
      key={half}
      initialHalf={half}
      live
      events={events}
      players={players}
      barColor={c.accent.fill}
      gridColor={c.border.strong}
      trackColor={c.bg.sunken}
      textColor={c.text.primary}
      mutedColor={c.text.secondary}
    />
  );
}
