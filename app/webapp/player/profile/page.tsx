'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Activity, AlertCircle, BarChart2, Calendar, CheckCircle2,
  Loader2, Trophy, User, Zap, Gauge, Trash2, HeartPulse, Pencil,
} from 'lucide-react';
import { usePlayerProfile } from '../../hooks/usePlayerProfile';
import { useTheme } from '../../contexts/ThemeContext';
import { useActiveSeasonContext } from '../../contexts/ActiveSeasonContext';
import type { ThemeColors } from '@/lib/design/tokens';
import { getMyPlayerTeamIds } from '@/lib/services/playerConvocationsService';
import { playersService } from '@/lib/services/playersService';
import { trainingsService } from '@/lib/services/trainingsService';
import { getPlayerPainReports, deleteMyPainReport, updateMyPainReport } from '@/lib/services/painReportsService';
import { getMyFeedbackHistory, type PlayerTrainingFeedbackRow } from '@/lib/services/trainingFeedbackService';
import { INTENSITY_COLORS, INTENSITY_LABELS, zoneLabel, toPayload } from '@/lib/painMap';
import BodyMap, { type PainSelection } from '@/components/BodyMap';
import type { PainReportGroup, PlayerStatus } from '@/types';
import { getPlayerMatchStats } from '@/lib/services/playerMatchStatsService';
import { DetailDialog, type DetailDialogColors } from '../../components/DetailDialog';
import { PlayerBand, PlayerBandMeta, PlayerBandStats, type MatchTypeFilter } from '../../components/player-dashboard/PlayerBand';
import { MatchTable, PlayerDashboard, type DetailKey, type MatchesState } from '../../components/player-dashboard/PlayerDashboard';
import { DashboardThemeContext, playerDashboardTheme } from '../../components/player-dashboard/playerTheme';
import { MyPlanCard } from './MyPlanCard';
import { PlayerTestsPanel } from './PlayerTestsPanel';
import PlayerPerformanceProfile from '../../components/PlayerPerformanceProfile';

// ─── Palette dérivée du thème actif (voir lib/design/tokens.ts) ───────────────

function paletteFrom(c: ThemeColors) {
  return {
    pageBg:    c.bg.canvas,
    cardBg:    c.bg.surface,
    cardBg2:   c.bg.sunken,
    border:    c.border.subtle,
    divider:   c.border.subtle,
    text:      c.text.primary,
    textMuted: c.text.secondary,
    textFaint: c.text.tertiary,
    navy:      c.accent.fill,
    green:     c.positive.default,
    greenBg:   c.positive.subtle,
    amber:     c.warning.default,
    amberBg:   c.warning.subtle,
    red:       c.negative.default,
    redBg:     c.negative.subtle,
    blue:      c.accent.default,
    blueBg:    c.accent.subtle,
  };
}
type Palette = ReturnType<typeof paletteFrom>;

/** Le calcul de la note du match est un outil du staff : jamais lu ici. */
const NO_RATINGS: ReadonlyMap<string, number> = new Map();

type TrainingSessionStatus = PlayerStatus | 'not_recorded';

function fmtMonth(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
}

type CalendarSession = { date: string; status: TrainingSessionStatus; isOtherTeam: boolean; isConvoked: boolean; teamName: string | null };

