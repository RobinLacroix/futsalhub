/**
 * Formation du club : lecture et écriture de la case « formé au club »
 * (`players.club_trained`) et de l'objectif par équipe
 * (`teams.club_trained_target`). Miroir web / mobile.
 *
 * Droits : policies UPDATE existantes (`has_team_write_access`). Un UPDATE
 * refusé par la RLS ne lève pas d'erreur, il touche zéro ligne : on compte donc
 * les lignes revenues.
 */

import { supabase } from '../supabaseClient';

export interface ClubTrainingRosterRow {
  id: string;
  first_name: string;
  last_name: string;
  status: string | null;
  club_trained: boolean;
}

/** Ids des joueurs formés au club visibles par l'utilisateur, joueurs partis compris. */
export async function getClubTrainedIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from('players').select('id').eq('club_trained', true);
  if (error) throw error;
  return new Set((data ?? []).map((p: { id: string }) => p.id));
}

export async function getClubTrainedTarget(teamId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from('teams')
    .select('club_trained_target')
    .eq('id', teamId)
    .single();
  if (error) throw error;
  return (data as { club_trained_target: number | null }).club_trained_target ?? null;
}

export async function setClubTrainedTarget(teamId: string, target: number | null): Promise<void> {
  const { data, error } = await supabase
    .from('teams')
    .update({ club_trained_target: target })
    .eq('id', teamId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error("Vous n'avez pas les droits sur cette équipe.");
}

/**
 * Effectif de l'équipe, joueurs partis compris, complété des joueurs passés par
 * ses feuilles de match (prêts d'une autre équipe du club, anciens).
 */
export async function getClubTrainingRoster(
  teamId: string,
  sheetPlayerIds: string[],
): Promise<ClubTrainingRosterRow[]> {
  const { data: links, error: linksError } = await supabase
    .from('player_teams')
    .select('player_id')
    .eq('team_id', teamId);
  if (linksError) throw linksError;

  const ids = Array.from(
    new Set([...(links ?? []).map((l: { player_id: string }) => l.player_id), ...sheetPlayerIds])
  );
  if (ids.length === 0) return [];

  const { data, error } = await supabase
    .from('players')
    .select('id, first_name, last_name, status, club_trained')
    .in('id', ids);
  if (error) throw error;
  return ((data ?? []) as ClubTrainingRosterRow[]).sort((a, b) =>
    (a.last_name || '').localeCompare(b.last_name || '', 'fr')
  );
}

/** Enregistre les cases modifiées. Renvoie le nombre de joueurs refusés par les droits. */
export async function saveClubTrained(changes: Record<string, boolean>): Promise<number> {
  const ids = Object.keys(changes);
  let saved = 0;
  for (const value of [true, false]) {
    const group = ids.filter((id) => changes[id] === value);
    if (group.length === 0) continue;
    const { data, error } = await supabase
      .from('players')
      .update({ club_trained: value })
      .in('id', group)
      .select('id');
    if (error) throw error;
    saved += data?.length ?? 0;
  }
  return ids.length - saved;
}
