/**
 * useMatchRecorder — état partagé des deux match recorders (P1-3)
 *
 * `PhoneMatchRecorder` (1 283 l.) et `TabletMatchRecorder` (1 984 l.) portaient
 * chacun leur copie du chrono, du chargement, de l'enregistrement d'événement,
 * de la substitution et de la sauvegarde. Deux copies qui ont divergé sur des
 * points qui touchent la donnée réelle. Ce hook est la version unique, et il
 * corrige quatre défauts qui étaient dans les deux, ou dans une seule :
 *
 * ## 1. Le chrono repartait de zéro à chaque changement
 *
 * L'effet du `setInterval` dépendait de `playersOnField`. Chaque substitution
 * détruisait l'intervalle et en recréait un : la fraction de seconde en cours
 * était perdue. Sur un match à vingt changements, le chrono retardait d'autant.
 * Il perdait aussi tout le temps passé en arrière-plan, iOS suspendant les
 * timers JS — un téléphone rangé dans la poche arrêtait le match.
 *
 * Le temps se calcule maintenant par différence d'horodatage : l'intervalle ne
 * fait que déclencher la relecture de l'horloge, il ne compte plus. Il ne
 * dépend plus que de `isRunning` et rattrape le retard au retour de veille.
 *
 * ## 2. L'annulation d'un but laissait un tir cadré orphelin
 *
 * Un but écrit deux lignes : le but, plus le tir cadré qui l'accompagne.
 * L'annulation n'en supprimait qu'une. Le tir fantôme restait en base et
 * remontait dans le rapport de match et les analytics, pour toujours.
 * `PAIRED_EVENT` traite les deux.
 *
 * ## 3. La tablette ne sauvegardait rien
 *
 * Le téléphone persistait l'état dans `AsyncStorage` toutes les 5 s. La
 * tablette n'importait même pas le module. Un plantage sur iPad — l'appareil de
 * bord de terrain — perdait le match entier : temps de jeu, fautes, séquences.
 * La persistance est maintenant dans le hook, donc dans les deux.
 *
 * ## 4. Les fautes de première mi-temps disparaissaient
 *
 * Le règlement futsal remet les fautes cumulées à zéro à la mi-temps, donc
 * `nextHalf()` remettait le compteur à 0 — et la sauvegarde n'écrivait que la
 * valeur courante. Les fautes de la première période n'étaient enregistrées
 * nulle part. Elles sont maintenant conservées par mi-temps et additionnées à
 * la sauvegarde.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useActiveTeam } from '../../contexts/ActiveTeamContext';
import { getMatchesByTeam, getMatchById, updateMatch } from '../../lib/services/matches';
import {
  getEventsByMatchId,
  createMatchEvent,
  deleteLastMatchEventByType,
  type GoalType,
} from '../../lib/services/matchEvents';
import { getPlayersByTeam, getPlayersByIds } from '../../lib/services/players';
import { getRatingWeights } from '../../lib/services/matchRatings';
import { getOutboxLength } from '../../lib/offline/matchRecorderOutbox';
import {
  saveRecorderState,
  loadRecorderState,
  clearRecorderState,
  type PersistedRecorderState,
} from '../../lib/offline/matchRecorderState';
import { parseMatchPlayers } from '../../utils/matchUtils';
import { computePlayingTime } from '../analytics/aggregate';
import { haptics } from '../../lib/design/haptics';
import type { MomentumEvent } from '../../lib/matchMomentum';
import { DEFAULT_RATING_WEIGHTS } from '../../types';
import type { Match, MatchEvent, MatchEventType, Player, RatingWeights } from '../../types';
import {
  COLLECTIVE_STAT,
  DEFAULT_SEQUENCE_LIMIT,
  EVENT_TO_STAT,
  FIELD_SIZE,
  OPPONENT_ACTIONS,
  PAIRED_EVENT,
  PLAYER_ACTIONS,
  POWER_PLAY_ACTIONS,
  RATING_MIN_EVENTS,
  emptyPlayerState,
  individualEventCount,
  isGoalkeeper,
  ratingDelta,
  type PlayerState,
  type StatRow,
} from './recorderModel';
import {
  carryPenalties,
  isSnapshotStale,
  liftOldest,
  penaltyRemaining,
  restoreLastLifted,
  resumeAfterRedCard,
  resumeField,
  type Penalty,
} from './expulsion';
import type { LocatedEvent, ShotLocation } from '../../lib/shotLocation';
import type { LineupEvent } from '../../lib/matchRotations';
import { POWER_PLAY, activePowerPlay, type PowerPlaySide } from '../../lib/matchInsights';

const labelOf = (e: MatchEventType) =>
  PLAYER_ACTIONS.find((a) => a.eventType === e)?.label ??
  OPPONENT_ACTIONS.find((a) => a.eventType === e)?.label ??
  POWER_PLAY_ACTIONS.find((a) => a.eventType === e)?.label ??
  'Action';

/**
 * Retire la dernière occurrence d'un type d'event — même sémantique que
 * `deleteLastMatchEventByType` côté serveur, pour que le log local utilisé par
 * le momentum (`momentumEvents`) reste aligné avec la base après une
 * annulation.
 */
function removeLastByType<T extends MomentumEvent>(events: T[], eventType: string): T[] {
  const idx = [...events].reverse().findIndex((e) => e.event_type === eventType);
  if (idx === -1) return events;
  const realIdx = events.length - 1 - idx;
  return [...events.slice(0, realIdx), ...events.slice(realIdx + 1)];
}

export type GoalTypeTally = Record<string, number>;

const EMPTY_TALLY: GoalTypeTally = { offensive: 0, transition: 0, cpa: 0, superiority: 0 };

/**
 * Dernière saisie, pour l'annulation globale.
 *
 * Aucune des deux versions n'offrait « annuler ce que je viens de faire » :
 * il fallait retrouver le bouton exact de l'action et faire un appui long
 * dessus. Or la faute de frappe en direct, c'est toujours la dernière — le
 * coach a appuyé sur le mauvais joueur ou la mauvaise action une seconde plus
 * tôt, et ne sait déjà plus laquelle.
 */
export interface RecordedAction {
  eventType: MatchEventType;
  statKey: string;
  playerId: string | null;
  label: string;
  at: number;
  /** But seulement : passeur saisi avec lui, annulé avec lui. */
  passerId?: string;
}

/** Chrono et joueurs présents à l'instant où l'action a eu lieu. */
export interface EventMoment {
  seconds: number;
  half: 1 | 2;
  field: string[];
}

/** Profondeur de la pile d'annulation. Au-delà, le coach passe par le bilan. */
const UNDO_DEPTH = 12;

/** Un jeu à 5 arrêté avant ce délai est annulé, pas enregistré. */
const POWER_PLAY_MISTAP_SEC = 5;

