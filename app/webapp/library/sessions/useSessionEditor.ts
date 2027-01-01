'use client';

/** État de l'écran de création : chargement, modifications, brouillon local, enregistrement. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { availabilityService, playersService, saveSessionPlan, sessionsService, teamsService, trainingProceduresService, trainingsService } from '@/lib/services';
import type { NewTrainingPlan } from '@/lib/services/sessionPlanService';
import type { SessionBlock, SessionMeta, TrainingSessionRecord } from '@/lib/services/sessionsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { groupOf, resolveRoster } from '@/lib/availability';
import { entrainementDeLaFiche } from '@/lib/sessionSheet/sessionSheetHtml';
import { asTheme, isTrainingOver, lastUseByProcedure, type SessionTheme } from '@/lib/sessionPlan';
import type { Training } from '@/types';
import { useActiveTeam } from '../../hooks/useActiveTeam';
import { buildDefaultBlocks } from './constants';

export interface SessionDraft { name: string; meta: SessionMeta; blocks: SessionBlock[]; theme: SessionTheme | null }

const LIST = '/webapp/library/sessions';
const shortDate = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Copie d'une séance existante : nouveaux blocs, sans ses marques de modèle ou d'archive. */
function copyOf(s: TrainingSessionRecord): SessionDraft {
  const { modele: _modele, figee: _figee, ...meta } = s.meta ?? { principe: '', dureeTotaleMin: 0 };
  return { name: s.name, meta, theme: asTheme(meta.theme), blocks: s.blocks.map((b, i) => ({ ...b, id: `b${Date.now()}${i}` })) };
}

function readStored(key: string): SessionDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as SessionDraft) : null;
  } catch {
    return null;
  }
}

