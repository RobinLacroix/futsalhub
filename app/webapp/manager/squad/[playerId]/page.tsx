'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { PlayerBackLink } from '../../../components/PlayerLink';
import { PlayerSwitcher, usePlayerSwitch, type PlayerSwitch } from '../../../components/PlayerSwitcher';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  User,
  Activity,
  Footprints,
  Trophy,
  Check,
  X,
  AlertTriangle,
  MessageSquare,
  Stethoscope,
  Ban,
  Plus,
  Trash2,
  Clock,
  Link2,
  Copy,
  Users,
  UserPlus,
  UserMinus,
  BarChart2,
  Lock,
} from 'lucide-react';
import { useActiveTeam } from '../../../hooks/useActiveTeam';
import { useActiveSeasonContext } from '../../../contexts/ActiveSeasonContext';
import { useUserClub } from '../../../hooks/useUserClub';
import { playersService } from '@/lib/services/playersService';
import type { PerformanceData } from '@/lib/performanceProfile';
import { matchesService } from '@/lib/services/matchesService';
import { matchRatingsService } from '@/lib/services/matchRatingsService';
import { trainingsService } from '@/lib/services/trainingsService';
import { playerEventsService } from '@/lib/services/playerEventsService';
import { getPlayerTrainingFeedback, type PlayerTrainingFeedbackRow } from '@/lib/services/trainingFeedbackService';
import { createPlayerLinkCode } from '@/lib/services/playerConvocationsService';
import { getPlayerPainReports } from '@/lib/services/painReportsService';
import { teamsService } from '@/lib/services/teamsService';
import { INTENSITY_COLORS, INTENSITY_LABELS, zoneLabel } from '@/lib/painMap';
import { strongFootLabel } from '@/lib/playerVocabulary';
import type { Player, PlayerEvent, PlayerEventType, PainReportGroup, Team } from '@/types';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import PlayerPerformanceProfile from '../../../components/PlayerPerformanceProfile';
import { PlayerTestsPanel } from '../../../player/profile/PlayerTestsPanel';
import { useTheme } from '../../../contexts/ThemeContext';
import { getPlayerMatchStats } from '@/lib/services/playerMatchStatsService';
import { DetailDialog } from '../../../components/DetailDialog';
import { MatchTable, PlayerDashboard, type DetailKey, type MatchesState } from './PlayerDashboard';
import { PROFILE_COLORS, SESSION_COLORS, T, ratingColor, type TrainingSessionStatus } from './playerTheme';

// ─── Helpers ────────────────────────────────────────────────────────────────

