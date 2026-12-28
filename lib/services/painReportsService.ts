import { supabase } from '../supabaseClient';
import type { ClubPainReportGroup, PainReportGroup } from '@/types';
import type { PainZonePayload } from '../painMap';

type SubmitResult = { success: boolean; error?: string };

/**
 * Envoie la déclaration, avec l'accord santé quand le joueur vient de le donner.
 * Tant que la migration `20261228110000` n'est pas appliquée (PGRST202 : signature
 * inconnue), on renvoie sans l'accord plutôt que de perdre la douleur. Il sera
 * redemandé la fois suivante.
 */
async function sendPain(
  fn: 'report_my_pain' | 'report_pain_by_token',
  params: Record<string, unknown>,
  healthConsent: boolean,
): Promise<SubmitResult> {
  let { data, error } = await supabase.rpc(
    fn,
    healthConsent ? { ...params, p_health_consent: true } : params,
  );
  if (healthConsent && error?.code === 'PGRST202') {
    ({ data, error } = await supabase.rpc(fn, params));
  }
  if (error) return { success: false, error: error.message };
  const r = data as SubmitResult | null;
  return r?.success ? { success: true } : { success: false, error: r?.error || 'Erreur' };
}

/** Le joueur connecté a-t-il déjà donné son accord ? Dans le doute, non : on redemande. */
export async function getMyHealthConsent(): Promise<boolean> {
  const { data, error } = await supabase.rpc('get_my_health_consent');
  return !error && data === true;
}

/** Joueur authentifié : signale une douleur (spontané, ou lié à une séance). */
export async function reportMyPain(
  zones: PainZonePayload[],
  note?: string | null,
  onset?: 'aigu' | 'chronique' | null,
  trainingId?: string | null,
  healthConsent = false,
): Promise<SubmitResult> {
  return sendPain('report_my_pain', {
    p_zones: zones,
    p_note: note ?? null,
    p_onset: onset ?? null,
    p_training_id: trainingId ?? null,
  }, healthConsent);
}

/** Via lien de questionnaire (non connecté). */
export async function reportPainByToken(
  token: string,
  zones: PainZonePayload[],
  note?: string | null,
  onset?: 'aigu' | 'chronique' | null,
  healthConsent = false,
): Promise<SubmitResult> {
  return sendPain('report_pain_by_token', {
    p_token: token,
    p_zones: zones,
    p_note: note ?? null,
    p_onset: onset ?? null,
  }, healthConsent);
}

/** Staff ou joueur propriétaire : historique groupé par soumission. */
export async function getPlayerPainReports(playerId: string): Promise<PainReportGroup[]> {
  const { data, error } = await supabase.rpc('get_player_pain_reports', { p_player_id: playerId });
  if (error) throw error;
  return (data as PainReportGroup[]) ?? [];
}

/** Staff : fil des déclarations du club (onglet Infirmerie), toutes zones confondues. */
export async function getClubPainReports(
  clubId: string,
  teamId?: string | null,
  limit = 30,
): Promise<ClubPainReportGroup[]> {
  const { data, error } = await supabase.rpc('get_club_pain_reports', {
    p_club_id: clubId,
    p_team_id: teamId ?? null,
    p_limit: limit,
  });
  if (error) throw error;
  return (data as ClubPainReportGroup[]) ?? [];
}

/** Joueur : édite une de ses soumissions (report_group), zones/note/onset remplacés en bloc. */
export async function updateMyPainReport(
  reportGroup: string,
  zones: PainZonePayload[],
  note?: string | null,
  onset?: 'aigu' | 'chronique' | null,
): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc('update_my_pain_report', {
    p_report_group: reportGroup,
    p_zones: zones,
    p_note: note ?? null,
    p_onset: onset ?? null,
  });
  if (error) return { success: false, error: error.message };
  const r = data as SubmitResult | null;
  return r?.success ? { success: true } : { success: false, error: r?.error || 'Erreur' };
}

/** Joueur : supprime une de ses soumissions (report_group). */
export async function deleteMyPainReport(reportGroup: string): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc('delete_my_pain_report', { p_report_group: reportGroup });
  if (error) return { success: false, error: error.message };
  const r = data as SubmitResult | null;
  return r?.success ? { success: true } : { success: false, error: r?.error || 'Erreur' };
}
