/**
 * Écritures de la correction après match. En ligne uniquement : une correction
 * vise une ligne précise de la base, la file hors ligne ne sait supprimer que
 * « la dernière du type ».
 */

import { supabase } from '../supabase';
import { isDeviceOffline } from '../offline/networkReachability';
import { flushMatchRecorderOutbox, getOutboxLength } from '../offline/matchRecorderOutbox';
import {
  applyCorrection,
  lineupForDraft,
  pairedShots,
  type EventDraft,
} from '../matchCorrection';
import { parseMatchPlayers } from '../../utils/matchUtils';
import { getEventsByMatchId, insertMatchEventRemote } from './matchEvents';
import { getMatchById, updateMatch } from './matches';
import type { MatchEvent } from '../../types';

async function deleteEvents(ids: string[]): Promise<void> {
  const { data, error } = await supabase.from('match_events').delete().in('id', ids).select('id');
  if (error) throw new Error(error.message);
  // Un refus de droits ne lève pas d'erreur : il supprime zéro ligne.
  if ((data ?? []).length === 0) throw new Error("L'ancienne action n'a pas pu être supprimée.");
}

/**
 * Ajoute (`previous` nul), modifie, ou supprime (`draft` nul) une action.
 *
 * Une modification écrit la nouvelle ligne puis supprime l'ancienne, avec son
 * tir cadré apparié : la base garde ainsi elle-même la règle « un but = un tir
 * cadré ». Dans cet ordre, un échec laisse un doublon visible, jamais un but
 * perdu.
 */
export async function correctMatchEvent(
  matchId: string,
  previous: MatchEvent | null,
  draft: EventDraft | null
): Promise<void> {
  if (await isDeviceOffline()) {
    throw new Error('La correction demande une connexion Internet.');
  }
  await flushMatchRecorderOutbox();
  if ((await getOutboxLength()) > 0) {
    throw new Error("Des actions saisies hors ligne ne sont pas encore envoyées. Réessaie dans un instant.");
  }

  // Relus maintenant : la liste affichée a pu vieillir.
  const [events, match] = await Promise.all([getEventsByMatchId(matchId), getMatchById(matchId)]);
  if (!match) throw new Error('Match introuvable.');
  const current = previous ? events.find((e) => e.id === previous.id) : null;
  if (previous && !current) throw new Error("Cette action a déjà été modifiée. Recharge l'écran.");

  let inserted: MatchEvent | null = null;
  if (draft) {
    const isGoal = draft.event_type === 'goal' || draft.event_type === 'opponent_goal';
    inserted = await insertMatchEventRemote({
      ...draft,
      match_id: matchId,
      players_on_field: lineupForDraft(events, draft, current ?? null),
      write_pair: isGoal,
    });
  }

  if (current) {
    const pair = pairedShots(events).get(current.id);
    await deleteEvents(pair ? [current.id, pair.id] : [current.id]);
  }

  const next = applyCorrection(
    {
      score_team: match.score_team ?? 0,
      score_opponent: match.score_opponent ?? 0,
      players: parseMatchPlayers(match),
    },
    current ?? null,
    inserted
  );
  await updateMatch(matchId, {
    score_team: next.score_team,
    score_opponent: next.score_opponent,
    convoquedPlayerIds: next.players.map((p) => p.id),
    playerStats: Object.fromEntries(
      next.players.map((p) => [
        p.id,
        {
          goals: p.goals ?? 0,
          assists: p.assists ?? 0,
          yellow_cards: p.yellow_cards ?? 0,
          red_cards: p.red_cards ?? 0,
          time_played: p.time_played ?? 0,
        },
      ])
    ),
  });
}