export function useSessionEditor(sessionId: string) {
  const router = useRouter();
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
        const params = new URLSearchParams(window.location.search);
        const trainingId = params.get('entrainement');
        const [procs, allSessions, teams, players, availability] = await Promise.all([
          trainingProceduresService.getProceduresByClub(clubId),
          sessionsService.getSessionsByClub(clubId),
          teamsService.getTeamsByClub(clubId),
          playersService.getPlayersByTeam(teamId).catch(() => null),
          availabilityService.getClubAvailability(clubId).catch(() => null),
        ]);
        const allTrainings = await trainingsService.getTrainingsByTeamIds(teams.map((t) => t.id));
        if (cancelled) return;
        const target = allTrainings.find((t) => t.id === trainingId) ?? null;
        const templateId = params.get('modele');
        // L'entraînement a déjà son contenu : on l'ouvre au lieu d'en créer un second.
        if (sessionId === 'new' && target?.session_id && !templateId) {
          router.replace(`${LIST}/${target.session_id}?entrainement=${target.id}`);
          return;
        }
        const existing = sessionId === 'new' ? null : allSessions.find((s) => s.id === sessionId) ?? null;
        if (sessionId !== 'new' && !existing) throw new Error("Cette séance n'existe plus.");
        const context = target ?? (existing ? entrainementDeLaFiche(allTrainings.filter((t) => t.session_id === existing.id && !isTrainingOver(t))) : null);

        const template = allSessions.find((s) => s.id === templateId);
        const themed = asTheme(params.get('theme'));
        let initial: SessionDraft = existing
          ? { name: existing.name, meta: existing.meta ?? { principe: '', dureeTotaleMin: 0 }, blocks: existing.blocks, theme: asTheme(existing.meta?.theme) }
          : template ? copyOf(template) : { name: '', meta: { principe: '', dureeTotaleMin: 0, theme: themed ?? undefined }, blocks: buildDefaultBlocks(), theme: themed };
        if (context) {
          const theme = asTheme(context.theme) ?? initial.theme;
          initial = {
            ...initial, theme,
            name: initial.name || `${theme ?? 'Séance'} du ${shortDate(context.date)}`,
            meta: { ...initial.meta, rpeMin: context.target_rpe_min ?? initial.meta.rpeMin ?? null, rpeMax: context.target_rpe_max ?? initial.meta.rpeMax ?? null },
          };
        }
        const date = params.get('date');
        const planned = date && canEditTeam(teamId) ? new Date(`${date}T19:00`) : null;

        const key = `fh-seance:${sessionId}:${target?.id ?? ''}`;
        const stored = readStored(key);
        const state = JSON.stringify(initial);
        setStorageKey(key);
        setRecovered(stored && JSON.stringify(stored) !== state ? stored : null);
        setProcedures(procs);
        setSessions(allSessions);
        setTrainings(allTrainings);
        setTeamNameById(new Map(teams.map((t) => [t.id, t.name])));
        if (players && availability) {
          setReadyPlayers(resolveRoster(players, availability).filter((p) => groupOf(p.status) === 'apte').map((p) => p.player.id));
          setOutPlayers(new Set(availability.filter((r) => groupOf(r.status) !== 'apte').map((r) => r.player_id)));
        } else {
          setReadyPlayers(null);
        }
        setRecordId(existing?.id ?? null);
        setTraining(context);
        setNewTraining(planned && !context && !Number.isNaN(planned.getTime()) ? { teamId, date: planned, location: '', convokedIds: [] } : null);
        setDraft(initial);
        setSavedState(state);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setLoadError(message(e, 'Chargement de la séance impossible'));
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // `canEditTeam` change d'identité à chaque rendu du contexte : il ne doit pas recharger l'écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubId, teamId, sessionId, router]);

  const current = useMemo(() => JSON.stringify(draft), [draft]);
  const changed = !loading && current !== savedState;
  const attached = useMemo(() => (recordId ? trainings.filter((t) => t.session_id === recordId) : []), [trainings, recordId]);
  const unlinked = !!newTraining || (!!training && training.session_id !== recordId);

  // Quitter l'écran ne perd rien : le brouillon reste dans ce navigateur jusqu'à l'enregistrement.
  useEffect(() => {
    if (!changed || !storageKey) return;
    const timer = setTimeout(() => { try { window.localStorage.setItem(storageKey, current); } catch { /* stockage plein ou bloqué */ } }, 400);
    return () => clearTimeout(timer);
  }, [changed, current, storageKey]);
  const clearStored = useCallback(() => { try { window.localStorage.removeItem(storageKey); } catch { /* idem */ } }, [storageKey]);

  const patchMeta = useCallback((patch: Partial<SessionMeta>) => setDraft((d) => ({ ...d, meta: { ...d.meta, ...patch } })), []);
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
      meta: { ...d.meta, rpeMin: d.meta.rpeMin ?? t.target_rpe_min ?? null, rpeMax: d.meta.rpeMax ?? t.target_rpe_max ?? null },
    }));
  }, []);

  const save = useCallback(async () => {
    if (!clubId) return;
    if (!draft.name.trim()) { setError('Donne un nom à la séance avant d’enregistrer.'); return; }
    const { rpeMin, rpeMax } = draft.meta;
    if (rpeMin && rpeMax && rpeMin > rpeMax) { setError('L’intensité minimale dépasse la maximale.'); return; }
    setSaving(true);
    setError(null);
    try {
      const { session, trainingId } = await saveSessionPlan({
        recordId, clubId, name: draft.name.trim(), meta: draft.meta, blocks: draft.blocks, theme: draft.theme,
        changed: changed || !recordId, training, newTraining, attached, canEditTeam,
      });
      clearStored();
      const url = `${LIST}/${session.id}${trainingId ? `?entrainement=${trainingId}` : ''}`;
      if (session.id !== sessionId) {
        router.replace(url);
      } else {
        window.history.replaceState(null, '', url);
        const fresh = await trainingsService.getTrainingsByTeamIds([...teamNameById.keys()]);
        setTrainings(fresh);
        setTraining(fresh.find((t) => t.id === trainingId) ?? null);
        setNewTraining(null);
        setSavedState(current);
      }
    } catch (e) {
      setError(message(e, 'Échec de l’enregistrement de la séance'));
    } finally {
      setSaving(false);
    }
  }, [clubId, draft, recordId, changed, training, newTraining, attached, canEditTeam, clearStored, sessionId, router, teamNameById, current]);

  const detach = useCallback(async (t: Training) => {
    try {
      await trainingsService.setTrainingSession(t.id, null);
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
    loading, loadError, error, setError, saving, clubId, recordId, draft, setDraft, patchMeta, setBlocks, setTheme, applyTemplate,
    changed, unlinked, recovered, resume: () => { if (recovered) setDraft(recovered); setRecovered(null); }, discard: () => { clearStored(); setRecovered(null); },
    training, setTraining, chooseTraining, newTraining, setNewTraining, trainings, attached, detach, sessions, teamNameById,
    procedures, procedureById, lastUse, readyPlayers, group, save,
  };
}
