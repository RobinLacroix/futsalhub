'use client';

/**
 * Pôle Performance — disponibilité de l'effectif, infirmerie, signaux précoces.
 *
 * La question qu'un coach se pose le plus souvent dans la semaine n'est pas
 * tactique, c'est « qui est dispo samedi ». Aujourd'hui la réponse est éclatée
 * sur quatre supports : `players.status`, `player_events`, `pain_reports` et la
 * mémoire du kiné. Cette page est la réponse unique.
 *
 * ## Le point le plus important de l'écran
 *
 * `player_availability` ne contient QUE les états saisis : un joueur sans ligne
 * est disponible. La page croise donc systématiquement l'effectif complet avec
 * les états, via `resolveRoster`, et jamais l'inverse. Afficher les seules
 * lignes de la table annoncerait « 4 disponibles » sur un effectif de 18, ce qui
 * est faux et se voit tout de suite — ou pire, ne se voit pas.
 *
 * ## Orchestration seulement
 *
 * Les briques vivent dans `PerformanceDashboard`, l'édition dans `AvailabilityEditor`,
 * les signaux dans `PainSignalsPanel`. Chaque brique ouvre son détail dans une fenêtre.
 * Cette page choisit quoi afficher et ne parle jamais à Supabase directement.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  availabilityService,
  physicalTestsService,
  playersService,
  trainingLoadService,
  defaultLoadWindow,
} from '@/lib/services';
import { getClubPainReports } from '@/lib/services/painReportsService';
import { buildWeeklyLoads, type MatrixRow, type TrainingLoadRow, type WeeklyLoad } from '@/lib/trainingLoad';
import type { PhysicalTestResult, PhysicalTestSession, PhysicalTestType } from '@/lib/physicalTests';
import { useUserClub } from '../../hooks/useUserClub';
import { useActiveTeam } from '../../hooks/useActiveTeam';
import { useActiveSeasonContext } from '../../contexts/ActiveSeasonContext';
import {
  countByGroup,
  infirmary,
  PAIN_SIGNAL_DEFAULTS,
  recurrenceCount,
  resolveRoster,
  type AvailabilityRow,
  type PainSignalRow,
  type ResolvedPlayer,
} from '@/lib/availability';
import type { ClubPainReportGroup, Player } from '@/types';
import AvailabilityDetail from './components/AvailabilityDetail';
import AvailabilityEditor from './components/AvailabilityEditor';
import LoadPanel from './components/LoadPanel';
import LoadMatrixPanel from './components/LoadMatrixPanel';
import PainSignalsPanel from './components/PainSignalsPanel';
import PainReportsPanel from './components/PainReportsPanel';
import { PerformanceDashboard, type PerformanceDetail } from './components/PerformanceDashboard';
import TestOverviewPanel from './components/TestOverviewPanel';
import { T } from './theme';
import { DetailDialog } from '../../components/DetailDialog';
import { useTheme } from '../../contexts/ThemeContext';
import { useUrlTab } from '../../hooks/useUrlTab';

/** Charge : vue d'équipe (agrégée) ou d'un joueur (son RPE, pas une moyenne). */
type LoadScope = 'equipe' | 'joueur';

const DETAIL_TITLES: Record<PerformanceDetail, string> = {
  disponibilite: 'Disponibilité',
  charge: "Charge d'entraînement",
  douleurs: 'Signaux et douleurs',
  tests: 'Tests physiques',
};
const DETAIL_KEYS = Object.keys(DETAIL_TITLES) as PerformanceDetail[];

/** Ordre tactique, cf. `mobile/components/players/positions.ts` — même catalogue, pas de fichier partagé côté web. */
const POSITION_OPTIONS = ['Gardien', 'Meneur', 'Ailier', 'Pivot'] as const;

