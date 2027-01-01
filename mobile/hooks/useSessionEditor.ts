/**
 * État de l'écran de création : chargement, modifications, brouillon local, enregistrement.
 * Jumeau web : `app/webapp/library/sessions/useSessionEditor.ts`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useActiveTeam } from '../contexts/ActiveTeamContext';
import { groupOf, resolveRoster } from '../lib/availability';
import { asTheme, isTrainingOver, lastUseByProcedure, type SessionTheme } from '../lib/sessionPlan';
import { entrainementDeLaFiche } from '../lib/sessionSheet/sessionSheetHtml';
import { getClubAvailability } from '../lib/services/availability';
import { getPlayersByTeam } from '../lib/services/players';
import { saveSessionPlan, type NewTrainingPlan } from '../lib/services/sessionPlanService';
import { getSessionsByClub, type SessionBlock, type SessionMeta, type TrainingSessionRecord } from '../lib/services/sessionsService';
import { getTeamsByClubId } from '../lib/services/teams';
import { getProceduresByClub, type TrainingProcedureRecord } from '../lib/services/trainingProceduresService';
import { getTrainingsByTeamIds, setTrainingSession } from '../lib/services/trainings';
import { buildDefaultBlocks } from '../lib/tactics/sessionBlocks';
import type { Training } from '../types';

export interface SessionDraft { name: string; meta: SessionMeta; blocks: SessionBlock[]; theme: SessionTheme | null }
/** Ce que l'adresse demande : une séance, ou une nouvelle pour un entraînement, un jour, un thème, d'après un modèle. */
export interface EditorParams { sessionId: string; entrainement?: string; date?: string; theme?: string; modele?: string }

const shortDate = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const defaultName = (theme: string | null, d: string | Date) => `${theme ?? 'Séance'} du ${shortDate(d)}`;
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const draftKey = (recordId: string | null, trainingId: string | undefined) => `@futsalhub_seance:${recordId ?? `new:${trainingId ?? ''}`}`;

/** Copie d'une séance existante : nouveaux blocs, sans ses marques de modèle ou d'archive. */
function copyOf(s: TrainingSessionRecord): SessionDraft {
  const { modele: _modele, figee: _figee, ...meta } = s.meta;
  return { name: s.name, meta, theme: asTheme(meta.theme), blocks: s.blocks.map((b, i) => ({ ...b, id: `b${Date.now()}${i}` })) };
}

async function readStored(key: string): Promise<SessionDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as SessionDraft) : null;
  } catch {
    return null;
  }
}