function calcAge(birthDate: string): number {
  const today = new Date();
  const birth = new Date(birthDate);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function isGoalkeeper(position?: string): boolean {
  return (position ?? '').toLowerCase().startsWith('gardien');
}

type CalendarSession = { date: string; status: TrainingSessionStatus; isOtherTeam: boolean; isConvoked: boolean; teamName: string | null };

function groupByMonth(sessions: CalendarSession[]) {
  const map = new Map<string, CalendarSession[]>();
  for (const s of sessions) {
    const key = new Date(s.date).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  return Array.from(map.entries()).map(([month, items]) => ({ month, items }));
}

type MatchTypeFilter = 'all' | 'Championnat' | 'Coupe' | 'Amical';

const MATCH_TYPE_TABS: { value: MatchTypeFilter; label: string }[] = [
  { value: 'all',          label: 'Tous' },
  { value: 'Championnat',  label: 'Championnat' },
  { value: 'Coupe',        label: 'Coupe' },
  { value: 'Amical',       label: 'Amical' },
];

/** Filtre de compétition, gardé dans l'adresse pour suivre d'un joueur à l'autre. */
function useMatchTypeFilter() {
  const value = useSearchParams().get('competition');
  const filter = MATCH_TYPE_TABS.find(tab => tab.value === value)?.value ?? 'all';
  const setFilter = (next: MatchTypeFilter) => {
    const url = new URL(window.location.href);
    if (next === 'all') url.searchParams.delete('competition');
    else url.searchParams.set('competition', next);
    window.history.replaceState(null, '', url);
  };
  return [filter, setFilter] as const;
}

/** Bandeau de la fiche. Affiché dès le chargement quand on passe d'un joueur à l'autre. */
function PlayerBand({ badge, lastName, firstName, playerSwitch, meta, children }: {
  badge?: ReactNode;
  lastName: string;
  firstName: string;
  playerSwitch: PlayerSwitch | null;
  /** Ligne sous le nom : poste, âge, pied. */
  meta?: ReactNode;
  /** À droite : chiffres clés et filtre. */
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl mb-2.5 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3 lg:min-h-[88px]" style={{ background: '#1B2F52' }}>
      <div
        className="w-14 h-14 shrink-0 rounded-full flex items-center justify-center text-xl font-black border-[3px] text-white"
        style={{ borderColor: 'rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.08)' }}
      >
        {badge}
      </div>
      {playerSwitch && <PlayerSwitcher {...playerSwitch} />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xl font-black text-white tracking-wide leading-tight">
          {lastName.toUpperCase()}
          <span className="ml-2 text-base font-medium" style={{ color: 'rgba(255,255,255,0.65)' }}>{firstName}</span>
        </p>
        {meta}
      </div>
      {children}
    </div>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

/** `key` : changer de joueur repart d'une fiche vierge, sans donnée du précédent. */
export default function PlayerProfilePage() {
  const { playerId } = useParams<{ playerId: string }>();
  return <PlayerProfile key={playerId} playerId={playerId} />;
}

function PlayerProfile({ playerId }: { playerId: string }) {
  const { activeTeam, canEditActiveTeam } = useActiveTeam();
  const { theme } = useTheme();
  const { activeSeason } = useActiveSeasonContext();
  const { club } = useUserClub();
  const playerSwitch = usePlayerSwitch(playerId, activeTeam?.id);

  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clubTeams, setClubTeams] = useState<Team[]>([]);
  const [playerTeamIds, setPlayerTeamIds] = useState<string[]>([]);
  const [loadingPlayerTeams, setLoadingPlayerTeams] = useState(false);
  const [teamActionError, setTeamActionError] = useState<string | null>(null);
  const [teamActionLoading, setTeamActionLoading] = useState(false);
  const [associateTeamId, setAssociateTeamId] = useState<string>('');

  // All training sessions (ascending date) for the full-year calendar
  const [allSessions, setAllSessions] = useState<CalendarSession[]>([]);
  const [events, setEvents] = useState<PlayerEvent[]>([]);
  const [painReports, setPainReports] = useState<PainReportGroup[]>([]);
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventFormType, setEventFormType] = useState<PlayerEventType>('interview');
  const [eventForm, setEventForm] = useState({
    event_date: format(new Date(), 'yyyy-MM-dd'),
    report: '',
    injury_type: '',
    unavailability_days: '',
    matches_suspended: ''
  });
  const [savingEvent, setSavingEvent] = useState(false);

  const [stats, setStats] = useState<{
    matches_played: number;
    goals: number;
    assists: number;
    training_attendance: number;
    attendance_percentage: number;
    victories: number;
    draws: number;
    defeats: number;
    mvp_count: number;
  } | null>(null);

  const [feedbackHistory, setFeedbackHistory] = useState<PlayerTrainingFeedbackRow[]>([]);
  const [feedbackMetric, setFeedbackMetric] = useState<'auto_evaluation' | 'rpe' | 'physical_form' | 'pleasure'>('auto_evaluation');
  const [matchTypeFilter, setMatchTypeFilter] = useMatchTypeFilter();

  const [radarData, setRadarData] = useState<PerformanceData | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);

  // Courbe d'évolution de la note data (Volet B) sur les matchs de la saison/filtre.
  const [ratingSeries, setRatingSeries] = useState<{ matchId: string; date: string; rating: number }[]>([]);
  const ratingAvg = ratingSeries.length > 0
    ? ratingSeries.reduce((s, r) => s + r.rating, 0) / ratingSeries.length
    : null;

  // Note staff (Volet C), staff-only : superposée au graphe Auto-évaluation via
  // match_id (pas de courbe séparée). Clé = match_id.
  const [coachNoteByMatch, setCoachNoteByMatch] = useState<Record<string, number>>({});

  const [matches, setMatches] = useState<MatchesState>(null);
  /** Section ouverte dans le panneau de détail. */
  const [detail, setDetail] = useState<DetailKey | null>(null);

  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkCodeLoading, setLinkCodeLoading] = useState(false);
  const [linkCodeError, setLinkCodeError] = useState<string | null>(null);
  const [linkCodeCopied, setLinkCodeCopied] = useState(false);
  const [unlinkLoading, setUnlinkLoading] = useState(false);

  // ── Initial data load ────────────────────────────────────────────────────
  useEffect(() => {
    const loadData = async () => {
      if (!playerId || !activeTeam) {
        if (!activeTeam) setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const playerData = await playersService.getPlayerById(playerId);

        if (!playerData) {
          setError('Joueur introuvable');
          setLoading(false);
          return;
        }

        setPlayer(playerData);

        const [trainingsData, eventsData] = await Promise.all([
          trainingsService.getPlayerTrainingCalendar(playerId, activeSeason).catch((e) => {
            console.error('Calendrier de présence indisponible:', e);
            return [];
          }),
          playerEventsService.getByPlayerId(playerId)
        ]);

        setEvents(eventsData);

        setAllSessions(
          trainingsData.map(t => ({ date: t.date, status: t.status as TrainingSessionStatus, isOtherTeam: t.isOtherTeam, isConvoked: t.isConvoked, teamName: t.teamName }))
        );

        try {
          const feedback = await getPlayerTrainingFeedback(playerId);
          setFeedbackHistory(feedback);
        } catch {
          setFeedbackHistory([]);
        }

        try {
          setPainReports(await getPlayerPainReports(playerId));
        } catch {
          setPainReports([]);
        }
      } catch (err) {
        console.error('Erreur chargement profil joueur:', err);
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [playerId, activeTeam, activeSeason]);

  // ── Reload match stats when filter changes ───────────────────────────────
  useEffect(() => {
    const loadMatchStats = async () => {
      if (!playerId || !activeTeam) return;
      try {
        const playerStats = await playersService.getPlayerStats(playerId, activeTeam.id, matchTypeFilter, activeSeason);
        setStats(playerStats);
      } catch {
        // keep previous stats on transient error
      }
    };
    loadMatchStats();
  }, [playerId, activeTeam, matchTypeFilter, activeSeason]);

  // ── Reload radar/real stats when filter changes ──────────────────────────
  useEffect(() => {
    const loadRadar = async () => {
      if (!playerId || !activeTeam) return;
      setRadarLoading(true);
      try {
        const result = await playersService.getPlayerRadarStats(playerId, activeTeam.id, matchTypeFilter, activeSeason);
        setRadarData(result);
      } catch {
        setRadarData(null);
      } finally {
        setRadarLoading(false);
      }
    };
    loadRadar();
  }, [playerId, activeTeam, matchTypeFilter, activeSeason]);

  // ── Match par match ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!activeTeam) return;
    let cancelled = false;
    setMatches(null);
    getPlayerMatchStats(playerId, activeTeam.id, matchTypeFilter, activeSeason)
      .then(rows => { if (!cancelled) setMatches(rows); })
      .catch(() => { if (!cancelled) setMatches('error'); });
    return () => { cancelled = true; };
  }, [playerId, activeTeam, matchTypeFilter, activeSeason]);

  // ── Courbe note data (Volet B) ────────────────────────────────────────────
  useEffect(() => {
    const loadRatingSeries = async () => {
      if (!playerId || !activeTeam) { setRatingSeries([]); return; }
      try {
        const teamMatches = await matchesService.getMatchesByTeam(activeTeam.id, activeSeason);
        const scoped = matchTypeFilter === 'all'
          ? teamMatches
          : teamMatches.filter(m => m.competition === matchTypeFilter);
        const ids = scoped.map(m => m.id);
        const rows = await matchRatingsService.getRatingsForMatches(ids);
        const series = rows
          .filter(r => r.player_id === playerId)
          .sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime())
          .map(r => ({ matchId: r.match_id, date: r.match_date, rating: r.rating }));
        setRatingSeries(series);
      } catch {
        setRatingSeries([]);
      }
    };
    loadRatingSeries();
  }, [playerId, activeTeam, activeSeason, matchTypeFilter]);

  // ── Note staff (Volet C), staff-only : map match_id → note ────────────────
  useEffect(() => {
    const loadCoachNotes = async () => {
      if (!playerId || !activeTeam) { setCoachNoteByMatch({}); return; }
      try {
        const teamMatches = await matchesService.getMatchesByTeam(activeTeam.id, activeSeason);
        const scoped = matchTypeFilter === 'all'
          ? teamMatches
          : teamMatches.filter(m => m.competition === matchTypeFilter);
        const rows = await matchRatingsService.getCoachNotesForMatches(scoped.map(m => m.id));
        const map: Record<string, number> = {};
        rows.filter(r => r.player_id === playerId).forEach(r => { map[r.match_id] = r.note; });
        setCoachNoteByMatch(map);
      } catch {
        setCoachNoteByMatch({});
      }
    };
    loadCoachNotes();
  }, [playerId, activeTeam, activeSeason, matchTypeFilter]);

  // ── Club teams ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!club?.id) { setClubTeams([]); return; }
    (async () => {
      setClubTeams(await teamsService.getTeamsByClub(club.id));
    })();
  }, [club?.id]);

  // ── Player teams ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!playerId) { setPlayerTeamIds([]); setLoadingPlayerTeams(false); return; }
    setLoadingPlayerTeams(true);
    playersService.getPlayerTeamIds(playerId)
      .then(setPlayerTeamIds)
      .catch(() => setPlayerTeamIds([]))
      .finally(() => setLoadingPlayerTeams(false));
  }, [playerId]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleAddPlayerToTeam = async (teamId: string) => {
    if (!playerId || !teamId) return;
    setTeamActionError(null);
    setTeamActionLoading(true);
    try {
      await playersService.addPlayerToTeam(playerId, teamId);
      setPlayerTeamIds(prev => [...prev, teamId]);
      setAssociateTeamId('');
    } catch (err) {
      setTeamActionError(err instanceof Error ? err.message : "Erreur lors de l'association");
    } finally {
      setTeamActionLoading(false);
    }
  };

  const handleRemovePlayerFromTeam = async (teamId: string) => {
    if (!playerId || !teamId) return;
    setTeamActionError(null);
    setTeamActionLoading(true);
    try {
      await playersService.removePlayerFromTeam(playerId, teamId);
      setPlayerTeamIds(prev => prev.filter(id => id !== teamId));
    } catch (err) {
      setTeamActionError(err instanceof Error ? err.message : 'Erreur lors de la dissociation');
    } finally {
      setTeamActionLoading(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerId) return;
    setSavingEvent(true);
    try {
      const newEvent = await playerEventsService.create({
        player_id: playerId,
        event_type: eventFormType,
        event_date: eventForm.event_date,
        report: eventFormType === 'interview' ? eventForm.report || null : null,
        injury_type: eventFormType === 'injury' ? eventForm.injury_type || null : null,
        unavailability_days: eventFormType === 'injury' && eventForm.unavailability_days ? parseInt(eventForm.unavailability_days, 10) : null,
        matches_suspended: eventFormType === 'suspension' && eventForm.matches_suspended ? parseInt(eventForm.matches_suspended, 10) : null,
      });
      setEvents(prev => [newEvent, ...prev]);
      setShowEventForm(false);
      setEventForm({ event_date: format(new Date(), 'yyyy-MM-dd'), report: '', injury_type: '', unavailability_days: '', matches_suspended: '' });
    } catch (err) {
      console.error('Erreur création événement:', err);
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await playerEventsService.delete(id);
      setEvents(prev => prev.filter(e => e.id !== id));
    } catch (err) {
      console.error('Erreur suppression événement:', err);
    }
  };

  // ── Guards ────────────────────────────────────────────────────────────────

  if (loading) {
    const spinner = (
      <div className="p-8 flex items-center justify-center min-h-[400px]" style={{ background: T.pageBg }}>
        <div className="animate-spin rounded-full h-12 w-12 border-b-2" style={{ borderColor: T.accent }} />
      </div>
    );
    if (!playerSwitch) return spinner;
    // Le bandeau reste en place : on enchaîne les joueurs sans attendre les données.
    return (
      <div className="p-0 w-full" style={{ background: T.pageBg }}>
        <PlayerBackLink className="inline-flex items-center gap-2 mb-2 text-sm font-medium" style={{ color: T.accent }} />
        <PlayerBand
          lastName={playerSwitch.current.last_name}
          firstName={playerSwitch.current.first_name}
          playerSwitch={playerSwitch}
        />
        {spinner}
      </div>
    );
  }

  if (!activeTeam) {
    return (
      <div className="p-8" style={{ background: T.pageBg }}>
        <PlayerBackLink className="inline-flex items-center gap-2 mb-4" style={{ color: T.accent }} />
        <div className="rounded-lg p-6 text-center" style={{ background: '#FFFBEB', border: '1px solid #FDE68A' }}>
          <p className="font-medium" style={{ color: '#92400E' }}>Veuillez sélectionner une équipe pour voir le profil du joueur.</p>
        </div>
      </div>
    );
  }

  if (error || !player) {
    return (
      <div className="p-8" style={{ background: T.pageBg }}>
        <PlayerBackLink className="inline-flex items-center gap-2 mb-4" style={{ color: T.accent }} />
        <div className="rounded-lg p-6 text-center" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
          <p className="font-medium" style={{ color: '#991B1B' }}>{error || 'Joueur introuvable'}</p>
        </div>
      </div>
    );
  }

  // ── Derived data ──────────────────────────────────────────────────────────

  const initials = `${player.first_name?.[0] || ''}${player.last_name?.[0] || ''}`.toUpperCase();
  const isGK = isGoalkeeper(player.position);
  const hasRealStats = radarData !== null && radarData.matchCount > 0;

  // Attendance from allSessions
  // Assiduité = séances passées où le joueur est convoqué, toutes équipes confondues.
  const countedSessions = allSessions.filter(s => s.isConvoked && new Date(s.date).getTime() < Date.now());
  const totalSessions = countedSessions.length;
  const recordedCount = totalSessions;
  const presentCount  = countedSessions.filter(s => s.status === 'present').length;
  const lateCount     = countedSessions.filter(s => s.status === 'late').length;
  const absentCount   = countedSessions.filter(s => s.status === 'absent').length;
  const injuredCount  = countedSessions.filter(s => s.status === 'injured').length;
  const attendedCount = presentCount + lateCount;
  const attPct        = recordedCount > 0 ? Math.round((attendedCount / recordedCount) * 100) : 0;
  const monthGroups   = groupByMonth(allSessions);

  // Match VND bar
  const totalMatches = stats ? stats.victories + stats.draws + stats.defeats : 0;

  const ratingByMatch = new Map(ratingSeries.map(r => [r.matchId, r.rating] as const));
  const winPct = totalMatches > 0 ? Math.round((stats!.victories / totalMatches) * 100) : null;
  const shows = (...keys: DetailKey[]) => detail !== null && keys.includes(detail);

  // Sections complètes : seule celle de la brique ouverte est montée, dans le panneau.
  const sections = (
    <div className="flex flex-col gap-5">
      {shows('performance') && (
        <>
      {/* ── Stats hero bar ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: 'Matchs joués', value: stats?.matches_played ?? '—', color: T.text },
          { label: 'Buts',         value: stats?.goals          ?? '—', color: '#d97706' },
          { label: 'Passes déc.',  value: stats?.assists         ?? '—', color: '#0d9488' },
          { label: 'MVP',          value: stats?.mvp_count       ?? '—', color: '#f59e0b' },
          { label: 'Victoires',    value: stats?.victories       ?? '—', color: '#16a34a' },
          { label: 'Nuls',         value: stats?.draws           ?? '—', color: '#64748b' },
          { label: 'Défaites',     value: stats?.defeats         ?? '—', color: '#dc2626' },
        ].map(kpi => (
          <div
            key={kpi.label}
            className="rounded-xl p-4 text-center"
            style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}
          >
            <p className="text-3xl font-black leading-none mb-1" style={{ color: kpi.color }}>{kpi.value}</p>
            <p className="text-xs font-medium" style={{ color: T.textMuted }}>{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* VND progress bar */}
      {totalMatches > 0 && (
        <div className="mb-4 rounded-xl overflow-hidden" style={{ background: T.cardBg, border: `1px solid ${T.border}` }}>
          <div className="flex h-8 rounded-xl overflow-hidden">
            {(stats?.victories ?? 0) > 0 && (
              <div
                className="flex items-center justify-center text-white text-xs font-bold"
                style={{ flex: stats!.victories, background: '#16a34a' }}
              >
                {stats!.victories}V
              </div>
            )}
            {(stats?.draws ?? 0) > 0 && (
              <div
                className="flex items-center justify-center text-white text-xs font-bold"
                style={{ flex: stats!.draws, background: '#94a3b8' }}
              >
                {stats!.draws}N
              </div>
            )}
            {(stats?.defeats ?? 0) > 0 && (
              <div
                className="flex items-center justify-center text-white text-xs font-bold"
                style={{ flex: stats!.defeats, background: '#dc2626' }}
              >
                {stats!.defeats}D
              </div>
            )}
          </div>
          <p className="text-xs text-center py-1.5" style={{ color: T.textMuted }}>
            {totalMatches > 0 ? `${Math.round((stats!.victories / totalMatches) * 100)}% de victoires` : ''}
          </p>
        </div>
      )}

      {/* ── Stats de performance (vraies valeurs) ─────────────────────── */}
      <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b flex items-center gap-2" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <BarChart2 className="h-5 w-5" style={{ color: T.accent }} />
          <div>
            <h3 className="text-lg font-semibold" style={{ color: T.text }}>Stats de performance</h3>
            <p className="text-sm" style={{ color: T.textMuted }}>
              {isGK ? 'Axes gardien (5 stats)' : 'Joueur de champ (8 stats)'} · basé sur les événements match recorder
            </p>
          </div>
        </div>
        <div className="p-6">
          {radarLoading ? (
            <div className="h-60 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2" style={{ borderColor: T.accent }} />
            </div>
          ) : !hasRealStats ? (
            <div className="py-10 text-center">
              <BarChart2 className="h-10 w-10 mx-auto mb-3" style={{ color: T.border }} />
              <p className="text-sm font-medium" style={{ color: T.textMuted }}>Aucune donnée du match recorder disponible</p>
              <p className="text-xs mt-1 max-w-xs mx-auto" style={{ color: T.textMuted }}>
                Les stats apparaissent dès que le joueur a participé à au moins un match avec des événements enregistrés.
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs mb-5" style={{ color: T.textMuted }}>
                Basé sur {radarData!.matchCount} match{radarData!.matchCount > 1 ? 's' : ''} joué{radarData!.matchCount > 1 ? 's' : ''}
                {isGK ? ' · Axes gardien (5 axes)' : ' · Joueur de champ (8 axes)'}
              </p>

              <PlayerPerformanceProfile data={radarData!} isGoalkeeper={isGK} colors={PROFILE_COLORS} />
            </>
          )}
        </div>
      </div>
        </>
      )}

      {shows('attendance') && (
        <>
      {/* ── Présence aux séances (style mobile) ───────────────────────── */}
      <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: T.text }}>
            <Activity className="h-5 w-5" style={{ color: T.accent }} />
            Présence aux séances
          </h3>
        </div>
        <div className="p-6">

          {/* KPI row */}
          <div className="flex flex-col sm:flex-row items-start gap-6 mb-4">
            {/* Big percentage */}
            <div className="shrink-0">
              <p className="text-5xl font-black leading-none" style={{ color: T.text }}>{attPct}%</p>
              <p className="text-xs font-semibold uppercase tracking-wide mt-1" style={{ color: T.textMuted }}>présence</p>
              <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{attendedCount} / {recordedCount} séances</p>
            </div>
            {/* Counters grid */}
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 flex-1">
              {[
                { color: '#16a34a', label: 'Présent',  value: presentCount  },
                { color: '#f59e0b', label: 'Retard',   value: lateCount     },
                { color: '#dc2626', label: 'Absent',   value: absentCount   },
                { color: '#7c3aed', label: 'Blessé',   value: injuredCount  },
              ].map(c => (
                <div key={c.label} className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: c.color }} />
                  <span className="text-sm" style={{ color: T.textMuted }}>{c.label}</span>
                  <span className="ml-auto font-bold text-sm" style={{ color: c.color }}>{c.value}</span>
                  <span className="text-xs w-8 text-right" style={{ color: T.textMuted }}>
                    {totalSessions > 0 ? `${Math.round((c.value / totalSessions) * 100)}%` : '0%'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Total séances */}
          <p className="text-xs mb-5" style={{ color: T.textMuted }}>
            {totalSessions} séances au total cette saison
            {totalSessions - recordedCount > 0 ? ` · ${totalSessions - recordedCount} non enregistrées` : ''}
          </p>

          {/* Month-by-month dot grid */}
          {allSessions.length > 0 && (
            <div className="overflow-x-auto pb-2">
              <div className="flex gap-5" style={{ minWidth: 'max-content' }}>
                {monthGroups.map(group => (
                  <div key={group.month} className="shrink-0">
                    <p
                      className="text-[10px] font-semibold uppercase tracking-wide mb-2"
                      style={{ color: T.textMuted }}
                    >
                      {group.month}
                    </p>
                    <div className="flex flex-wrap gap-1" style={{ maxWidth: 112 }}>
                      {group.items.map((s, i) => (
                        <div
                          key={i}
                          className="w-5 h-5 rounded-sm"
                          style={{ background: SESSION_COLORS[s.status], boxShadow: s.isOtherTeam ? 'inset 0 0 0 1.5px rgba(30,41,59,0.55)' : undefined }}
                          title={`${s.isOtherTeam && s.teamName ? `[${s.teamName}] ` : ''}${new Date(s.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} — ${{
                            present: 'Présent',
                            late: 'Retard',
                            absent: 'Absent',
                            injured: 'Blessé',
                            not_recorded: 'Non enregistré',
                          }[s.status]}`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full-season progress bar */}
          {allSessions.length > 0 && (
            <div className="flex gap-px h-3 rounded-full overflow-hidden mt-4">
              {allSessions.map((s, i) => (
                <div
                  key={i}
                  className="flex-1"
                  style={{ background: SESSION_COLORS[s.status], minWidth: 2 }}
                />
              ))}
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap gap-4 mt-3 text-xs" style={{ color: T.textMuted }}>
            {[
              { key: 'present',      label: 'Présent',        color: '#16a34a' },
              { key: 'late',         label: 'Retard',         color: '#f59e0b' },
              { key: 'absent',       label: 'Absent',         color: '#dc2626' },
              { key: 'injured',      label: 'Blessé',         color: '#7c3aed' },
              { key: 'not_recorded', label: 'N/E',            color: '#DDE1EA' },
            ].map(l => (
              <span key={l.key} className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        </div>
      </div>
        </>
      )}

      {shows('matches') && (
        <div className="rounded-xl px-5 py-3" style={{ background: T.cardBg, border: `1px solid ${T.border}` }}>
          <h3 className="mb-1 text-lg font-semibold">Match par match</h3>
          <MatchTable matches={matches} ratingByMatch={ratingByMatch} />
        </div>
      )}

      {shows('tests') && (
        // Ce panneau suit le thème de l'application : son fond aussi.
        <div className="rounded-xl px-5 py-2" style={{ background: theme.colors.bg.surface, border: `1px solid ${theme.colors.border.subtle}` }}>
          <PlayerTestsPanel playerId={playerId} showSquadReference />
        </div>
      )}

      {/* ── Note data — Évolution (Volet B) ────────────────────────────── */}
      {shows('performance', 'matches') && !isGK && (
        <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
          <div className="p-4 border-b flex flex-wrap items-center gap-3 justify-between" style={{ borderColor: T.border, background: '#F8F9FB' }}>
            <h3 className="text-lg font-semibold" style={{ color: T.text }}>Note de match — Évolution</h3>
            {ratingAvg != null && (
              <span className="flex items-center gap-2 text-sm" style={{ color: T.textMuted }}>
                Moyenne
                <span
                  className="inline-block px-2 py-0.5 rounded-md text-white font-bold tabular-nums"
                  style={{ background: ratingColor(ratingAvg) }}
                >
                  {ratingAvg.toFixed(1)}
                </span>
                <span>· {ratingSeries.length} match{ratingSeries.length > 1 ? 's' : ''}</span>
              </span>
            )}
          </div>
          <div className="p-6">
            {ratingSeries.length === 0 ? (
              <p className="text-center py-12 text-sm" style={{ color: T.textMuted }}>
                Aucune note de match sur la période
              </p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={ratingSeries.map((r, i) => ({
                      match: format(new Date(r.date), 'd MMM yy', { locale: fr }),
                      index: i + 1,
                      rating: r.rating,
                    }))}
                    margin={{ top: 5, right: 20, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                    <XAxis dataKey="match" tick={{ fontSize: 11, fill: T.textMuted }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: T.textMuted }} allowDecimals={false} />
                    <Tooltip
                      formatter={(value: number) => [value.toFixed(1), 'Note']}
                      labelFormatter={label => `Match : ${label}`}
                      contentStyle={{ background: T.cardBg, border: `1px solid ${T.border}`, borderRadius: 8, fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="rating" stroke="#059669" strokeWidth={2} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {shows('feedback') && (
        <>
      {/* ── Feedback questionnaire line chart ──────────────────────────── */}
      <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b flex flex-wrap items-center gap-3" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold" style={{ color: T.text }}>Questionnaire — Évolution</h3>
          <select
            value={feedbackMetric}
            onChange={e => setFeedbackMetric(e.target.value as typeof feedbackMetric)}
            className="rounded-lg px-3 py-1.5 text-sm font-medium"
            style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }}
          >
            <option value="auto_evaluation">Auto-évaluation globale</option>
            <option value="pleasure">Plaisir</option>
            <option value="rpe">RPE (intensité perçue)</option>
            <option value="physical_form">Forme physique ressentie</option>
          </select>
          {feedbackMetric === 'auto_evaluation' && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded"
              style={{ color: '#B45309', background: '#FEF3C7' }}
              title="La note staff superposée est visible uniquement par le staff, jamais par le joueur"
            >
              <Lock size={10} /> + note staff
            </span>
          )}
        </div>
        <div className="p-6">
          {feedbackHistory.length === 0 ? (
            <p className="text-center py-12 text-sm" style={{ color: T.textMuted }}>
              Aucun questionnaire rempli pour ce joueur
            </p>
          ) : feedbackHistory.length < 2 ? (
            <p className="text-center py-12 text-sm" style={{ color: T.textMuted }}>
              Pas assez de données (minimum 2 séances)
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={feedbackHistory.map((row, i) => ({
                    session: format(new Date(row.date), 'd MMM yy', { locale: fr }),
                    index: i + 1,
                    value: row[feedbackMetric] ?? 0,
                    coachNote: row.match_id ? coachNoteByMatch[row.match_id] ?? null : null,
                  }))}
                  margin={{ top: 5, right: 20, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                  <XAxis dataKey="session" tick={{ fontSize: 11, fill: T.textMuted }} />
                  <YAxis domain={[1, 10]} tick={{ fontSize: 11, fill: T.textMuted }} allowDecimals={false} />
                  <Tooltip
                    formatter={(value: number, name: string) => [value, name]}
                    labelFormatter={label => `Séance : ${label}`}
                    contentStyle={{ background: T.cardBg, border: `1px solid ${T.border}`, borderRadius: 8, fontSize: 12 }}
                  />
                  {feedbackMetric === 'auto_evaluation' && <Legend wrapperStyle={{ fontSize: 11 }} />}
                  <Line
                    type="monotone"
                    dataKey="value"
                    name={{ auto_evaluation: 'Auto-éval.', rpe: 'RPE', physical_form: 'Forme', pleasure: 'Plaisir' }[feedbackMetric]}
                    stroke={T.accent}
                    strokeWidth={2}
                    dot={{ r: 4 }}
                  />
                  {feedbackMetric === 'auto_evaluation' && (
                    <Line
                      type="monotone"
                      dataKey="coachNote"
                      name="Note staff"
                      stroke="#D97706"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={{ r: 4 }}
                      connectNulls={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {shows('infos') && (
        <>
      {/* ── Team management ────────────────────────────────────────────── */}
      <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: T.text }}>
            <Users className="h-5 w-5" style={{ color: T.accent }} />
            Équipes
          </h3>
          <p className="text-sm mt-1" style={{ color: T.textMuted }}>Associer ou dissocier ce joueur des équipes du club.</p>
        </div>
        <div className="p-4">
          {teamActionError && (
            <div className="mb-4 p-3 rounded-lg text-sm flex items-center justify-between" style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' }}>
              {teamActionError}
              <button type="button" onClick={() => setTeamActionError(null)} className="hover:opacity-70">×</button>
            </div>
          )}
          {loadingPlayerTeams ? (
            <p className="text-sm" style={{ color: T.textMuted }}>Chargement des équipes…</p>
          ) : (
            <>
              <div className="space-y-2 mb-4">
                <p className="text-sm font-medium" style={{ color: T.text }}>Équipes actuelles</p>
                {clubTeams.filter(t => playerTeamIds.includes(t.id)).length === 0 ? (
                  <p className="text-sm" style={{ color: T.textMuted }}>Ce joueur n&apos;est associé à aucune équipe du club.</p>
                ) : (
                  <ul className="space-y-2">
                    {clubTeams.filter(t => playerTeamIds.includes(t.id)).map(team => (
                      <li key={team.id} className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg" style={{ background: T.pageBg, border: `1px solid ${T.border}` }}>
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: team.color }} />
                          <span className="font-medium text-sm" style={{ color: T.text }}>{team.name}</span>
                          {(team.category || team.level) && (
                            <span className="text-sm" style={{ color: T.textMuted }}>{[team.category, team.level].filter(Boolean).join(' · ')}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemovePlayerFromTeam(team.id)}
                          disabled={teamActionLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md disabled:opacity-50"
                          style={{ color: '#dc2626', background: '#FEF2F2', border: '1px solid #FECACA' }}
                        >
                          <UserMinus className="h-4 w-4" />Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="pt-4" style={{ borderTop: `1px solid ${T.border}` }}>
                <p className="text-sm font-medium mb-2" style={{ color: T.text }}>Associer à une équipe</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={associateTeamId}
                    onChange={e => setAssociateTeamId(e.target.value)}
                    className="rounded-md px-3 py-2 text-sm"
                    style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }}
                  >
                    <option value="">Choisir une équipe</option>
                    {clubTeams.filter(t => !playerTeamIds.includes(t.id)).map(team => (
                      <option key={team.id} value={team.id}>
                        {team.name}{team.category ? ` (${team.category}${team.level ? ` - ${team.level}` : ''})` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => associateTeamId && handleAddPlayerToTeam(associateTeamId)}
                    disabled={!associateTeamId || teamActionLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md disabled:opacity-50 disabled:pointer-events-none"
                    style={{ background: T.accent, color: '#fff' }}
                  >
                    <UserPlus className="h-4 w-4" />Associer
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Link code ───────────────────────────────────────────────────── */}
      <div className="rounded-xl overflow-hidden mb-4 last:mb-0" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: T.text }}>
            <Link2 className="h-5 w-5" style={{ color: T.accent }} />
            Compte joueur
          </h3>
          <p className="text-sm mt-1" style={{ color: T.textMuted }}>
            Permet au joueur d&apos;accéder au calendrier (présences) et aux questionnaires depuis son compte.
          </p>
        </div>
        <div className="p-6">
          {linkCodeError && (
            <div className="mb-4 p-3 rounded-lg text-sm" style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' }}>
              {linkCodeError}
            </div>
          )}
          {player.user_id ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium" style={{ background: '#DCFCE7', color: '#166534' }}>
                <Check className="h-4 w-4" />Compte lié
              </span>
              <button
                type="button"
                disabled={unlinkLoading}
                onClick={async () => {
                  setLinkCodeError(null);
                  setUnlinkLoading(true);
                  try {
                    await playersService.unlinkPlayerAccount(playerId);
                  } catch (e) {
                    setUnlinkLoading(false);
                    setLinkCodeError(e instanceof Error ? e.message : 'Une erreur est survenue');
                    return;
                  }
                  setUnlinkLoading(false);
                  setPlayer((p: Player | null) => p ? { ...p, user_id: undefined } : null);
                }}
                className="text-sm font-medium disabled:opacity-50"
                style={{ color: T.accentAmber }}
              >
                {unlinkLoading ? 'Déliage...' : 'Délier le compte'}
              </button>
            </div>
          ) : linkCode ? (
            <div className="space-y-3">
              <p className="text-sm font-medium" style={{ color: T.text }}>Code à transmettre au joueur (valide 24 h) :</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-4 py-2 rounded-lg text-lg font-mono tracking-wider" style={{ background: T.pageBg, border: `1px solid ${T.border}`, color: T.text }}>
                  {linkCode}
                </code>
                <button
                  type="button"
                  onClick={() => { navigator.clipboard.writeText(linkCode); setLinkCodeCopied(true); setTimeout(() => setLinkCodeCopied(false), 2000); }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium"
                  style={{ background: T.pageBg, border: `1px solid ${T.border}`, color: T.text }}
                >
                  {linkCodeCopied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                  {linkCodeCopied ? 'Copié' : 'Copier'}
                </button>
              </div>
              <p className="text-sm" style={{ color: T.textMuted }}>
                Le joueur doit se connecter puis aller dans <strong>Paramètres</strong> → <strong>Lier mon compte joueur</strong> et saisir ce code.
              </p>
              <button type="button" onClick={() => { setLinkCode(null); setLinkCodeError(null); }} className="text-sm" style={{ color: T.textMuted }}>Fermer</button>
            </div>
          ) : (
            <div>
              <p className="text-sm mb-3" style={{ color: T.textMuted }}>Aucun compte lié. Générez un code que le joueur saisira dans Paramètres.</p>
              <button
                type="button"
                disabled={linkCodeLoading}
                onClick={async () => {
                  setLinkCodeError(null);
                  setLinkCodeLoading(true);
                  const result = await createPlayerLinkCode(playerId);
                  setLinkCodeLoading(false);
                  if (result.ok && result.code) { setLinkCode(result.code); }
                  else { setLinkCodeError(result.error ?? 'Erreur'); }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                style={{ background: T.accent, color: '#fff' }}
              >
                {linkCodeLoading ? 'Génération...' : 'Générer un code de liaison'}
              </button>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {shows('pain') && (
        <>
      {/* ── Suivi des douleurs ─────────────────────────────────────────── */}
      <div className="rounded-xl overflow-hidden" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: T.text }}>
            <Activity className="h-5 w-5" style={{ color: '#dc2626' }} />
            Suivi des douleurs
            {painReports.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: T.pageBg, color: T.textMuted }}>
                {painReports.length}
              </span>
            )}
          </h3>
          {painReports.length > 0 && painReports[0].max_intensity >= 7 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold" style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}>
              <AlertTriangle className="h-3.5 w-3.5" />
              Douleur intense récente
            </span>
          )}
        </div>

        <div className="p-4">
          {painReports.length === 0 ? (
            <p className="text-center py-8 text-sm" style={{ color: T.textMuted }}>
              Aucune douleur signalée par le joueur.
            </p>
          ) : (
            <ul className="space-y-3">
              {painReports.map(g => (
                <li key={g.report_group} className="p-3 rounded-lg" style={{ background: T.pageBg, border: `1px solid ${T.border}` }}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold" style={{ color: T.text }}>
                        {format(new Date(g.reported_at), 'd MMMM yyyy', { locale: fr })}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide" style={{ background: T.cardBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                        {g.source === 'questionnaire' ? (g.match_id ? 'Fin de match' : 'Fin de séance') : 'Spontané'}
                      </span>
                      {g.onset && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide" style={{ background: T.cardBg, color: T.textMuted, border: `1px solid ${T.border}` }}>
                          {g.onset === 'aigu' ? 'Aigu' : 'Chronique'}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-bold" style={{ color: INTENSITY_COLORS[g.max_intensity] }}>
                      {INTENSITY_LABELS[g.max_intensity]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {g.zones.map((z, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                        style={{ background: `${INTENSITY_COLORS[z.intensity]}1a`, color: INTENSITY_COLORS[z.intensity], border: `1px solid ${INTENSITY_COLORS[z.intensity]}` }}>
                        <span style={{ width: 7, height: 7, borderRadius: 99, background: INTENSITY_COLORS[z.intensity], display: 'inline-block' }} />
                        {zoneLabel(z.zone)}
                      </span>
                    ))}
                  </div>
                  {g.note && <p className="text-sm mt-2" style={{ color: T.text }}>{g.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
        </>
      )}

      {shows('events') && (
        <>
      {/* ── Events ─────────────────────────────────────────────────────── */}
      <div className="rounded-xl overflow-hidden" style={{ background: T.cardBg, border: `1px solid ${T.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: T.border, background: '#F8F9FB' }}>
          <h3 className="text-lg font-semibold" style={{ color: T.text }}>
            Événements marquants
            {events.length > 0 && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: T.pageBg, color: T.textMuted }}>
                {events.length}
              </span>
            )}
          </h3>
          <button
            type="button"
            onClick={() => {
              setShowEventForm(!showEventForm);
              setEventFormType('interview');
              setEventForm({ event_date: format(new Date(), 'yyyy-MM-dd'), report: '', injury_type: '', unavailability_days: '', matches_suspended: '' });
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-lg"
            style={{ color: T.accent }}
          >
            <Plus className="h-4 w-4" />
            Ajouter un événement
          </button>
        </div>

        {showEventForm && (
          <form onSubmit={handleAddEvent} className="p-4 border-b" style={{ background: '#F0F5FF', borderColor: T.border }}>
            <div className="flex flex-wrap gap-2 mb-4">
              {(['interview', 'injury', 'suspension'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setEventFormType(t)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium"
                  style={
                    eventFormType === t
                      ? { background: T.accent, color: '#fff' }
                      : { background: T.cardBg, color: T.text, border: `1px solid ${T.border}` }
                  }
                >
                  {t === 'interview' && <MessageSquare className="h-4 w-4" />}
                  {t === 'injury' && <Stethoscope className="h-4 w-4" />}
                  {t === 'suspension' && <Ban className="h-4 w-4" />}
                  {t === 'interview' ? 'Entretien individuel' : t === 'injury' ? 'Blessure' : 'Suspension'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1" style={{ color: T.text }}>Date *</label>
                <input
                  type="date" required
                  value={eventForm.event_date}
                  onChange={e => setEventForm(f => ({ ...f, event_date: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }}
                />
              </div>
              {eventFormType === 'interview' && (
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-1" style={{ color: T.text }}>Compte rendu</label>
                  <textarea
                    value={eventForm.report}
                    onChange={e => setEventForm(f => ({ ...f, report: e.target.value }))}
                    rows={3} placeholder="Résumé de l'entretien..."
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }}
                  />
                </div>
              )}
              {eventFormType === 'injury' && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: T.text }}>Type de blessure</label>
                    <input type="text" value={eventForm.injury_type} onChange={e => setEventForm(f => ({ ...f, injury_type: e.target.value }))} placeholder="Ex: entorse cheville..." className="w-full px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: T.text }}>Durée indisponibilité (jours)</label>
                    <input type="number" min="1" value={eventForm.unavailability_days} onChange={e => setEventForm(f => ({ ...f, unavailability_days: e.target.value }))} placeholder="Ex: 14" className="w-full px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }} />
                  </div>
                </>
              )}
              {eventFormType === 'suspension' && (
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: T.text }}>Nombre de matchs</label>
                  <input type="number" min="1" value={eventForm.matches_suspended} onChange={e => setEventForm(f => ({ ...f, matches_suspended: e.target.value }))} placeholder="Ex: 2" className="w-full px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${T.border}`, color: T.text, background: T.cardBg }} />
                </div>
              )}
            </div>
            <div className="flex gap-2 mt-4">
              <button type="submit" disabled={savingEvent} className="px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50" style={{ background: T.accent, color: '#fff' }}>
                {savingEvent ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              <button type="button" onClick={() => setShowEventForm(false)} className="px-4 py-2 rounded-lg text-sm font-medium" style={{ background: T.pageBg, color: T.text, border: `1px solid ${T.border}` }}>
                Annuler
              </button>
            </div>
          </form>
        )}

        <div className="p-4">
          {events.length === 0 ? (
            <p className="text-center py-8 text-sm" style={{ color: T.textMuted }}>
              Aucun événement enregistré. Ajoutez un entretien, une blessure ou une suspension.
            </p>
          ) : (
            <ul className="space-y-3">
              {events.map(ev => (
                <li key={ev.id} className="flex items-start gap-3 p-3 rounded-lg" style={{ background: T.pageBg, border: `1px solid ${T.border}` }}>
                  <div className="flex-shrink-0 mt-0.5">
                    {ev.event_type === 'interview'  && <MessageSquare className="h-5 w-5" style={{ color: T.accent }} />}
                    {ev.event_type === 'injury'     && <Stethoscope className="h-5 w-5 text-red-600" />}
                    {ev.event_type === 'feedback'   && <MessageSquare className="h-5 w-5" style={{ color: T.textMuted }} />}
                    {ev.event_type === 'suspension' && <Ban className="h-5 w-5" style={{ color: T.accentAmber }} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm" style={{ color: T.text }}>
                      {ev.event_type === 'interview'  && 'Entretien individuel'}
                      {ev.event_type === 'feedback'   && 'Commentaire'}
                      {ev.event_type === 'injury'     && `Blessure${ev.injury_type ? ` - ${ev.injury_type}` : ''}`}
                      {ev.event_type === 'suspension' && `Suspension - ${ev.matches_suspended} match${ev.matches_suspended && ev.matches_suspended > 1 ? 's' : ''}`}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>
                      {format(new Date(ev.event_date), 'd MMMM yyyy', { locale: fr })}
                    </p>
                    {ev.report && <p className="text-sm mt-1" style={{ color: T.text }}>{ev.report}</p>}
                    {ev.event_type === 'injury' && ev.unavailability_days && (
                      <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>
                        Indisponible {ev.unavailability_days} jour{ev.unavailability_days > 1 ? 's' : ''}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(ev.id)}
                    className="p-1.5 rounded hover:opacity-70 transition-opacity"
                    title="Supprimer"
                    style={{ color: '#dc2626' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-0 w-full">
      <PlayerBackLink className="inline-flex items-center gap-2 mb-2 text-sm font-medium" style={{ color: T.accent }} />

      <PlayerBand
        badge={player.number ?? <User className="h-7 w-7 text-slate-300" />}
        lastName={player.last_name}
        firstName={player.first_name}
        playerSwitch={playerSwitch}
        meta={
          <div className="mt-1 flex flex-wrap items-center gap-2">
          {/* Position badge */}
          {(() => {
            const POSITION_MAP: Record<string, { abbr: string; color: string }> = {
              Gardien:   { abbr: 'GB',  color: '#d97706' },
              Ailier:    { abbr: 'AIL', color: '#2563eb' },
              Meneur:    { abbr: 'MEN', color: '#059669' },
              Pivot:     { abbr: 'PIV', color: '#ea580c' },
            };
            const key = Object.keys(POSITION_MAP).find(k =>
              (player.position || '').toLowerCase().startsWith(k.toLowerCase())
            );
            const pos = key ? POSITION_MAP[key] : { abbr: (player.position || '?').slice(0, 3).toUpperCase(), color: '#64748b' };
            return (
              <span
                className="px-2 py-0.5 rounded-full text-xs font-bold text-white"
                style={{ background: pos.color }}
              >
                {pos.abbr}
              </span>
            );
          })()}
          <span className="text-sm font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
            {player.birth_date ? `${calcAge(player.birth_date)} ans · ` : ''}{strongFootLabel(player.strong_foot)}
          </span>
            {player.status && player.status !== 'Actif' && player.status !== 'active' && (
              <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ border: '1px solid #FBBF24', color: '#FBBF24' }}>
                {player.status}
              </span>
            )}
          </div>
        }
      >
        <div className="flex flex-col items-start gap-1.5 lg:items-end">
          <dl className="m-0 flex gap-4">
            {[
              { label: 'Matchs', value: stats?.matches_played },
              { label: 'Buts', value: stats?.goals },
              { label: 'Passes déc.', value: stats?.assists },
              { label: 'MVP', value: stats?.mvp_count },
              { label: 'Victoires', value: winPct === null ? undefined : `${winPct} %` },
            ].map(kpi => (
              <div key={kpi.label} className="flex flex-col-reverse text-center">
                <dt className="text-xs" style={{ color: 'rgba(255,255,255,0.65)' }}>{kpi.label}</dt>
                <dd className="m-0 text-lg font-bold leading-tight text-white tabular-nums">{kpi.value ?? '—'}</dd>
              </div>
            ))}
          </dl>
          <div role="group" aria-label="Compétition" className="flex flex-wrap gap-1">
            {MATCH_TYPE_TABS.map(tab => {
              const active = matchTypeFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMatchTypeFilter(tab.value)}
                  className="rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                  style={{ background: active ? '#2563EB' : 'rgba(255,255,255,0.1)', color: active ? '#fff' : 'rgba(255,255,255,0.75)' }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </PlayerBand>

      <PlayerDashboard
        playerId={playerId}
        planTeamId={canEditActiveTeam ? activeTeam.id : undefined}
        isGoalkeeper={isGK}
        profile={radarData}
        profileLoading={radarLoading}
        matches={matches}
        ratingByMatch={ratingByMatch}
        attendance={{ pct: attPct, attended: attendedCount, recorded: recordedCount }}
        sessions={countedSessions}
        feedbackRows={feedbackHistory}
        painReports={painReports}
        events={events}
        teamNames={clubTeams.filter(t => playerTeamIds.includes(t.id)).map(t => t.name)}
        accountLinked={!!player.user_id}
        onOpen={setDetail}
      />

      {detail && (
        <DetailDialog
          title={`${player.first_name} ${player.last_name}`}
          colors={{ bg: T.pageBg, header: T.cardBg, border: T.border, text: T.text }}
          onClose={() => setDetail(null)}
        >
          {sections}
        </DetailDialog>
      )}
    </div>
  );
}