export default function PerformancePage() {
  const router = useRouter();
  const c = useTheme().theme.colors;
  const { club, loading: clubLoading } = useUserClub();
  const { activeTeamId, activeTeam } = useActiveTeam();
  const { activeSeason, clubSeason } = useActiveSeasonContext();

  const [players, setPlayers] = useState<Player[]>([]);
  const [rows, setRows] = useState<AvailabilityRow[]>([]);
  const [signals, setSignals] = useState<PainSignalRow[]>([]);
  const [reports, setReports] = useState<ClubPainReportGroup[]>([]);
  const [loadRows, setLoadRows] = useState<TrainingLoadRow[]>([]);
  const weeks = useMemo(() => buildWeeklyLoads(loadRows), [loadRows]);
  const [windowDays, setWindowDays] = useState<number>(PAIN_SIGNAL_DEFAULTS.windowDays);
  const [minReports, setMinReports] = useState<number>(PAIN_SIGNAL_DEFAULTS.minReports);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ResolvedPlayer | null>(null);
  const [detail, setDetail] = useUrlTab<PerformanceDetail | ''>('detail', DETAIL_KEYS, '', { history: true });

  // Filtre par poste : demandé par le préparateur physique pour sortir les
  // gardiens (poste à part) de la moyenne RPE/tests. Vide = tous les postes.
  // S'applique à « Charge » et « Tests » uniquement — sans objet en Disponibilité.
  // Remis à zéro à la fermeture du détail : le tableau de bord montre toujours toute l'équipe.
  const [positionFilter, setPositionFilter] = useState<string[]>([]);

  // Charge : équipe (agrégée, `weeks`/`sessions` ci-dessus) ou un joueur — même
  // moteur de calcul (`buildWeeklyLoads`), deux sources de données (voir
  // `lib/trainingLoad.ts`, TrainingLoadRow).
  const [loadScope, setLoadScope] = useState<LoadScope>('equipe');
  const [loadPlayerId, setLoadPlayerId] = useState<string>('');
  const [playerWeeks, setPlayerWeeks] = useState<WeeklyLoad[]>([]);
  const [loadingPlayerLoad, setLoadingPlayerLoad] = useState(false);
  const [matrixRows, setMatrixRows] = useState<MatrixRow[]>([]);
  // Récidive : nombre d'épisodes passés sur la même zone/côté, par joueur en infirmerie.
  const [recurrence, setRecurrence] = useState<Record<string, number>>({});

  // Tests physiques : catalogue + campagnes + résultats retenus de la saison
  // affichée. `TestOverviewPanel` fait tout l'assemblage, cette page ne fait
  // que charger les trois briques brutes.
  const [testTypes, setTestTypes] = useState<PhysicalTestType[]>([]);
  const [testSessions, setTestSessions] = useState<PhysicalTestSession[]>([]);
  const [testResults, setTestResults] = useState<PhysicalTestResult[]>([]);

  // Fermeture du détail, bouton Retour du navigateur compris : les réglages de lecture repartent à zéro.
  useEffect(() => {
    if (detail) return;
    setEditing(null);
    setLoadScope('equipe');
    setPositionFilter((prev) => (prev.length > 0 ? [] : prev));
  }, [detail]);

  const loadAvailability = useCallback(async () => {
    if (!club) return;
    const [roster, current] = await Promise.all([
      activeTeamId ? playersService.getPlayersByTeam(activeTeamId) : Promise.resolve([]),
      availabilityService.getClubAvailability(club.id, activeTeamId || null),
    ]);
    setPlayers(roster);
    setRows(current);
  }, [club, activeTeamId]);

  useEffect(() => {
    if (clubLoading) return;
    if (!club) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        await loadAvailability();
        if (cancelled) return;
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Chargement impossible.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clubLoading, club, loadAvailability]);

  // La charge est chargée à part : elle ne dépend ni de l'effectif ni du seuil
  // des signaux, et une fenêtre de 12 semaines n'a pas à être relue à chaque
  // changement de statut.
  useEffect(() => {
    if (!club) return;
    let cancelled = false;
    // Pas `window` comme nom : il masquerait l'objet global dans cette portée.
    const range = defaultLoadWindow(12);
    trainingLoadService
      .getTrainingLoad(club.id, {
        teamId: activeTeamId || null,
        from: range.from,
        to: range.to,
        positions: positionFilter.length ? positionFilter : null,
      })
      .then((rows) => {
        if (cancelled) return;
        setLoadRows(rows);
      })
      .catch(() => {
        if (!cancelled) setLoadRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [club, activeTeamId, positionFilter]);

  // Matrice par joueur : exige une équipe (la RPC scope sur l'effectif d'une
  // équipe précise, pas sur le club entier). Pas de RPC tant qu'aucune équipe
  // n'est active.
  useEffect(() => {
    if (!club || !activeTeamId) {
      setMatrixRows([]);
      return;
    }
    let cancelled = false;
    trainingLoadService
      // 30 : le tableau de bord remonte aux derniers rendez-vous qui ont des réponses. Le détail garde les 5 derniers.
      .getTeamTrainingLoadMatrix(club.id, activeTeamId, 30)
      .then((rows) => {
        if (!cancelled) setMatrixRows(rows);
      })
      .catch(() => {
        if (!cancelled) setMatrixRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [club, activeTeamId]);

  // Tests physiques : catalogue puis campagnes de la saison affichée puis
  // leurs résultats retenus — trois allers-retours séquentiels parce que le
  // deuxième et le troisième dépendent du premier, jamais en parallèle à
  // l'aveugle.
  useEffect(() => {
    if (!club) {
      setTestTypes([]);
      setTestSessions([]);
      setTestResults([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const types = await physicalTestsService.getTestTypes(club.id);
        const sessions = await physicalTestsService.getSessions(club.id, {
          teamId: activeTeamId || null,
          season: activeSeason,
        });
        const results = await physicalTestsService.getSquadRetainedResults(
          sessions.map((s) => s.id),
          types.map((t) => t.id),
        );
        if (cancelled) return;
        setTestTypes(types);
        setTestSessions(sessions);
        setTestResults(results);
      } catch {
        if (!cancelled) {
          setTestTypes([]);
          setTestSessions([]);
          setTestResults([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [club, activeTeamId, activeSeason]);

  // Charge individuelle : ne se charge que si l'onglet Joueur est actif et
  // qu'un joueur est choisi — pas de RPC à chaque ouverture de la page.
  useEffect(() => {
    if (loadScope !== 'joueur' || !loadPlayerId) return;
    let cancelled = false;
    setLoadingPlayerLoad(true);
    const range = defaultLoadWindow(12);
    trainingLoadService
      .getPlayerTrainingLoad(loadPlayerId, { from: range.from, to: range.to })
      .then((rows) => {
        if (cancelled) return;
        setPlayerWeeks(buildWeeklyLoads(rows));
      })
      .catch(() => {
        if (!cancelled) setPlayerWeeks([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlayerLoad(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadScope, loadPlayerId]);

  // Les signaux se rechargent seuls quand le seuil change : c'est un réglage de
  // lecture, il ne doit pas obliger à recharger l'effectif.
  useEffect(() => {
    if (!club) return;
    let cancelled = false;
    availabilityService
      .getPainSignals(club.id, windowDays, minReports, activeTeamId || null)
      .then((data) => {
        if (!cancelled) setSignals(data);
      })
      .catch(() => {
        if (!cancelled) setSignals([]);
      });
    return () => {
      cancelled = true;
    };
  }, [club, windowDays, minReports, activeTeamId]);

  // Les déclarations brutes se rechargent avec le club et l'équipe active,
  // comme l'effectif — mais pas avec le seuil des signaux : ce n'est pas un
  // réglage de lecture ici, on veut le fil complet des soumissions récentes.
  useEffect(() => {
    if (!club) return;
    let cancelled = false;
    getClubPainReports(club.id, activeTeamId || null)
      .then((data) => {
        if (!cancelled) setReports(data);
      })
      .catch(() => {
        if (!cancelled) setReports([]);
      });
    return () => {
      cancelled = true;
    };
  }, [club, activeTeamId]);

  const resolved = useMemo(
    () =>
      resolveRoster(
        players.map((p) => ({
          id: p.id,
          first_name: p.first_name,
          last_name: p.last_name,
          number: p.number ?? null,
          team_id: p.team_id ?? null,
        })),
        rows,
      ),
    [players, rows],
  );

  const outList = useMemo(() => infirmary(resolved), [resolved]);

  // Récidive : un épisode isolé n'a rien à signaler, un 2e sur la même zone en
  // a. Une RPC par joueur en infirmerie avec zone renseignée — l'infirmerie
  // compte des unités, jamais des dizaines, l'appel N+1 est sans conséquence.
  useEffect(() => {
    const withZone = outList.filter((entry) => entry.row?.zone);
    if (withZone.length === 0) {
      setRecurrence({});
      return;
    }
    let cancelled = false;
    const from = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    Promise.all(
      withZone.map((entry) =>
        availabilityService
          .getPlayerAvailabilityHistory(entry.player.id, from)
          .then(
            (history) =>
              [entry.player.id, recurrenceCount(history, entry.row!.zone!, entry.row!.side ?? 'C')] as const,
          )
          .catch(() => [entry.player.id, 0] as const),
      ),
    ).then((pairs) => {
      if (!cancelled) setRecurrence(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [outList]);

  const groupCounts = useMemo(() => countByGroup(resolved), [resolved]);

  // Joueurs retenus par le filtre de poste. `null` = aucun filtre actif (tous
  // les joueurs), distinct d'un Set vide (aucun joueur, poste sans effectif).
  const filteredPlayerIds = useMemo(() => {
    if (positionFilter.length === 0) return null;
    return new Set(players.filter((p) => positionFilter.includes(p.position)).map((p) => p.id));
  }, [players, positionFilter]);

  // Matrice de charge : `LoadMatrixPanel` recalcule sa propre moyenne équipe à
  // partir des lignes reçues, donc filtrer l'entrée suffit — aucun changement
  // dans le composant.
  const filteredMatrixRows = useMemo(() => {
    const dates = new Map(matrixRows.map((r) => [r.training_id, r.session_date]));
    const latest = new Set(Array.from(dates).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 5).map(([id]) => id));
    return matrixRows.filter((r) => latest.has(r.training_id) && (!filteredPlayerIds || filteredPlayerIds.has(r.player_id)));
  }, [matrixRows, filteredPlayerIds]);

  // Tests physiques : `TestOverviewPanel` construit sa moyenne équipe à partir
  // de `results` (pas de `players`), donc les deux doivent être filtrés pour
  // rester cohérents — lignes affichées ET moyenne du pied de tableau.
  const filteredTestResults = useMemo(
    () => (filteredPlayerIds ? testResults.filter((r) => filteredPlayerIds.has(r.player_id)) : testResults),
    [testResults, filteredPlayerIds],
  );
  const filteredTestPlayers = useMemo(
    () => (filteredPlayerIds ? players.filter((p) => filteredPlayerIds.has(p.id)) : players),
    [players, filteredPlayerIds],
  );

  if (clubLoading || loading) {
    return (
      <div className="flex items-center gap-2 p-6" style={{ color: T.textMuted }}>
        <Loader2 className="h-4 w-4 animate-spin" />
        Chargement…
      </div>
    );
  }

  if (!club) {
    return (
      <div className="p-6" style={{ color: T.textMuted }}>
        Aucun club rattaché à votre compte.
      </div>
    );
  }

  const subtitle = activeTeam ? `${activeTeam.name}, ${players.length} joueur${players.length > 1 ? 's' : ''}` : `${club.name}, toutes équipes`;

  const positionChips = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium" style={{ color: T.textMuted }}>
        Postes
      </span>
      {POSITION_OPTIONS.map((position) => {
        const active = positionFilter.includes(position);
        return (
          <button
            key={position}
            type="button"
            onClick={() =>
              setPositionFilter((prev) =>
                prev.includes(position) ? prev.filter((p) => p !== position) : [...prev, position],
              )
            }
            aria-pressed={active}
            className="rounded-full border px-3 py-1 text-sm font-medium"
            style={{
              borderColor: active ? T.accent : T.border,
              backgroundColor: active ? T.accent : 'transparent',
              color: active ? '#fff' : T.text,
            }}
          >
            {position}
          </button>
        );
      })}
      {positionFilter.length > 0 && (
        <button
          type="button"
          onClick={() => setPositionFilter([])}
          className="text-xs font-medium underline"
          style={{ color: T.textMuted }}
        >
          Réinitialiser
        </button>
      )}
    </div>
  );

  // La fenêtre native passe au-dessus de tout : l'éditeur doit être dedans pour rester visible.
  const editor = editing && (
    <AvailabilityEditor
      player={editing.player}
      current={editing.row}
      onClose={() => setEditing(null)}
      onSaved={async () => {
        setEditing(null);
        try {
          await loadAvailability();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Rechargement impossible.');
        }
      }}
    />
  );

  return (
    <div>
      {error && (
        <div className="mb-2 rounded-xl px-4 py-3 text-sm" style={{ background: c.negative.subtle, color: c.negative.default }}>
          {error}
        </div>
      )}
      {!activeTeamId && (
        <p className="mb-2 text-sm" style={{ color: T.textMuted }}>
          Choisis une équipe pour voir la disponibilité de son effectif. Sans équipe active, seuls les états déjà saisis s&apos;affichent.
        </p>
      )}

      <PerformanceDashboard
        subtitle={subtitle}
        hasTeam={!!activeTeamId}
        groupCounts={groupCounts}
        outList={outList}
        signals={signals}
        windowDays={windowDays}
        reports={reports}
        loadRows={loadRows}
        matrixRows={matrixRows}
        players={players}
        testTypes={testTypes}
        testSessions={testSessions}
        testResults={testResults}
        onOpen={setDetail}
      />

      {detail && (
        <DetailDialog
          title={DETAIL_TITLES[detail]}
          colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }}
          onClose={() => setDetail('')}
        >
          {detail === 'disponibilite' && (
            <AvailabilityDetail
              resolved={resolved}
              outList={outList}
              recorded={rows.length}
              recurrence={recurrence}
              onEdit={setEditing}
              onShowLoad={(playerId) => {
                setLoadScope('joueur');
                setLoadPlayerId(playerId);
                setDetail('charge');
              }}
            />
          )}

          {detail === 'douleurs' && (
            <div className="grid gap-4">
              <PainSignalsPanel
                signals={signals}
                windowDays={windowDays}
                minReports={minReports}
                onWindowChange={setWindowDays}
                onMinReportsChange={setMinReports}
              />
              <PainReportsPanel reports={reports} />
            </div>
          )}

          {detail === 'charge' && (
            <>
              {loadScope === 'equipe' && positionChips}
              {/* ── Équipe / joueur ─────────────────────────────────────────── */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-md border" style={{ borderColor: T.border }}>
                  {(['equipe', 'joueur'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setLoadScope(scope)}
                      aria-pressed={loadScope === scope}
                      className="px-3 py-1.5 text-sm font-medium"
                      style={{
                        backgroundColor: loadScope === scope ? T.accent : 'transparent',
                        color: loadScope === scope ? '#fff' : T.text,
                      }}
                    >
                      {scope === 'equipe' ? 'Équipe' : 'Joueur'}
                    </button>
                  ))}
                </div>
                {loadScope === 'joueur' && (
                  <select
                    value={loadPlayerId}
                    onChange={(e) => setLoadPlayerId(e.target.value)}
                    aria-label="Choisir un joueur"
                    className="rounded-md border px-2 py-1.5 text-sm"
                    style={{ borderColor: T.border, color: T.text }}
                  >
                    <option value="">Choisir un joueur…</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.first_name} {p.last_name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {loadScope === 'equipe' ? (
                <>
                  <div className="mb-4">
                    <LoadPanel weeks={weeks} />
                  </div>
                  <LoadMatrixPanel
                    rows={filteredMatrixRows}
                    onSelectPlayer={(playerId) => {
                      setLoadScope('joueur');
                      setLoadPlayerId(playerId);
                    }}
                  />
                </>
              ) : !loadPlayerId ? (
                <p className="py-6 text-center text-sm" style={{ color: T.textMuted }}>
                  Choisis un joueur pour voir sa charge individuelle.
                </p>
              ) : loadingPlayerLoad ? (
                <div className="flex items-center gap-2 py-6 text-sm" style={{ color: T.textMuted }}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Chargement…
                </div>
              ) : (
                <>
                  <LoadPanel weeks={playerWeeks} />
                </>
              )}
            </>
          )}

          {detail === 'tests' && (
            <>
              {positionChips}
              <TestOverviewPanel
                clubId={club.id}
                teamId={activeTeamId || null}
                clubSeason={clubSeason}
                types={testTypes}
                sessions={testSessions}
                results={filteredTestResults}
                players={filteredTestPlayers.map((p) => ({
                  id: p.id,
                  first_name: p.first_name,
                  last_name: p.last_name,
                  number: p.number ?? null,
                }))}
                onCreated={(session) => {
                  setTestSessions((prev) => [session, ...prev]);
                  router.push(`/webapp/manager/tests/${session.id}`);
                }}
                onOpenSession={(sessionId) => router.push(`/webapp/manager/tests/${sessionId}`)}
              />
            </>
          )}

          {editor}
        </DetailDialog>
      )}
    </div>
  );
}