export function useSessionEditor({ sessionId, entrainement, date, theme: themeParam, modele }: EditorParams) {
  const { activeTeam, canEditTeam } = useActiveTeam();
  const clubId = activeTeam?.club_id;
  const teamId = activeTeam?.id;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SessionDraft>({ name: '', meta: { principe: '', dureeTotaleMin: 0 }, blocks: [], theme: null });
  const [savedState, setSavedState] = useState('');
  const [recovered, setRecovered] = useState<SessionDraft | null>(null);
  const [training, setTraining] = useState<Training | null>(null);
  const [newTraining, setNewTraining] = useState<NewTrainingPlan | null>(null);
  const [procedures, setProcedures] = useState<TrainingProcedureRecord[]>([]);
  const [sessions, setSessions] = useState<TrainingSessionRecord[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [teamNameById, setTeamNameById] = useState<Map<string, string>>(new Map());
  const [readyPlayers, setReadyPlayers] = useState<string[] | null>(null);
  const [outPlayers, setOutPlayers] = useState<Set<string>>(new Set());
  const [storageKey, setStorageKey] = useState('');

  useEffect(() => {
    if (!clubId || !teamId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [procs, allSessions, teams, players, availability] = await Promise.all([
          getProceduresByClub(clubId),
          getSessionsByClub(clubId),
          getTeamsByClubId(clubId),
          getPlayersByTeam(teamId).catch(() => null),
          getClubAvailability(clubId).catch(() => null),
        ]);
        const allTrainings = await getTrainingsByTeamIds(teams.map((t) => t.id));
        const target = allTrainings.find((t) => t.id === entrainement) ?? null;
        // L'entraînement a déjà son contenu : on l'ouvre au lieu d'en créer un second.
        const wanted = sessionId !== 'new' ? sessionId : modele ? null : target?.session_id ?? null;
        const existing = wanted ? allSessions.find((s) => s.id === wanted) ?? null : null;
        if (wanted && !existing) throw new Error("Cette séance n'existe plus.");
        const context = target ?? (existing ? entrainementDeLaFiche(allTrainings.filter((t) => t.session_id === existing.id && !isTrainingOver(t))) : null);

        const template = allSessions.find((s) => s.id === modele);
        const themed = asTheme(themeParam);
        let initial: SessionDraft = existing
          ? { name: existing.name, meta: existing.meta, blocks: existing.blocks, theme: asTheme(existing.meta.theme) }
          : template ? copyOf(template) : { name: '', meta: { principe: '', dureeTotaleMin: 0, theme: themed ?? undefined }, blocks: buildDefaultBlocks(), theme: themed };
        if (context) {
          const theme = asTheme(context.theme) ?? initial.theme;
          initial = {
            ...initial, theme,
            name: initial.name || defaultName(theme, context.date),
            meta: { ...initial.meta, rpeMin: context.target_rpe_min ?? initial.meta.rpeMin ?? null, rpeMax: context.target_rpe_max ?? initial.meta.rpeMax ?? null },
          };
        }
        const planned = date && canEditTeam(teamId) ? new Date(`${date}T19:00:00`) : null;
        if (planned && !context && !initial.name && !Number.isNaN(planned.getTime())) initial = { ...initial, name: defaultName(initial.theme, planned) };
        const key = draftKey(existing?.id ?? null, target?.id);
        const stored = await readStored(key);
        if (cancelled) return;

        const state = JSON.stringify(initial);
        setStorageKey(key);
        setRecovered(stored && JSON.stringify(stored) !== state ? stored : null);
        setProcedures(procs);
        setSessions(allSessions);
        setTrainings(allTrainings);
        setTeamNameById(new Map(teams.map((t) => [t.id, t.name])));
        if (players && availability) {
          setReadyPlayers(resolveRoster(players.filter((p) => p.status !== 'left'), availability).filter((p) => groupOf(p.status) === 'apte').map((p) => p.player.id));
          setOutPlayers(new Set(availability.filter((r) => groupOf(r.status) !== 'apte').map((r) => r.player_id)));
        } else {
          setReadyPlayers(null);
        }
        setRecordId(existing?.id ?? null);
        setTraining(context);
        setNewTraining(planned && !context && !Number.isNaN(planned.getTime()) ? { teamId, date: planned, location: '', convokedIds: [] } : null);
        setDraft(initial);
        setSavedState(state);
      } catch (e) {
        if (!cancelled) setLoadError(message(e, 'Chargement de la séance impossible'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // Les droits peuvent arriver après l'équipe : ils ne doivent pas effacer une saisie en cours.
  }, [clubId, teamId, sessionId, entrainement, date, themeParam, modele]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = useMemo(() => JSON.stringify(draft), [draft]);
  const changed = !loading && current !== savedState;
  const attached = useMemo(() => (recordId ? trainings.filter((t) => t.session_id === recordId) : []), [trainings, recordId]);
  const unlinked = !!newTraining || (!!training && training.session_id !== recordId);

  // Quitter l'écran ne perd rien : le brouillon reste sur l'appareil jusqu'à l'enregistrement.
  useEffect(() => {
    if (!changed || !storageKey) return;
    const timer = setTimeout(() => { AsyncStorage.setItem(storageKey, current).catch(() => {}); }, 400);
    return () => clearTimeout(timer);
  }, [changed, current, storageKey]);
  const clearStored = useCallback(() => { AsyncStorage.removeItem(storageKey).catch(() => {}); }, [storageKey]);

  const patchMeta = useCallback((patch: Partial<SessionMeta>) => setDraft((d) => ({ ...d, meta: { ...d.meta, ...patch } })), []);
  const setName = useCallback((name: string) => setDraft((d) => ({ ...d, name })), []);
  const setBlocks = useCallback((update: (blocks: SessionBlock[]) => SessionBlock[]) => setDraft((d) => ({ ...d, blocks: update(d.blocks) })), []);
  const setTheme = useCallback((theme: SessionTheme) => setDraft((d) => ({ ...d, theme, meta: { ...d.meta, theme } })), []);
  const applyTemplate = useCallback((s: TrainingSessionRecord) => setDraft((d) => {
    const copy = copyOf(s);
    return { ...copy, name: d.name || copy.name, theme: d.theme ?? copy.theme };
  }), []);

  /** L'entraînement choisi apporte son thème et son intensité là où la séance n'en a pas encore. */
  const chooseTraining = useCallback((t: Training) => {
    setTraining(t);
    setNewTraining(null);
    setDraft((d) => ({
      ...d, theme: d.theme ?? asTheme(t.theme),
      name: d.name || defaultName(d.theme ?? asTheme(t.theme), t.date),
      meta: { ...d.meta, rpeMin: d.meta.rpeMin ?? t.target_rpe_min ?? null, rpeMax: d.meta.rpeMax ?? t.target_rpe_max ?? null },
    }));
  }, []);
  const chooseNew = useCallback((plan: NewTrainingPlan) => {
    setNewTraining(plan);
    setTraining(null);
    setDraft((d) => (d.name ? d : { ...d, name: defaultName(d.theme, plan.date) }));
  }, []);

  /** `true` si tout est enregistré. */
  const save = useCallback(async (): Promise<boolean> => {
    if (!clubId) return false;
    if (!draft.name.trim()) { setError('Donne un nom à la séance avant d’enregistrer.'); return false; }
    const { rpeMin, rpeMax } = draft.meta;
    if (rpeMin && rpeMax && rpeMin > rpeMax) { setError('L’intensité minimale dépasse la maximale.'); return false; }
    setSaving(true);
    setError(null);
    try {
      const { session, trainingId } = await saveSessionPlan({
        recordId, clubId, name: draft.name.trim(), meta: draft.meta, blocks: draft.blocks, theme: draft.theme,
        changed: changed || !recordId, training, newTraining, attached, canEditTeam,
      });
      clearStored();
      setRecordId(session.id);
      setStorageKey(draftKey(session.id, undefined));
      setSavedState(current);
      setNewTraining(null);
      // L'enregistrement est fait : un échec ici ne doit pas laisser croire le contraire.
      const fresh = await getTrainingsByTeamIds([...teamNameById.keys()]).catch(() => null);
      if (fresh) { setTrainings(fresh); setTraining(fresh.find((t) => t.id === trainingId) ?? null); }
      return true;
    } catch (e) {
      setError(message(e, 'Échec de l’enregistrement de la séance'));
      return false;
    } finally {
      setSaving(false);
    }
  }, [clubId, draft, recordId, changed, training, newTraining, attached, canEditTeam, clearStored, current, teamNameById]);

  const detach = useCallback(async (t: Training) => {
    try {
      await setTrainingSession(t.id, null);
      setTrainings((list) => list.map((x) => (x.id === t.id ? { ...x, session_id: null } : x)));
      setTraining((x) => (x?.id === t.id ? null : x));
    } catch (e) {
      setError(message(e, 'Échec du détachement'));
    }
  }, []);

  const procedureById = useMemo(() => new Map(procedures.map((p) => [p.id, p])), [procedures]);
  const lastUse = useMemo(() => lastUseByProcedure(trainings.filter((t) => t.team_id === teamId), sessions), [trainings, sessions, teamId]);

  /** Joueurs sur lesquels compter : les convoqués aptes, sinon les aptes de l'équipe active. */
  const group = useMemo(() => {
    const answers = Object.entries(training?.attendance ?? {});
    if (answers.length > 0) {
      return { count: answers.filter(([id, status]) => (status === 'present' || status === 'late') && !outPlayers.has(id)).length, label: 'convoqués aptes' };
    }
    const team = training?.team_id ?? newTraining?.teamId ?? teamId;
    return readyPlayers && team === teamId ? { count: readyPlayers.length, label: 'joueurs aptes' } : null;
  }, [training, newTraining, teamId, readyPlayers, outPlayers]);

  return {
    loading, loadError, error, saving, clubId, recordId, draft, setName, patchMeta, setBlocks, setTheme, applyTemplate,
    changed, unlinked, recovered,
    resume: () => { if (recovered) setDraft(recovered); setRecovered(null); },
    discard: () => { clearStored(); setRecovered(null); },
    training, chooseTraining, newTraining, chooseNew, trainings, attached, detach, sessions, teamNameById,
    procedures, procedureById, lastUse, readyPlayers, group, save,
  };
}

export type SessionEditor = ReturnType<typeof useSessionEditor>;