/**
 * Délai avant de signaler un chrono à l'arrêt, hors saisie d'action.
 * 25 s : plus long qu'une pause volontaire pour souffler, bien plus court que
 * la minute d'un temps mort — dont la reprise oubliée est justement le cas
 * qu'on veut rattraper.
 */
const IDLE_GRACE_MS = 25_000;

export interface UseMatchRecorderOptions {
  initialMatchId?: string | null;
  onMatchFinished?: () => void;
}

export function useMatchRecorder({ initialMatchId, onMatchFinished }: UseMatchRecorderOptions) {
  const { activeTeamId } = useActiveTeam();

  const [step, setStep] = useState<'select' | 'record'>(initialMatchId ? 'record' : 'select');
  const [matchId, setMatchId] = useState<string | null>(initialMatchId ?? null);

  const [matches, setMatches] = useState<Match[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [half, setHalf] = useState<1 | 2>(1);
  const [seconds, setSeconds] = useState(0);
  const [isRunning, setIsRunning] = useState(false);

  /**
   * Mi-temps et chrono viennent de deux sources : la base (dernière action), puis
   * la copie locale, qui peut être plus avancée (chrono sans action) ou périmée
   * (match poursuivi sur un autre appareil).
   *
   * `applyHalfSecondsIfMoreAdvanced` applique le même principe que le
   * `Math.max` déjà utilisé juste plus bas pour `totalTime` : ne jamais
   * reculer une grandeur qui ne peut que croître pendant un match.
   */
  const halfSecondsProgressRef = useRef<{ half: 1 | 2; seconds: number }>({ half: 1, seconds: 0 });
  const applyHalfSecondsIfMoreAdvanced = useCallback((candidate: { half: 1 | 2; seconds: number }) => {
    const current = halfSecondsProgressRef.current;
    const isMoreAdvanced =
      candidate.half > current.half || (candidate.half === current.half && candidate.seconds >= current.seconds);
    if (!isMoreAdvanced) return;
    halfSecondsProgressRef.current = candidate;
    setHalf(candidate.half);
    setSeconds(candidate.seconds);
  }, []);

  const [scoreUs, setScoreUs] = useState(0);
  const [scoreOpponent, setScoreOpponent] = useState(0);
  const [foulsUs, setFoulsUs] = useState(0);
  const [foulsOpponent, setFoulsOpponent] = useState(0);
  // Fautes des mi-temps déjà terminées : le règlement les remet à zéro à
  // l'affichage, la base doit garder le total du match.
  const [pastFoulsUs, setPastFoulsUs] = useState(0);
  const [pastFoulsOpponent, setPastFoulsOpponent] = useState(0);

  const [opponentShotsTotal, setOpponentShotsTotal] = useState(0);
  const [opponentShotsOnTarget, setOpponentShotsOnTarget] = useState(0);

  const [playersOnField, setPlayersOnField] = useState<string[]>([]);
  const [playerStates, setPlayerStates] = useState<Record<string, PlayerState>>({});
  const [penalties, setPenalties] = useState<Penalty[]>([]);
  /** Match dont la base a fini de charger, puis dont l'état local est restauré. */
  const [loadedMatchId, setLoadedMatchId] = useState<string | null>(null);
  /** Actions lues en base au chargement, pour dater la copie locale. */
  const loadedEventsRef = useRef<MatchEvent[]>([]);
  const [readyMatchId, setReadyMatchId] = useState<string | null>(null);
  const [plusMinusByPlayer, setPlusMinusByPlayer] = useState<Record<string, number>>({});
  const [goalsByType, setGoalsByType] = useState<GoalTypeTally>(EMPTY_TALLY);
  const [concededByType, setConcededByType] = useState<GoalTypeTally>(EMPTY_TALLY);

  // Échelle de notation du club, pour la note live. Les défauts servent de
  // repli : au coup d'envoi le gymnase est souvent hors réseau, et une note
  // calculée avec l'échelle standard vaut mieux que pas de note du tout.
  const [ratingWeights, setRatingWeights] = useState<RatingWeights>(DEFAULT_RATING_WEIGHTS);

  const [timeoutUs, setTimeoutUs] = useState(false);
  const [timeoutOpponent, setTimeoutOpponent] = useState(false);
  const [outboxLength, setOutboxLength] = useState(0);
  const [history, setHistory] = useState<RecordedAction[]>([]);

  // Log complet (pas juste les 12 dernières comme `history`) pour le momentum
  // du match — voir `lib/matchMomentum.ts`. Réamorcé depuis la base à chaque
  // chargement de match (cf. effet plus bas), complété en direct dans
  // `recordEvent`, corrigé en symétrie dans `undoEvent`.
  const [momentumEvents, setMomentumEvents] = useState<(MomentumEvent & LocatedEvent & LineupEvent)[]>([]);

  // ── Dérivées ──────────────────────────────────────────────────────────────

  const convoquedIds = useMemo(
    () => (match ? parseMatchPlayers(match).map((p) => p.id) : []),
    [match]
  );

  const convoquedPlayers = useMemo(() => {
    const ids = new Set(convoquedIds);
    return players.filter((p) => ids.has(p.id));
  }, [players, convoquedIds]);

  const fieldPlayers = useMemo(
    () =>
      playersOnField
        .map((id) => convoquedPlayers.find((p) => p.id === id))
        .filter((p): p is Player => !!p),
    [playersOnField, convoquedPlayers]
  );

  /** Un carton rouge exclut pour tout le match, remplaçant compris. */
  const expelledPlayers = useMemo(
    () => convoquedPlayers.filter((p) => (playerStates[p.id]?.redCards ?? 0) > 0),
    [convoquedPlayers, playerStates]
  );

  const benchPlayers = useMemo(() => {
    const out = new Set([...playersOnField, ...expelledPlayers.map((p) => p.id)]);
    return convoquedPlayers.filter((p) => !out.has(p.id));
  }, [convoquedPlayers, playersOnField, expelledPlayers]);

  const activePenalties = useMemo(
    () => penalties.map((p) => ({ ...p, remaining: penaltyRemaining(p, half, seconds) })),
    [penalties, half, seconds]
  );

  // Vibration quand l'équipe peut se compléter : le coach regarde le terrain.
  const openPenalties = activePenalties.filter((p) => p.remaining === 0).length;
  const prevOpenRef = useRef(0);
  useEffect(() => {
    if (openPenalties > prevOpenRef.current) haptics.tapMedium();
    prevOpenRef.current = openPenalties;
  }, [openPenalties]);

  const teamStats = useMemo(() => {
    let onTarget = 0;
    let offTarget = 0;
    let recoveries = 0;
    let ballLoss = 0;
    Object.values(playerStates).forEach((st) => {
      onTarget += st.stats.shotsOnTarget ?? 0;
      offTarget += st.stats.shotsOffTarget ?? 0;
      recoveries += st.stats.ballRecovery ?? 0;
      ballLoss += st.stats.ballLoss ?? 0;
    });
    return { onTarget, offTarget, total: onTarget + offTarget, recoveries, ballLoss };
  }, [playerStates]);

  /**
   * Écart de note depuis le début du match, par joueur.
   *
   * `null` veut dire « ne pas afficher », et couvre deux cas distincts : le
   * gardien, hors barème pour cette version (spec §3.1), et le joueur qui n'a
   * pas encore assez d'actions pour que le chiffre veuille dire quelque chose.
   */
  const ratingDeltaByPlayer = useMemo(() => {
    const out: Record<string, number | null> = {};
    convoquedPlayers.forEach((p) => {
      const st = playerStates[p.id];
      out[p.id] =
        isGoalkeeper(p.position) || individualEventCount(st) < RATING_MIN_EVENTS
          ? null
          : ratingDelta(st, ratingWeights);
    });
    return out;
  }, [convoquedPlayers, playerStates, ratingWeights]);

  const statRows: StatRow[] = useMemo(
    () =>
      convoquedPlayers.map((p) => {
        const st = playerStates[p.id];
        const onTarget = st?.stats.shotsOnTarget ?? 0;
        const offTarget = st?.stats.shotsOffTarget ?? 0;
        return {
          id: p.id,
          name: `${p.first_name} ${p.last_name}`,
          firstName: p.first_name,
          lastName: p.last_name,
          number: p.number ?? 0,
          goals: st?.stats.goals ?? 0,
          shotsOnTarget: onTarget,
          totalShots: onTarget + offTarget,
          ballRecovery: st?.stats.ballRecovery ?? 0,
          ballLoss: st?.stats.ballLoss ?? 0,
          assists: st?.stats.assists ?? 0,
          totalTime: st?.totalTime ?? 0,
          plusMinus: plusMinusByPlayer[p.id] ?? 0,
          // `collGoalsFor`/`collGoalsAgainst` (COLLECTIVE_STAT) plutôt qu'un
          // état séparé : déjà persisté dans `PlayerState.stats` et déjà
          // reconstruit correctement à la reprise, contrairement à
          // `plusMinusByPlayer` (cf. commentaire de COLLECTIVE_STAT).
          goalsFor: st?.stats.collGoalsFor ?? 0,
          goalsAgainst: st?.stats.collGoalsAgainst ?? 0,
          yellowCards: st?.yellowCards ?? 0,
          redCards: st?.redCards ?? 0,
          ratingDelta: ratingDeltaByPlayer[p.id] ?? null,
        };
      }),
    [convoquedPlayers, playerStates, plusMinusByPlayer, ratingDeltaByPlayer]
  );

  // ── Chargement ────────────────────────────────────────────────────────────

  const loadMatches = useCallback(async () => {
    if (!activeTeamId) {
      setMatches([]);
      setLoading(false);
      return;
    }
    try {
      setMatches(await getMatchesByTeam(activeTeamId));
    } catch {
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, [activeTeamId]);

  useEffect(() => {
    setLoading(true);
    loadMatches();
  }, [loadMatches]);

  // L'échelle du club est lue une fois, à l'entrée dans le match : elle ne
  // change pas en cours de rencontre, et le réseau peut disparaître ensuite.
  useEffect(() => {
    if (step !== 'record') return;
    let cancelled = false;
    getRatingWeights()
      .then((w) => {
        if (!cancelled && w) setRatingWeights(w);
      })
      .catch(() => {
        // Hors ligne au coup d'envoi : on garde l'échelle par défaut.
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  useEffect(() => {
    if (initialMatchId && matches.some((m) => m.id === initialMatchId)) {
      setMatchId(initialMatchId);
      setStep('record');
    }
  }, [initialMatchId, matches]);

  useEffect(() => {
    if (step !== 'record' || !matchId) return;
    // Repartir d'une référence neutre à chaque match chargé : `selectMatch`
    // ne démonte pas forcément ce hook en changeant de match, et une
    // progression mi-temps/chrono du match précédent resterait sinon dans la
    // ref et rejetterait à tort les valeurs (basses, légitimes) du nouveau.
    halfSecondsProgressRef.current = { half: 1, seconds: 0 };
    let cancelled = false;
    (async () => {
      try {
        const [m, roster, events] = await Promise.all([
          getMatchById(matchId),
          activeTeamId ? getPlayersByTeam(activeTeamId) : Promise.resolve([]),
          getEventsByMatchId(matchId),
        ]);
        if (cancelled || !m) return;
        loadedEventsRef.current = events;
        setMatch(m);

        const called = parseMatchPlayers(m);
        const ids = called.map((p) => p.id);
        const calledSet = new Set(ids);

        // La convocation peut inclure des joueurs d'autres équipes (convocation
        // cross-équipe faite depuis le calendrier) : ils n'apparaissent pas dans
        // le roster de `activeTeamId`, donc invisibles sans ce complément.
        const missingIds = ids.filter((id) => !roster.some((p) => p.id === id));
        const extraPlayers = missingIds.length > 0 ? await getPlayersByIds(missingIds) : [];
        if (cancelled) return;
        const fullRoster = [...roster, ...extraPlayers];

        // Les joueurs partis restent visibles s'ils étaient convoqués : on ne
        // réécrit pas l'histoire d'un match déjà joué.
        setPlayers(fullRoster.filter((p) => p.status !== 'left' || calledSet.has(p.id)));
        const afterRed = resumeAfterRedCard(events, ids);
        setPlayersOnField(afterRed?.field ?? resumeField(events, ids));
        setPenalties(afterRed?.penalties ?? []);
        setScoreUs(m.score_team ?? 0);
        setScoreOpponent(m.score_opponent ?? 0);
        setFoulsUs(m.fouls_team ?? 0);
        setFoulsOpponent(m.fouls_opponent ?? 0);

        // La feuille de match fait foi quand elle porte un temps de jeu — mais
        // si personne n'en a (jamais renseigné, ou remis à zéro par un bug de
        // reprise antérieur), on reconstruit depuis les events plutôt que
        // d'afficher 00:00 pour tout le monde : même repli que `buildPlayerStats`
        // côté Analyse (`components/analytics/aggregate.ts`), qui explique
        // pourquoi Analyse peut afficher un temps de jeu correct alors que le
        // tracker, lui, ne lisait jusqu'ici que la feuille brute.
        const fromSheet = new Map(
          called.filter((p) => (p.time_played ?? 0) > 0).map((p) => [p.id, p.time_played as number])
        );
        const playedByPlayer = fromSheet.size > 0 ? fromSheet : computePlayingTime(events);
        const states: Record<string, PlayerState> = {};
        fullRoster.forEach((p) => {
          if (!calledSet.has(p.id)) return;
          const limit =
            (p as Player & { sequence_time_limit?: number }).sequence_time_limit ??
            DEFAULT_SEQUENCE_LIMIT;
          states[p.id] = emptyPlayerState(p.id, limit, playedByPlayer.get(p.id) ?? 0);
        });
        setPlayerStates(states);
        setMomentumEvents(
          events.map((e) => ({
            event_type: e.event_type,
            match_time_seconds: e.match_time_seconds,
            half: e.half,
            location_x: e.location_x,
            location_y: e.location_y,
            created_at: e.created_at,
            player_id: e.player_id,
            players_on_field: e.players_on_field,
          }))
        );

        if (cancelled || events.length === 0) return;

        const last = events[events.length - 1];
        applyHalfSecondsIfMoreAdvanced({ half: last.half as 1 | 2, seconds: last.match_time_seconds });
        setScoreUs((prev) => Math.max(prev, events.filter((e) => e.event_type === 'goal').length));
        setScoreOpponent((prev) =>
          Math.max(prev, events.filter((e) => e.event_type === 'opponent_goal').length)
        );
        setOpponentShotsTotal(
          events.filter(
            (e) => e.event_type === 'opponent_shot' || e.event_type === 'opponent_shot_on_target'
          ).length
        );
        setOpponentShotsOnTarget(
          events.filter((e) => e.event_type === 'opponent_shot_on_target').length
        );

        setPlayerStates((prev) => {
          const next = { ...prev };
          events.forEach((ev) => {
            // Terme collectif d'abord : il s'applique à tous les joueurs
            // présents, y compris sur les événements adverses qui n'ont pas de
            // `player_id` et sortaient donc de la boucle avant de l'atteindre.
            const collKey = COLLECTIVE_STAT[ev.event_type as MatchEventType];
            if (collKey && Array.isArray(ev.players_on_field)) {
              ev.players_on_field.forEach((pid) => {
                const cst = next[pid];
                if (!cst) return;
                next[pid] = {
                  ...cst,
                  stats: { ...cst.stats, [collKey]: (cst.stats[collKey] ?? 0) + 1 },
                };
              });
            }

            if (!ev.player_id || !next[ev.player_id]) return;
            const st = next[ev.player_id];
            if (ev.event_type === 'yellow_card') {
              next[ev.player_id] = { ...st, yellowCards: st.yellowCards + 1 };
            } else if (ev.event_type === 'red_card') {
              next[ev.player_id] = { ...st, redCards: st.redCards + 1 };
            } else if (EVENT_TO_STAT[ev.event_type]) {
              const k = EVENT_TO_STAT[ev.event_type];
              next[ev.player_id] = { ...st, stats: { ...st.stats, [k]: (st.stats[k] ?? 0) + 1 } };
            }
          });
          return next;
        });

        const pm: Record<string, number> = {};
        const scored: GoalTypeTally = { ...EMPTY_TALLY };
        const conceded: GoalTypeTally = { ...EMPTY_TALLY };
        events.forEach((ev) => {
          const isGoal = ev.event_type === 'goal';
          const isConceded = ev.event_type === 'opponent_goal';
          if (!isGoal && !isConceded) return;
          if (Array.isArray(ev.players_on_field)) {
            const delta = isGoal ? 1 : -1;
            ev.players_on_field.forEach((pid) => {
              pm[pid] = (pm[pid] ?? 0) + delta;
            });
          }
          if (ev.goal_type) {
            const tally = isGoal ? scored : conceded;
            tally[ev.goal_type] = (tally[ev.goal_type] ?? 0) + 1;
          }
        });
        setPlusMinusByPlayer(pm);
        setGoalsByType(scored);
        setConcededByType(conceded);
      } catch {
        if (!cancelled) setMatch(null);
      } finally {
        if (!cancelled) setLoadedMatchId(matchId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [step, matchId, activeTeamId, applyHalfSecondsIfMoreAdvanced]);

  // Reprise après une fermeture. APRÈS la base, jamais en parallèle : la copie
  // locale, lue plus vite, était sinon écrasée par le chargement, et les fautes
  // comme les secondes de jeu sans action disparaissaient.
  //
  // Les actions et cartons viennent de la base, seule complète. La copie locale
  // apporte ce que la base n'a pas : chrono, temps de jeu, fautes, score corrigé
  // à la main, sanctions exactes. Si la base est plus récente (match poursuivi
  // sur un autre appareil), seul ce qui ne peut que croître est repris.
  useEffect(() => {
    if (!loadedMatchId || loadedMatchId !== matchId) return;
    let cancelled = false;
    loadRecorderState(loadedMatchId)
      .then((saved) => {
        if (cancelled || !saved) return;
        const stale = isSnapshotStale(saved, loadedEventsRef.current);
        applyHalfSecondsIfMoreAdvanced({ half: saved.half, seconds: saved.seconds });
        setPlayerStates((prev) => {
          const merged = { ...prev };
          Object.entries(saved.playerStates).forEach(([id, st]) => {
            const cur = merged[id];
            if (!cur) return;
            merged[id] = {
              ...cur,
              totalTime: Math.max(cur.totalTime, st.totalTime),
              currentSequenceTime: stale ? cur.currentSequenceTime : st.currentSequenceTime,
              benchTime: stale ? cur.benchTime : st.benchTime ?? cur.benchTime,
            };
          });
          return merged;
        });
        // Fautes cumulées et temps morts repartent de zéro à la mi-temps.
        if (halfSecondsProgressRef.current.half === saved.half) {
          setFoulsUs(saved.foulsUs);
          setFoulsOpponent(saved.foulsOpponent);
          setPastFoulsUs(saved.pastFoulsUs ?? 0);
          setPastFoulsOpponent(saved.pastFoulsOpponent ?? 0);
          setTimeoutUs(saved.timeoutUs ?? false);
          setTimeoutOpponent(saved.timeoutOpponent ?? false);
        }
        if (stale) return;
        setScoreUs(saved.scoreUs);
        setScoreOpponent(saved.scoreOpponent);
        if (!saved.penalties) return;
        setPlayersOnField(saved.playersOnField);
        setPenalties(saved.penalties);
      })
      .finally(() => {
        if (!cancelled) setReadyMatchId(loadedMatchId);
      });
    return () => {
      cancelled = true;
    };
  }, [loadedMatchId, matchId, applyHalfSecondsIfMoreAdvanced]);

  // ── Chrono par horodatage ─────────────────────────────────────────────────

  // Miroir des joueurs sur le terrain : lu dans le tick sans le mettre en
  // dépendance, pour que l'intervalle survive aux substitutions.
  const fieldRef = useRef<string[]>(playersOnField);
  useEffect(() => {
    fieldRef.current = playersOnField;
  }, [playersOnField]);

  const lastTickRef = useRef<number>(Date.now());

  const applyElapsed = useCallback(() => {
    const now = Date.now();
    const delta = Math.floor((now - lastTickRef.current) / 1000);
    if (delta <= 0) return;
    lastTickRef.current += delta * 1000;
    setSeconds((s) => {
      const next = s + delta;
      // Le chrono qui tourne est lui aussi une source d'avancement : sans ce
      // resync, une restauration lente qui résout après plusieurs ticks
      // comparerait contre une ref restée à sa valeur de montage et pourrait
      // faire reculer le chrono affiché.
      halfSecondsProgressRef.current = { half: halfSecondsProgressRef.current.half, seconds: next };
      return next;
    });
    setPlayerStates((prev) => {
      const next = { ...prev };
      const onField = new Set(fieldRef.current);
      // `prev` ne contient que les convoqués : tout ce qui n'est pas sur le
      // terrain est donc sur le banc, y compris ceux qui ne sont jamais entrés.
      Object.keys(next).forEach((id) => {
        const st = next[id];
        if (!st) return;
        next[id] = onField.has(id)
          ? {
              ...st,
              totalTime: st.totalTime + delta,
              currentSequenceTime: st.currentSequenceTime + delta,
            }
          : { ...st, benchTime: st.benchTime + delta };
      });
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    lastTickRef.current = Date.now();
    const id = setInterval(applyElapsed, 1000);
    // Au retour d'arrière-plan, iOS a pu suspendre l'intervalle : on rattrape
    // immédiatement au lieu d'attendre le tick suivant.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') applyElapsed();
    });
    return () => {
      clearInterval(id);
      sub.remove();
      applyElapsed();
    };
  }, [isRunning, applyElapsed]);

  const toggleClock = useCallback(() => {
    haptics.tapMedium();
    setIsRunning((r) => !r);
  }, []);

  const startClock = useCallback(() => {
    haptics.tapMedium();
    setIsRunning(true);
  }, []);

  // ── Détection du chrono oublié ────────────────────────────────────────────

  /**
   * Deux oublis coûtent la même chose : le coup d'envoi non lancé, et la reprise
   * après temps mort. Dans les deux cas les temps de jeu de la séquence sont
   * perdus — la donnée que ce recorder existe pour produire.
   *
   * Deux déclencheurs, de sensibilité différente :
   *
   * - **Immédiat** si une action est saisie alors que le chrono est arrêté.
   *   C'est le signal le plus net qu'il y a du jeu : personne ne note un tir
   *   pendant un temps mort.
   * - **Après {@link IDLE_GRACE_MS}** sinon. Assez long pour ne pas harceler
   *   pendant une pause volontaire, assez court pour rattraper un coup d'envoi.
   */
  const [stoppedSince, setStoppedSince] = useState<number>(() => Date.now());
  const [idleTick, setIdleTick] = useState(0);

  useEffect(() => {
    if (!isRunning) setStoppedSince(Date.now());
  }, [isRunning]);

  const matchIsLive = seconds > 0 || history.length > 0;

  useEffect(() => {
    if (isRunning || !matchIsLive || step !== 'record') return;
    const id = setInterval(() => setIdleTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [isRunning, matchIsLive, step]);

  const clockForgotten = useMemo(() => {
    void idleTick; // relance l'évaluation à chaque seconde d'arrêt
    if (isRunning || !matchIsLive || step !== 'record') return false;
    const last = history[0];
    if (last && last.at > stoppedSince) return true;
    return Date.now() - stoppedSince > IDLE_GRACE_MS;
  }, [idleTick, isRunning, matchIsLive, step, history, stoppedSince]);

  // ── Persistance locale ────────────────────────────────────────────────────

  const latestStateRef = useRef<PersistedRecorderState | null>(null);
  useEffect(() => {
    latestStateRef.current = matchId
      ? {
          matchId,
          half,
          seconds,
          scoreUs,
          scoreOpponent,
          foulsUs,
          foulsOpponent,
          pastFoulsUs,
          pastFoulsOpponent,
          timeoutUs,
          timeoutOpponent,
          playersOnField,
          penalties,
          playerStates,
          savedAt: Date.now(),
        }
      : null;
  });

  // Rien n'est écrit avant la fin de la restauration, ni après la fin du match.
  const canPersist = step === 'record' && !!matchId && readyMatchId === matchId;
  const persist = useCallback(() => {
    if (latestStateRef.current) saveRecorderState(latestStateRef.current);
  }, []);

  // Changement, but, faute, temps mort, pause… : écrit tout de suite.
  useEffect(() => {
    if (canPersist) persist();
  }, [
    canPersist,
    persist,
    isRunning,
    half,
    scoreUs,
    scoreOpponent,
    foulsUs,
    foulsOpponent,
    timeoutUs,
    timeoutOpponent,
    playersOnField,
    penalties,
  ]);

  // Chrono lancé : toutes les 5 s. Un délai relancé à chaque seconde du chrono
  // n'arrivait jamais à terme.
  useEffect(() => {
    if (!canPersist || !isRunning) return;
    const id = setInterval(persist, 5000);
    return () => clearInterval(id);
  }, [canPersist, isRunning, persist]);

  useEffect(() => {
    if (step !== 'record') return;
    const check = () => getOutboxLength().then(setOutboxLength).catch(() => {});
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, [step]);

  // ── Enregistrement d'un événement ─────────────────────────────────────────

  /**
   * Applique le terme collectif d'un événement aux joueurs présents.
   *
   * L'événement apparié est traité comme les autres, et il le faut : un but
   * écrit `goal` ET `shot_on_target`, donc la RPC du bilan compte le poids de
   * but plus celui de tir cadré. L'oublier ici ferait diverger la note live de
   * celle du rapport de match, sur l'événement le plus fréquent qui soit.
   *
   * Limite assumée, identique à celle du +/- juste en dessous : l'annulation
   * retire le poids aux joueurs présents MAINTENANT, pas à ceux qui l'étaient à
   * la saisie. Un changement glissé entre les deux décale donc l'écart d'un
   * joueur. On annule dans la seconde qui suit, et le bilan, lui, repart des
   * événements réels.
   */
  const applyCollective = useCallback(
    (eventType: MatchEventType, field: string[], sign: 1 | -1) => {
      const types: MatchEventType[] = [eventType];
      const paired = PAIRED_EVENT[eventType];
      if (paired) types.push(paired);
      const keys = types
        .map((t) => COLLECTIVE_STAT[t])
        .filter((k): k is string => !!k);
      if (keys.length === 0) return;

      setPlayerStates((prev) => {
        const next = { ...prev };
        field.forEach((pid) => {
          const st = next[pid];
          if (!st) return;
          const stats = { ...st.stats };
          keys.forEach((k) => {
            stats[k] = Math.max(0, (stats[k] ?? 0) + sign);
          });
          next[pid] = { ...st, stats };
        });
        return next;
      });
    },
    []
  );

  const currentMoment = useCallback(
    (): EventMoment => ({ seconds, half, field: playersOnField }),
    [seconds, half, playersOnField]
  );

  const bumpAssist = useCallback((playerId: string, sign: 1 | -1) => {
    setPlayerStates((prev) => {
      const st = prev[playerId];
      if (!st) return prev;
      const assists = Math.max(0, (st.stats.assists ?? 0) + sign);
      return { ...prev, [playerId]: { ...st, stats: { ...st.stats, assists } } };
    });
  }, []);

  const recordEvent = useCallback(
    async (
      eventType: MatchEventType,
      playerId?: string | null,
      statKey?: string,
      goalType?: GoalType | null,
      /** Mode avancé : position du tir, et instant figé avant de la demander. */
      extra?: {
        location?: ShotLocation | null;
        moment?: EventMoment;
        /** But : passeur. La passe s'écrit juste après, au même instant. */
        passerId?: string | null;
      }
    ): Promise<void> => {
      if (!matchId) return;
      // Retour haptique avant tout aller-retour réseau : le coach regarde le
      // terrain, pas son écran. Un but est plus marquant qu'une récupération.
      if (eventType === 'goal' || eventType === 'opponent_goal') haptics.tapMedium();
      else haptics.tapLight();

      const pid = playerId ?? null;
      const passerId = eventType === 'goal' ? extra?.passerId ?? null : null;
      const at = extra?.moment ?? { seconds, half, field: playersOnField };
      const expelsFieldPlayer = eventType === 'red_card' && !!pid && at.field.includes(pid);
      const location = extra?.location ?? null;
      const base = {
        match_id: matchId,
        match_time_seconds: at.seconds,
        half: at.half,
        // Sur une expulsion, la composition enregistrée est celle d'APRÈS :
        // c'est elle qui vaut jusqu'à l'événement suivant pour les temps de jeu.
        players_on_field: expelsFieldPlayer ? at.field.filter((id) => id !== pid) : at.field,
      };

      try {
        // Le tir cadré apparié au but est écrit par la RPC, dans la même
        // transaction que le but (`20260812110000_insert_match_event_pair.sql`).
        //
        // Il était écrit ici, par un second `await createMatchEvent()`. Deux
        // conséquences, l'une et l'autre constatées en base :
        //
        //   • le recorder **web** appelle la même RPC mais n'avait pas ce
        //     second appel — 110 buts de la saison 25/26 se sont retrouvés sans
        //     tir cadré, soit 69 % du total, faussant tirs et +/-T ;
        //   • les deux appels n'étaient **pas atomiques** — ils vivaient dans le
        //     même `try` mais pas dans la même transaction, et un échec du
        //     second se contentait d'afficher une alerte. Deux buts ont perdu
        //     leur tir de cette façon.
        //
        // La règle est désormais un invariant de la base, que ni l'un ni
        // l'autre des clients ne peut contourner.
        await createMatchEvent({
          ...base,
          event_type: eventType,
          player_id: pid,
          goal_type:
            eventType === 'goal' || eventType === 'opponent_goal' ? goalType ?? null : undefined,
          location_x: location?.x ?? null,
          location_y: location?.y ?? null,
          write_pair: PAIRED_EVENT[eventType] !== undefined,
        });

        applyCollective(eventType, at.field, 1);

        if (eventType === 'goal') {
          setScoreUs((n) => n + 1);
          if (goalType) setGoalsByType((prev) => ({ ...prev, [goalType]: (prev[goalType] ?? 0) + 1 }));
          setPlusMinusByPlayer((prev) => {
            const next = { ...prev };
            at.field.forEach((p) => {
              next[p] = (next[p] ?? 0) + 1;
            });
            return next;
          });
        }

        if (eventType === 'opponent_goal') {
          setScoreOpponent((n) => n + 1);
          setPenalties((prev) => liftOldest(prev, at.half, at.seconds));
          if (goalType)
            setConcededByType((prev) => ({ ...prev, [goalType]: (prev[goalType] ?? 0) + 1 }));
          setPlusMinusByPlayer((prev) => {
            const next = { ...prev };
            at.field.forEach((p) => {
              next[p] = (next[p] ?? 0) - 1;
            });
            return next;
          });
        }

        if (eventType === 'opponent_goal' || eventType === 'opponent_shot_on_target') {
          setOpponentShotsOnTarget((n) => n + 1);
          setOpponentShotsTotal((n) => n + 1);
        }
        if (eventType === 'opponent_shot') setOpponentShotsTotal((n) => n + 1);

        if (pid && statKey) {
          setPlayerStates((prev) => {
            const st = prev[pid];
            if (!st) return prev;
            const stats = { ...st.stats, [statKey]: (st.stats[statKey] ?? 0) + 1 };
            if (eventType === 'goal') stats.shotsOnTarget = (st.stats.shotsOnTarget ?? 0) + 1;
            return { ...prev, [pid]: { ...st, stats } };
          });
        }

        if (pid && (eventType === 'yellow_card' || eventType === 'red_card')) {
          setPlayerStates((prev) => {
            const st = prev[pid];
            if (!st) return prev;
            return {
              ...prev,
              [pid]: {
                ...st,
                yellowCards: eventType === 'yellow_card' ? st.yellowCards + 1 : st.yellowCards,
                redCards: eventType === 'red_card' ? st.redCards + 1 : st.redCards,
              },
            };
          });
        }

        if (pid && expelsFieldPlayer) {
          setPlayersOnField((prev) => prev.filter((id) => id !== pid));
          setPenalties((prev) => [
            ...prev,
            { playerId: pid, half: at.half, startedAt: at.seconds, served: 0, endedByGoal: false },
          ]);
          setPlayerStates((prev) =>
            prev[pid] ? { ...prev, [pid]: { ...prev[pid], currentSequenceTime: 0 } } : prev
          );
        }
        setHistory((h) =>
          [
            {
              eventType,
              statKey: statKey ?? '',
              playerId: pid,
              label: labelOf(eventType),
              at: Date.now(),
              passerId: passerId ?? undefined,
            },
            ...h,
          ].slice(0, UNDO_DEPTH)
        );
        setMomentumEvents((prev) => [
          ...prev,
          {
            event_type: eventType,
            match_time_seconds: at.seconds,
            half: at.half,
            location_x: location?.x ?? null,
            location_y: location?.y ?? null,
            created_at: new Date().toISOString(),
            player_id: pid,
            players_on_field: base.players_on_field,
          },
        ]);

        if (passerId) {
          bumpAssist(passerId, 1);
          try {
            await createMatchEvent({ ...base, event_type: 'assist', player_id: passerId });
          } catch {
            // Le but est écrit : une passe perdue ne doit pas faire croire l'inverse.
            bumpAssist(passerId, -1);
            setHistory((h) => {
              const i = h.findIndex((a) => a.passerId === passerId);
              return h.map((a, j) => (j === i ? { ...a, passerId: undefined } : a));
            });
            Alert.alert(
              'Passe non enregistrée',
              'Le but est bien compté. Ajoute la passe avec « Passe déc. ».'
            );
          }
        }
      } catch (e) {
        Alert.alert('Erreur', e instanceof Error ? e.message : "Impossible d'enregistrer l'action");
      }
    },
    [matchId, seconds, half, playersOnField, applyCollective, bumpAssist]
  );

  // ── Annulation ────────────────────────────────────────────────────────────

  const undoEvent = useCallback(
    async (eventType: MatchEventType, statKey: string, playerId: string | null) => {
      if (!matchId) return;
      haptics.tapLight();

      // Sortie de la pile d'annulation, sinon « Annuler » la retirerait une
      // seconde fois.
      const matches = (a: RecordedAction) => a.eventType === eventType && a.playerId === playerId;
      const passerId = history.find(matches)?.passerId;
      setHistory((h) => {
        const i = h.findIndex(matches);
        if (i !== -1) return [...h.slice(0, i), ...h.slice(i + 1)];
        // Passe annulée seule : le but ne doit plus l'emporter avec lui.
        const goal =
          eventType === 'assist' ? h.findIndex((a) => !!playerId && a.passerId === playerId) : -1;
        return h.map((a, j) => (j === goal ? { ...a, passerId: undefined } : a));
      });
      if (passerId) bumpAssist(passerId, -1);

      // Carton rouge annulé avant que l'équipe se complète : le joueur revient.
      // Après, sa place est prise, il retourne simplement sur le banc.
      if (eventType === 'red_card' && penalties.some((p) => p.playerId === playerId)) {
        setPenalties((prev) => prev.filter((p) => p.playerId !== playerId));
        setPlayersOnField((prev) =>
          playerId && !prev.includes(playerId) && prev.length < FIELD_SIZE
            ? [...prev, playerId]
            : prev
        );
      }
      if (eventType === 'opponent_goal') setPenalties(restoreLastLifted);

      if (playerId) {
        setPlayerStates((prev) => {
          const st = prev[playerId];
          if (!st) return prev;
          const next = { ...st, stats: { ...st.stats } };
          if (eventType === 'goal') {
            next.stats.goals = Math.max(0, (next.stats.goals ?? 0) - 1);
            next.stats.shotsOnTarget = Math.max(0, (next.stats.shotsOnTarget ?? 0) - 1);
          } else if (eventType === 'yellow_card') {
            next.yellowCards = Math.max(0, next.yellowCards - 1);
          } else if (eventType === 'red_card') {
            next.redCards = Math.max(0, next.redCards - 1);
          } else if (statKey) {
            next.stats[statKey] = Math.max(0, (next.stats[statKey] ?? 0) - 1);
          }
          return { ...prev, [playerId]: next };
        });
      }

      applyCollective(eventType, playersOnField, -1);

      if (eventType === 'goal') {
        setScoreUs((n) => Math.max(0, n - 1));
        setPlusMinusByPlayer((prev) => {
          const next = { ...prev };
          playersOnField.forEach((p) => {
            next[p] = (next[p] ?? 0) - 1;
          });
          return next;
        });
      }
      if (eventType === 'opponent_goal') {
        setScoreOpponent((n) => Math.max(0, n - 1));
        setPlusMinusByPlayer((prev) => {
          const next = { ...prev };
          playersOnField.forEach((p) => {
            next[p] = (next[p] ?? 0) + 1;
          });
          return next;
        });
      }
      if (eventType === 'opponent_goal' || eventType === 'opponent_shot_on_target') {
        setOpponentShotsOnTarget((n) => Math.max(0, n - 1));
        setOpponentShotsTotal((n) => Math.max(0, n - 1));
      }
      if (eventType === 'opponent_shot') setOpponentShotsTotal((n) => Math.max(0, n - 1));

      setMomentumEvents((prev) => {
        let next = removeLastByType(prev, eventType);
        const paired = PAIRED_EVENT[eventType];
        if (paired) next = removeLastByType(next, paired);
        return next;
      });

      try {
        // Le tir cadré créé avec le but doit partir avec lui, sinon il reste
        // orphelin en base et gonfle définitivement le rapport de match. Même
        // chose pour sa passe. En parallèle : un appel bloqué par le réseau ne
        // doit pas retenir les autres.
        const paired = PAIRED_EVENT[eventType];
        await Promise.all([
          deleteLastMatchEventByType(matchId, eventType, playerId),
          passerId ? deleteLastMatchEventByType(matchId, 'assist', passerId) : null,
          paired
            ? deleteLastMatchEventByType(matchId, paired, eventType === 'goal' ? playerId : null)
            : null,
        ]);
      } catch {
        // L'annulation locale reste appliquée : le coach a vu l'effet, forcer
        // un retour arrière visuel sur un échec réseau serait pire.
      }
    },
    [matchId, playersOnField, penalties, applyCollective, history, bumpAssist]
  );

  /** Annule la dernière saisie, quelle qu'elle soit. */
  const undoLast = useCallback(async () => {
    const last = history[0];
    if (!last) return null;
    await undoEvent(last.eventType, last.statKey, last.playerId);
    return last;
  }, [history, undoEvent]);

  // ── Jeu à 5 ───────────────────────────────────────────────────────────────

  // Déduit des actions saisies, donc retrouvé tel quel après une relance.
  const powerPlay = useMemo(() => activePowerPlay(momentumEvents, half), [momentumEvents, half]);

  const startPowerPlay = useCallback(
    (side: PowerPlaySide) => {
      if (!powerPlay) return recordEvent(POWER_PLAY[side].start, null);
    },
    [powerPlay, recordEvent]
  );

  const stopPowerPlay = useCallback(async () => {
    if (!powerPlay) return;
    const { start, end } = POWER_PLAY[powerPlay.side];
    // Arrêté dans les secondes qui suivent : c'était une fausse manœuvre.
    if (seconds - powerPlay.since < POWER_PLAY_MISTAP_SEC) await undoEvent(start, '', null);
    else await recordEvent(end, null);
  }, [powerPlay, seconds, undoEvent, recordEvent]);

  // ── Substitution ──────────────────────────────────────────────────────────

  /** Journal local (Bilan) puis base. `players` : composition APRÈS le changement. */
  const writeSubstitution = useCallback(
    (outId: string, players: string[]) => {
      if (!matchId) return;
      const change = {
        event_type: 'substitution' as const,
        match_time_seconds: seconds,
        half,
        player_id: outId,
        players_on_field: players,
      };
      setMomentumEvents((prev) => [...prev, { ...change, created_at: new Date().toISOString() }]);
      createMatchEvent({ match_id: matchId, ...change }).catch(() => {});
    },
    [matchId, seconds, half]
  );

  const substitute = useCallback(
    (outId: string, inId: string) => {
      if (expelledPlayers.some((p) => p.id === inId)) return;
      haptics.tapMedium();
      const next = playersOnField.map((id) => (id === outId ? inId : id));
      setPlayersOnField(next);
      setPlayerStates((prev) => {
        const copy = { ...prev };
        // Les deux compteurs repartent de zéro pour les deux joueurs : celui qui
        // entre commence sa séquence, celui qui sort commence son attente.
        [outId, inId].forEach((id) => {
          if (copy[id]) copy[id] = { ...copy[id], currentSequenceTime: 0, benchTime: 0 };
        });
        return copy;
      });
      writeSubstitution(outId, next);
    },
    [writeSubstitution, playersOnField, expelledPlayers]
  );

  /** Fin de l'infériorité : un remplaçant entre à la place de l'exclu. */
  const completeTeam = useCallback(
    (expelledId: string, inId: string) => {
      const penalty = penalties.find((p) => p.playerId === expelledId);
      if (!penalty || penaltyRemaining(penalty, half, seconds) > 0) return;
      if (playersOnField.includes(inId) || expelledPlayers.some((p) => p.id === inId)) return;
      haptics.tapMedium();
      const next = [...playersOnField, inId];
      setPlayersOnField(next);
      setPenalties((prev) => prev.filter((p) => p.playerId !== expelledId));
      setPlayerStates((prev) =>
        prev[inId]
          ? { ...prev, [inId]: { ...prev[inId], currentSequenceTime: 0, benchTime: 0 } }
          : prev
      );
      writeSubstitution(expelledId, next);
    },
    [writeSubstitution, seconds, half, penalties, playersOnField, expelledPlayers]
  );

  const resetSequences = useCallback(() => {
    haptics.tapLight();
    setPlayerStates((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = { ...next[id], currentSequenceTime: 0 };
      });
      return next;
    });
  }, []);

  const nextHalf = useCallback(() => {
    haptics.tapMedium();
    setIsRunning(false);
    stopPowerPlay();
    // Avancement live explicite : sert de nouvelle référence pour
    // `applyHalfSecondsIfMoreAdvanced`, sinon une restauration qui résout
    // après ce passage en 2ème MT pourrait comparer contre une ref restée à
    // { half: 1, ... } et laisser passer un instantané périmé.
    // Fin de période, dans le journal local seulement : sans elle, les rotations
    // s'arrêteraient à la dernière action de la 1re mi-temps.
    setMomentumEvents((prev) => [
      ...prev,
      {
        event_type: 'half_end',
        match_time_seconds: seconds,
        half: 1,
        players_on_field: playersOnField,
        created_at: new Date().toISOString(),
      },
    ]);
    halfSecondsProgressRef.current = { half: 2, seconds: 0 };
    setPenalties((prev) => carryPenalties(prev, seconds));
    setHalf(2);
    setSeconds(0);
    // Le règlement remet les fautes cumulées à zéro, mais le total du match
    // doit survivre à la sauvegarde.
    setPastFoulsUs((n) => n + foulsUs);
    setPastFoulsOpponent((n) => n + foulsOpponent);
    setFoulsUs(0);
    setFoulsOpponent(0);
    setTimeoutUs(false);
    setTimeoutOpponent(false);
    resetSequences();
  }, [seconds, playersOnField, foulsUs, foulsOpponent, resetSequences, stopPowerPlay]);

  // ── Sauvegarde ────────────────────────────────────────────────────────────

  const saveMatch = useCallback(async (): Promise<boolean> => {
    if (!matchId) return false;
    setSaving(true);
    try {
      await stopPowerPlay();
      const playerStats: Record<
        string,
        { goals: number; assists: number; yellow_cards: number; red_cards: number; time_played: number }
      > = {};
      Object.entries(playerStates).forEach(([id, st]) => {
        playerStats[id] = {
          goals: st.stats.goals ?? 0,
          assists: st.stats.assists ?? 0,
          yellow_cards: st.yellowCards,
          red_cards: st.redCards,
          time_played: st.totalTime,
        };
      });
      await updateMatch(matchId, {
        score_team: scoreUs,
        score_opponent: scoreOpponent,
        fouls_team: pastFoulsUs + foulsUs,
        fouls_opponent: pastFoulsOpponent + foulsOpponent,
        convoquedPlayerIds: convoquedIds,
        playerStats,
      });
      // Sans cela, la sauvegarde périodique réécrirait la copie effacée ici.
      setReadyMatchId(null);
      await clearRecorderState(matchId);
      return true;
    } catch (e) {
      Alert.alert('Erreur', e instanceof Error ? e.message : "Impossible d'enregistrer le match");
      return false;
    } finally {
      setSaving(false);
    }
  }, [
    matchId,
    scoreUs,
    scoreOpponent,
    foulsUs,
    foulsOpponent,
    pastFoulsUs,
    pastFoulsOpponent,
    playerStates,
    convoquedIds,
    stopPowerPlay,
  ]);

  const selectMatch = useCallback((id: string) => {
    setMatchId(id);
    setStep('record');
  }, []);

  return {
    // navigation
    step,
    matchId,
    selectMatch,
    onMatchFinished,
    // données
    matches,
    match,
    loading,
    saving,
    convoquedIds,
    convoquedPlayers,
    fieldPlayers,
    benchPlayers,
    expelledPlayers,
    activePenalties,
    playerStates,
    statRows,
    teamStats,
    plusMinusByPlayer,
    ratingDeltaByPlayer,
    ratingWeights,
    goalsByType,
    concededByType,
    outboxLength,
    momentumEvents,
    // chrono
    half,
    seconds,
    isRunning,
    toggleClock,
    startClock,
    clockForgotten,
    clockNeverStarted: seconds === 0,
    nextHalf,
    resetSequences,
    // score et fautes
    scoreUs,
    scoreOpponent,
    setScoreUs,
    setScoreOpponent,
    foulsUs,
    foulsOpponent,
    setFoulsUs,
    setFoulsOpponent,
    opponentShotsTotal,
    opponentShotsOnTarget,
    timeoutUs,
    setTimeoutUs,
    timeoutOpponent,
    setTimeoutOpponent,
    // actions
    playersOnField,
    currentMoment,
    recordEvent,
    undoEvent,
    undoLast,
    lastAction: history[0] ?? null,
    substitute,
    completeTeam,
    powerPlay,
    startPowerPlay,
    stopPowerPlay,
    saveMatch,
  };
}

export type MatchRecorder = ReturnType<typeof useMatchRecorder>;