function groupByMonth(sessions: CalendarSession[]) {
  const map = new Map<string, CalendarSession[]>();
  for (const s of sessions) {
    const key = fmtMonth(s.date);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  return Array.from(map.entries()).map(([month, items]) => ({ month, items }));
}

function isGoalkeeper(position?: string) {
  return (position ?? '').toLowerCase().startsWith('gardien');
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PlayerProfilePage() {
  const { player, loading: playerLoading } = usePlayerProfile();
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);
  const { activeSeason } = useActiveSeasonContext();

  const [matchFilter, setMatchFilter] = useState<MatchTypeFilter>('all');
  const [matches,     setMatches]     = useState<MatchesState>(null);
  const [detail,      setDetail]      = useState<DetailKey | null>(null);
  const [teamId,      setTeamId]      = useState<string | null>(null);
  const [stats,       setStats]       = useState<Awaited<ReturnType<typeof playersService.getPlayerStats>> | null>(null);
  const [radarData,   setRadarData]   = useState<Awaited<ReturnType<typeof playersService.getPlayerRadarStats>> | null>(null);
  const [feedback,    setFeedback]    = useState<PlayerTrainingFeedbackRow[]>([]);
  const [loading,     setLoading]     = useState(true);
  const dashboardTheme = useMemo(() => playerDashboardTheme(theme.colors), [theme.colors]);
  const [statsLoading, setStatsLoading] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  const [allSessions, setAllSessions] = useState<CalendarSession[]>([]);
  const [painReports,  setPainReports]  = useState<PainReportGroup[]>([]);
  const [painLoading,  setPainLoading]  = useState(true);

  // Load base data (teamId + attendance calendar) once
  const loadBase = useCallback(async () => {
    if (!player?.id) { setLoading(false); return; }
    setError(null);
    try {
      const teamIds = await getMyPlayerTeamIds();
      const tid = teamIds[0] ?? null;
      setTeamId(tid);
      const sessions = await trainingsService.getPlayerTrainingCalendar(player.id, activeSeason).catch(() => []);
      setAllSessions(sessions.map(t => ({ date: t.date, status: t.status as TrainingSessionStatus, isOtherTeam: t.isOtherTeam, isConvoked: t.isConvoked, teamName: t.teamName })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur au chargement');
    } finally {
      setLoading(false);
    }
  }, [player?.id, activeSeason]);

  // Load feedback history separately (doesn't depend on filter)
  const loadFeedback = useCallback(async () => {
    if (!player?.id) return;
    setFeedbackLoading(true);
    try {
      setFeedback(await getMyFeedbackHistory()); // du plus ancien au plus récent
    } catch { setFeedback([]); }
    finally { setFeedbackLoading(false); }
  }, [player?.id]);

  // Douleurs déclarées par le joueur
  const loadPain = useCallback(async () => {
    if (!player?.id) { setPainLoading(false); return; }
    setPainLoading(true);
    try { setPainReports(await getPlayerPainReports(player.id)); }
    catch { setPainReports([]); }
    finally { setPainLoading(false); }
  }, [player?.id]);

  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => { loadFeedback(); }, [loadFeedback]);
  useEffect(() => { loadPain(); }, [loadPain]);

  // Reload stats+radar when teamId or filter changes
  useEffect(() => {
    if (!player?.id || !teamId) return;
    let cancelled = false;
    setStatsLoading(true);
    setStats(null); setRadarData(null);
    Promise.all([
      playersService.getPlayerStats(player.id, teamId, matchFilter, activeSeason),
      playersService.getPlayerRadarStats(player.id, teamId, matchFilter, activeSeason),
    ]).then(([s, r]) => {
      if (!cancelled) { setStats(s); setRadarData(r); }
    }).catch(() => {}).finally(() => {
      if (!cancelled) setStatsLoading(false);
    });
    return () => { cancelled = true; };
  }, [player?.id, teamId, matchFilter, activeSeason]);

  useEffect(() => {
    if (!player?.id || loading) return;
    if (!teamId) { setMatches([]); return; }
    let cancelled = false;
    setMatches(null);
    getPlayerMatchStats(player.id, teamId, matchFilter, activeSeason)
      .then(rows => { if (!cancelled) setMatches(rows); })
      .catch(() => { if (!cancelled) setMatches('error'); });
    return () => { cancelled = true; };
  }, [player?.id, loading, teamId, matchFilter, activeSeason]);

  const deletePain = useCallback(async (reportGroup: string) => {
    if (!confirm('Supprimer ce signalement ? Cette action est définitive.')) return;
    const res = await deleteMyPainReport(reportGroup);
    if (res.success) setPainReports(prev => prev.filter(g => g.report_group !== reportGroup));
  }, []);

  const [editingPain, setEditingPain] = useState<PainReportGroup | null>(null);

  if (playerLoading || (player && loading)) {
    return (
      <div style={{ background: T.pageBg, minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 240 }}>
        <Loader2 size={24} color={T.textFaint} style={{ animation: 'spin 1s linear infinite' }} />
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!player) {
    return (
      <div style={{ background: T.pageBg, minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', height: 240 }}>
        <User size={48} color={T.textFaint} style={{ marginBottom: 14 }} />
        <p style={{ fontSize: 14, color: T.textMuted, textAlign: 'center', maxWidth: 280 }}>
          Profil joueur non disponible. Demandez à votre coach de lier votre compte à votre fiche joueur.
        </p>
      </div>
    );
  }

  // Assiduité = séances passées où le joueur est convoqué, toutes équipes confondues.
  const countedSessions = allSessions.filter(s => s.isConvoked && new Date(s.date).getTime() < Date.now());
  const attTotal    = countedSessions.length;
  const attRecorded = attTotal;
  const attPresent  = countedSessions.filter(s => s.status === 'present').length;
  const attLate     = countedSessions.filter(s => s.status === 'late').length;
  const attAbsent   = countedSessions.filter(s => s.status === 'absent').length;
  const attInjured  = countedSessions.filter(s => s.status === 'injured').length;
  const attPct      = attRecorded > 0 ? Math.round(((attPresent + attLate) / attRecorded) * 100) : 0;
  const monthGroups = groupByMonth(allSessions);

  const sessionColor = (status: TrainingSessionStatus) => ({
    present: T.green, late: T.amber, absent: T.red, injured: T.blue, not_recorded: T.border,
  }[status]);

  const dialogColors = { bg: T.pageBg, header: T.cardBg, border: T.border, text: T.text };

  // Sections complètes : seule celle de la brique ouverte est montée, dans le panneau.
  const sections = (
    <>
      {detail === 'performance' && (
        <>
        {/* ── Radar chart ────────────────────────────────────────── */}
        <Section title="Profil de performance" icon={<Activity size={14} color={T.navy} />}>
          {radarData && radarData.matchCount > 0 ? (
            <PlayerPerformanceProfile
              data={radarData}
              isGoalkeeper={isGoalkeeper(player.position)}
              colors={dashboardTheme.profile}
            />
          ) : statsLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
              <Loader2 size={20} color={T.textFaint} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : (
            <p style={{ fontSize: 13, color: T.textFaint, textAlign: 'center', padding: '16px 0', margin: 0 }}>
              Pas encore assez de données pour afficher le profil.
            </p>
          )}
        </Section>

        {/* ── Stats grid ─────────────────────────────────────────── */}
        <Section title="Statistiques" icon={<BarChart2 size={14} color={T.navy} />}>
          {stats ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <StatCell value={stats.matches_played}                  label="Matchs"       color={T.navy}  />
              <StatCell value={stats.goals}                           label="Buts"         color={T.green} />
              <StatCell value={stats.assists}                         label="Passes déc."  color={T.green} />
              <StatCell value={stats.shots}                           label="Tirs"         color={T.navy}  />
              <StatCell value={stats.shot_efficiency != null ? `${stats.shot_efficiency}%` : '—'} label="Efficacité" color={T.amber} />
              <StatCell value={stats.victories}                       label="Victoires"    color={T.green} />
              <StatCell value={`${stats.attendance_percentage}%`}     label="Assiduité"    color={T.navy}  />
            </div>
          ) : statsLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
              <Loader2 size={20} color={T.textFaint} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : (
            <p style={{ fontSize: 13, color: T.textFaint, textAlign: 'center', padding: '16px 0', margin: 0 }}>Aucune donnée disponible.</p>
          )}
        </Section>

        {/* ── Match record ───────────────────────────────────────── */}
        {stats && (stats.victories > 0 || stats.draws > 0 || stats.defeats > 0) && (
          <Section title="Bilan" icon={<Trophy size={14} color={T.navy} />}>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { label: 'V',  value: stats.victories, color: T.green, bg: T.greenBg },
                { label: 'N',  value: stats.draws,     color: T.amber, bg: T.amberBg },
                { label: 'D',  value: stats.defeats,   color: T.red,   bg: T.redBg   },
              ].map(({ label, value, color, bg }) => (
                <div key={label} style={{ flex: 1, background: bg, borderRadius: 10, padding: '12px 0', textAlign: 'center' }}>
                  <p style={{ fontSize: 22, fontWeight: 800, color, margin: 0 }}>{value}</p>
                  <p style={{ fontSize: 11, color: T.textMuted, margin: '3px 0 0', fontWeight: 600 }}>{label}</p>
                </div>
              ))}
            </div>
          </Section>
        )}
        </>
      )}
      {detail === 'matches' && (
        <Section title="Match par match" icon={<Calendar size={14} color={T.navy} />}>
          <MatchTable matches={matches} ratingByMatch={NO_RATINGS} />
        </Section>
      )}
      {detail === 'attendance' && (
        <>
        {/* ── Training attendance ────────────────────────────────── */}
        <Section title="Présence aux séances" icon={<Calendar size={14} color={T.navy} />}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: monthGroups.length > 0 ? 14 : 0 }}>
            <div style={{ width: 52, height: 52, borderRadius: 14, background: T.greenBg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${T.green}`, flexShrink: 0 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: T.green }}>{attPct}%</span>
            </div>
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, color: T.text, margin: 0 }}>
                {attPresent + attLate} sur {attRecorded} séances
              </p>
              <p style={{ fontSize: 12, color: T.textMuted, margin: '2px 0 0' }}>Présence et retards comptabilisés</p>
            </div>
          </div>

          {monthGroups.length > 0 && (
            <>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                {([
                  { label: 'Présent', color: T.green, value: attPresent },
                  { label: 'Retard',  color: T.amber, value: attLate },
                  { label: 'Absent',  color: T.red,   value: attAbsent },
                  { label: 'Blessé',  color: T.blue,  value: attInjured },
                ] as const).map(l => (
                  <span key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: T.textMuted }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: l.color }} />
                    {l.label} <strong style={{ color: T.text }}>{l.value}</strong>
                  </span>
                ))}
              </div>
              <div style={{ overflowX: 'auto', paddingBottom: 2 }}>
                <div style={{ display: 'flex', gap: 16, minWidth: 'max-content' }}>
                  {monthGroups.map(group => (
                    <div key={group.month}>
                      <p style={{ fontSize: 10, fontWeight: 700, color: T.textFaint, textAlign: 'center', margin: '0 0 4px' }}>{group.month}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, maxWidth: 84 }}>
                        {group.items.map((s, i) => (
                          <div key={i} title={`${format(parseISO(s.date), 'd MMM', { locale: fr })} — ${s.status}${s.isOtherTeam && s.teamName ? ` (${s.teamName})` : ''}`} style={{ width: 16, height: 16, borderRadius: 3, background: sessionColor(s.status), boxShadow: s.isOtherTeam ? 'inset 0 0 0 1.5px rgba(30,41,59,0.55)' : undefined }} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </Section>
        </>
      )}
      {detail === 'feedback' && (
        <>
        {/* ── Feedback history ───────────────────────────────────── */}
        <Section title="Ressenti après séance" icon={<Zap size={14} color={T.navy} />}>
          {feedbackLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
              <Loader2 size={20} color={T.textFaint} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : feedback.length === 0 ? (
            <p style={{ fontSize: 13, color: T.textFaint, textAlign: 'center', padding: '16px 0', margin: 0 }}>Aucun questionnaire rempli pour l&apos;instant.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {feedback.slice().reverse().map(row => (
                <FeedbackRow key={row.training_id ?? row.match_id ?? row.date} row={row} />
              ))}
            </div>
          )}
        </Section>
        </>
      )}
      {detail === 'pain' && (
        <>
        {/* ── Douleurs ───────────────────────────────────────────── */}
        <Section title="Suivi des douleurs" icon={<HeartPulse size={14} color={T.navy} />}>
          {painLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
              <Loader2 size={20} color={T.textFaint} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : painReports.length === 0 ? (
            <p style={{ fontSize: 13, color: T.textFaint, textAlign: 'center', padding: '16px 0', margin: 0 }}>Aucune douleur signalée.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {painReports.map(g => <PainReportRow key={g.report_group} group={g} onDelete={deletePain} onEdit={setEditingPain} />)}
            </div>
          )}
        </Section>
        </>
      )}
      {detail === 'tests' && (
        <>
        {/* ── Tests physiques ─────────────────────────────────────── */}
        <Section title="Tests physiques" icon={<Gauge size={14} color={T.navy} />}>
          <PlayerTestsPanel playerId={player.id} showSquadReference={false} />
        </Section>
        </>
      )}
    </>
  );

  return (
    <DashboardThemeContext.Provider value={dashboardTheme}>
      {/* En bas : la place du bouton flottant « Signaler une douleur ». */}
      <div className="w-full pb-12 [--dashboard-offset:14.5rem]">
        {error && (
          <div role="alert" className="mb-2.5 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm" style={{ background: T.redBg, color: T.red }}>
            <AlertCircle size={15} className="shrink-0" aria-hidden />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={loadBase} className="font-bold underline">Réessayer</button>
          </div>
        )}

        <PlayerBand
          badge={player.number ?? <User className="h-7 w-7 text-slate-300" />}
          lastName={player.last_name}
          firstName={player.first_name}
          meta={<PlayerBandMeta player={player} />}
        >
          <PlayerBandStats stats={stats} filter={matchFilter} onFilterChange={setMatchFilter} />
        </PlayerBand>

        <PlayerDashboard
          playerId={player.id}
          planTile={<MyPlanCard />}
          isGoalkeeper={isGoalkeeper(player.position)}
          profile={radarData}
          profileLoading={statsLoading}
          matches={matches}
          ratingByMatch={NO_RATINGS}
          attendance={{ pct: attPct, attended: attPresent + attLate, recorded: attRecorded }}
          sessions={countedSessions}
          feedbackRows={feedback}
          painReports={painReports}
          onOpen={setDetail}
        />

        {detail && (
          <DetailDialog title="Ma fiche" colors={dialogColors} onClose={() => setDetail(null)}>
            {sections}
          </DetailDialog>
        )}

        {/* À côté du panneau et non dedans : sa fermeture remonterait jusqu'à lui. */}
        {editingPain && (
          <PainReportEditDialog
            group={editingPain}
            colors={dialogColors}
            onClose={() => setEditingPain(null)}
            onSaved={(updated) => {
              setPainReports(prev => prev.map(g => g.report_group === updated.report_group ? updated : g));
              setEditingPain(null);
            }}
          />
        )}

        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    </DashboardThemeContext.Provider>
  );
}

// ─── PainReportRow ────────────────────────────────────────────────────────────

function PainReportRow({ group, onDelete, onEdit }: { group: PainReportGroup; onDelete: (reportGroup: string) => void; onEdit: (group: PainReportGroup) => void }) {
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);
  return (
    <div style={{ padding: '10px 12px', background: T.cardBg2, borderRadius: 10, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: T.text, flex: 1 }}>
          {format(parseISO(group.reported_at), 'd MMM yyyy', { locale: fr })}
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: INTENSITY_COLORS[group.max_intensity] }}>
          {INTENSITY_LABELS[group.max_intensity]}
        </span>
        <button
          onClick={() => onEdit(group)}
          title="Modifier ce signalement"
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', color: T.textMuted }}
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => onDelete(group.report_group)}
          title="Supprimer ce signalement"
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', color: T.red }}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, background: T.cardBg, border: `1px solid ${T.border}`, borderRadius: 5, padding: '2px 7px' }}>
          {group.source === 'questionnaire' ? (group.match_id ? 'Fin de match' : 'Fin de séance') : 'Spontané'}
        </span>
        {group.onset && (
          <span style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, background: T.cardBg, border: `1px solid ${T.border}`, borderRadius: 5, padding: '2px 7px' }}>
            {group.onset === 'aigu' ? 'Aigu' : 'Chronique'}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {group.zones.map((z, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: INTENSITY_COLORS[z.intensity], border: `1px solid ${INTENSITY_COLORS[z.intensity]}`, borderRadius: 20, padding: '2px 8px' }}>
            <span style={{ width: 6, height: 6, borderRadius: 3, background: INTENSITY_COLORS[z.intensity] }} />
            {zoneLabel(z.zone)}
          </span>
        ))}
      </div>
      {group.note && <p style={{ fontSize: 12, color: T.textMuted, margin: 0 }}>{group.note}</p>}
    </div>
  );
}

// ─── PainReportEditDialog ───────────────────────────────────────────────────────
// report_group est l'unité atomique côté RPC (update_my_pain_report remplace
// toutes les lignes du groupe) : on réédite l'ensemble zones/note/onset d'une
// même déclaration, pas une zone isolée.

function PainReportEditDialog({ group, colors, onClose, onSaved }: {
  group: PainReportGroup;
  colors: DetailDialogColors;
  onClose: () => void;
  onSaved: (updated: PainReportGroup) => void;
}) {
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);

  const [pain, setPain] = useState<PainSelection>(
    () => Object.fromEntries(group.zones.map(z => [z.zone, z.intensity]))
  );
  const [onset, setOnset] = useState<'aigu' | 'chronique' | null>(group.onset);
  const [note, setNote] = useState(group.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasSelection = Object.keys(pain).length > 0;

  const save = async () => {
    const zones = toPayload(pain);
    if (zones.length === 0) return;
    setSaving(true);
    setError(null);
    const res = await updateMyPainReport(group.report_group, zones, note.trim() || null, onset);
    setSaving(false);
    if (!res.success) {
      setError(res.error || "Impossible d'enregistrer les modifications.");
      return;
    }
    onSaved({
      ...group,
      zones,
      note: note.trim() || null,
      onset,
      max_intensity: Math.max(...zones.map(z => z.intensity)) as PainReportGroup['max_intensity'],
    });
  };

  return (
    <DetailDialog title="Modifier ta déclaration" colors={colors} onClose={onClose}>
        <div style={{ maxWidth: 520, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <BodyMap value={pain} onChange={setPain} />

          {hasSelection && (
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, color: T.textFaint, textTransform: 'uppercase', letterSpacing: '0.6px', margin: '0 0 6px' }}>Depuis quand ?</p>
              <div style={{ display: 'flex', gap: 8 }}>
                {([['aigu', 'Récent / aigu'], ['chronique', 'Qui traîne']] as const).map(([v, lbl]) => (
                  <button key={v} type="button" onClick={() => setOnset(o => (o === v ? null : v))}
                    style={{ flex: 1, padding: '8px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      border: `1.5px solid ${onset === v ? T.navy : T.border}`, background: onset === v ? T.navy : T.cardBg2, color: onset === v ? '#fff' : T.textMuted }}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: T.textFaint, textTransform: 'uppercase', letterSpacing: '0.6px', margin: '0 0 6px' }}>Précision (optionnel)</p>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Contexte, type de douleur, à l'effort ou au repos."
              rows={3}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10, boxSizing: 'border-box',
                border: `1px solid ${T.border}`, background: T.cardBg2, fontSize: 13, color: T.text,
                resize: 'vertical', fontFamily: 'inherit', outline: 'none', lineHeight: 1.5,
              }}
            />
          </div>

          {error && (
            <div style={{ padding: '12px 14px', borderRadius: 10, background: T.redBg, border: '1px solid #fca5a5' }}>
              <p style={{ fontSize: 13, color: T.red, margin: 0 }}>{error}</p>
            </div>
          )}

          <button
            onClick={save}
            disabled={!hasSelection || saving}
            style={{
              padding: '12px', borderRadius: 12, border: 'none', cursor: hasSelection ? 'pointer' : 'not-allowed',
              background: T.navy, color: '#fff', fontSize: 14, fontWeight: 700,
              opacity: (!hasSelection || saving) ? 0.5 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            {saving && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
            Enregistrer les modifications
          </button>
        </div>
    </DetailDialog>
  );
}

// ─── FeedbackRow ──────────────────────────────────────────────────────────────

function FeedbackRow({ row }: { row: PlayerTrainingFeedbackRow }) {
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);
  const date = row.date ? format(parseISO(row.date), 'd MMM yyyy', { locale: fr }) : '—';
  const metrics: { key: keyof PlayerTrainingFeedbackRow; label: string }[] = [
    { key: 'auto_evaluation', label: 'Perf.' },
    { key: 'rpe',             label: 'RPE'   },
    { key: 'physical_form',   label: 'Forme' },
    { key: 'pleasure',        label: 'Plaisir' },
  ];

  const dotColor = (val: number | null) =>
    val == null ? T.textFaint : val >= 7 ? T.green : val >= 4 ? T.amber : T.red;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: T.cardBg2, borderRadius: 10, border: `1px solid ${T.border}` }}>
      <CheckCircle2 size={14} color={T.green} style={{ flexShrink: 0 }} />
      <span style={{ fontSize: 12, color: T.textMuted, flexShrink: 0, minWidth: 76 }}>{date}</span>
      <div style={{ display: 'flex', gap: 10, flex: 1, flexWrap: 'wrap' }}>
        {metrics.map(m => {
          const val = row[m.key] as number | null;
          return (
            <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 10, color: T.textFaint }}>{m.label}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: dotColor(val) }}>
                {val ?? '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Section ──────────────────────────────────────────────────────────────────

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);
  return (
    <div style={{ background: T.cardBg, borderRadius: 12, border: `1px solid ${T.border}`, padding: '16px', marginBottom: 12, boxShadow: '0 1px 3px rgba(15,23,42,0.05)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 14 }}>
        {icon}
        <span style={{ fontSize: 12, fontWeight: 800, color: T.navy, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{title}</span>
      </div>
      {children}
    </div>
  );
}

// ─── StatCell ─────────────────────────────────────────────────────────────────

function StatCell({ value, label, color }: { value: number | string; label: string; color: string }) {
  const { theme } = useTheme();
  const T = paletteFrom(theme.colors);
  return (
    <div style={{ background: T.cardBg2, borderRadius: 10, padding: '12px 8px', textAlign: 'center', border: `1px solid ${T.divider}` }}>
      <p style={{ fontSize: 22, fontWeight: 800, color, margin: 0 }}>{value}</p>
      <p style={{ fontSize: 11, color: T.textFaint, margin: '3px 0 0', fontWeight: 600 }}>{label}</p>
    </div>
  );
}
