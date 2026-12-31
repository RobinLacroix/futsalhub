/**
 * AnalyticsView — analyse des matchs : un tableau de bord sur un écran
 * (AnalyticsDashboard), dont chaque brique ouvre sa section complète à la même
 * place (DetailShell), sous le même bandeau de filtres. Mobile garde pour l'instant ses onglets (mobile/components/AnalyticsView.tsx),
 * avec les mêmes calculs de fond (statistiques joueurs, associations, buts par type).
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useActiveTeam } from '../../hooks/useActiveTeam';
import { useTheme } from '../../contexts/ThemeContext';
import { fmPalette } from '@/lib/design/fmPalette';
import { Text, Card, EmptyState, SkeletonStats } from './ui';
import { useUrlTab } from '../../hooks/useUrlTab';
import { ShotZonesDetail } from './ShotZonesView';
import { useMatchAnalytics } from './useMatchAnalytics';
import { buildPlayerStats, parseMatchPlayers } from './aggregate';
import { computeAllComboStats } from './combos';
import { generateComboInsightCards, generateInsights, mergeInsights } from './coachInsights';
import { buildSignals, buildTeamDashboard } from './teamDashboard';
import { AnalyticsDashboard, DETAIL_KEYS, type DetailKey } from './AnalyticsDashboard';
import { CombosDetail, EfficiencyDetail, InsightsDetail, PeriodsDetail, ScenariosDetail, SeasonDetail, TypesDetail } from './AnalyticsDetails';
import { DetailShell } from './DetailShell';
import { PlayersDetail } from './PlayersDetail';
import { isSeniorTeam } from '@/lib/clubTraining';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const LOCATION_FILTERS = ['all', 'Domicile', 'Extérieur'] as const;
export const COMPETITION_FILTERS = ['all', 'Championnat', 'Coupe', 'Amical'] as const;

// ─── Component ────────────────────────────────────────────────────────────────

export function AnalyticsView() {
  const { theme } = useTheme();
  const c = theme.colors;
  const bp = fmPalette(theme.colors, theme.scheme);
  const { activeTeamId, activeTeam, canEditActiveTeam } = useActiveTeam();

  const {
    matches, eventsByMatch, clubPlayers: allPlayers, clubPlayerIds, ratingRows,
    loading, refresh: onRefresh,
  } = useMatchAnalytics();

  const [filterLoc, setFilterLoc] = useState('all');
  const [filterComp, setFilterComp] = useState('all');
  // Dans l'URL : revenir de la fiche d'un joueur rouvre la section quittée.
  const [detail, setDetail] = useUrlTab<DetailKey | ''>('detail', DETAIL_KEYS, '', { history: true });

  // Au retour, le tableau de bord reprend là où il était : même hauteur, focus sur la brique ouverte.
  const leftFrom = useRef<{ key: DetailKey; y: number } | null>(null);
  const openDetail = useCallback((key: DetailKey) => {
    leftFrom.current = { key, y: window.scrollY };
    setDetail(key);
  }, [setDetail]);
  useEffect(() => {
    const origin = leftFrom.current;
    if (detail || !origin) return;
    leftFrom.current = null;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: origin.y });
      document.querySelector<HTMLElement>(`[data-detail="${origin.key}"]`)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [detail]);

  const filteredMatchIds = useMemo(() => {
    const ids = new Set<string>();
    matches.forEach(m => {
      const locOk = filterLoc === 'all' || norm(m.location ?? '') === norm(filterLoc);
      const compOk = filterComp === 'all' || norm(m.competition ?? '') === norm(filterComp);
      if (locOk && compOk) ids.add(m.id);
    });
    return ids;
  }, [matches, filterLoc, filterComp]);

  const filteredMatches = useMemo(() => matches.filter(m => filteredMatchIds.has(m.id)), [matches, filteredMatchIds]);

  const sheetPlayerIds = useMemo(
    () => Array.from(new Set(matches.flatMap(m => parseMatchPlayers(m).map(p => p.id).filter(Boolean)))),
    [matches]
  );

  const teamStats = useMemo(() => {
    const played = filteredMatches.length;
    // score_team/score_opponent valent 0 par défaut (colonnes NOT NULL) sur un
    // match pas encore joué : ce filtre ne les excluait jamais. Seule la date
    // de coup d'envoi distingue un résultat réel d'un match à venir.
    const withScore = filteredMatches.filter(m => new Date(m.date as string).getTime() <= Date.now());
    const wins = withScore.filter(m => (m.score_team as number) > (m.score_opponent as number)).length;
    const draws = withScore.filter(m => (m.score_team as number) === (m.score_opponent as number)).length;
    const losses = withScore.length - wins - draws;
    const goalsFor = withScore.reduce((s, m) => s + ((m.score_team as number) ?? 0), 0);
    const goalsAgainst = withScore.reduce((s, m) => s + ((m.score_opponent as number) ?? 0), 0);
    const cleanSheets = withScore.filter(m => (m.score_opponent as number) === 0).length;
    const winRate = withScore.length > 0 ? Math.round((wins / withScore.length) * 100) : 0;

    const form = [...withScore]
      .sort((a, b) => new Date(String(b.date)).getTime() - new Date(String(a.date)).getTime())
      .slice(0, 5)
      .map(m => {
        const t = m.score_team as number, o = m.score_opponent as number;
        return t > o ? 'W' : t < o ? 'L' : 'D';
      });

    return { played, wins, draws, losses, goalsFor, goalsAgainst, cleanSheets, winRate, form };
  }, [filteredMatches]);

  const avgRatingByPlayer = useMemo(() => {
    const acc = new Map<string, { sum: number; n: number }>();
    ratingRows.forEach(r => {
      if (!filteredMatchIds.has(r.match_id)) return;
      const cur = acc.get(r.player_id) ?? { sum: 0, n: 0 };
      cur.sum += r.rating;
      cur.n += 1;
      acc.set(r.player_id, cur);
    });
    const out = new Map<string, number>();
    acc.forEach((v, k) => out.set(k, v.sum / v.n));
    return out;
  }, [ratingRows, filteredMatchIds]);

  const playerStatsList = useMemo(
    () => buildPlayerStats({ eventsByMatch, matches, filteredMatchIds, players: allPlayers, clubPlayerIds, avgRatingByPlayer }),
    [eventsByMatch, matches, filteredMatchIds, allPlayers, clubPlayerIds, avgRatingByPlayer]
  );

  // Un gardien ne se compare pas à un joueur de champ sur ces axes.
  const fieldPlayerStats = useMemo(() => {
    const goalkeepers = new Set(
      allPlayers.filter(p => (p.position ?? '').toLowerCase().startsWith('gardien')).map(p => p.id),
    );
    return playerStatsList.filter(p => !goalkeepers.has(p.playerId));
  }, [allPlayers, playerStatsList]);

  const goalsByType = useMemo(() => {
    const types = ['offensive', 'transition', 'cpa', 'superiority'] as const;
    const labels: Record<string, string> = { offensive: 'Phase offensive', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };
    const scored: Record<string, number> = Object.fromEntries(types.map(t => [t, 0]));
    const conceded: Record<string, number> = Object.fromEntries(types.map(t => [t, 0]));
    Object.entries(eventsByMatch).forEach(([matchId, events]) => {
      if (!filteredMatchIds.has(matchId)) return;
      events.forEach(ev => {
        const gt = (ev as unknown as { goal_type?: string | null }).goal_type;
        if (ev.event_type === 'goal' && gt && scored[gt] !== undefined) scored[gt]++;
        if (ev.event_type === 'opponent_goal' && gt && conceded[gt] !== undefined) conceded[gt]++;
      });
    });
    return types.map(t => ({ key: t, label: labels[t], scored: scored[t], conceded: conceded[t] }));
  }, [eventsByMatch, filteredMatchIds]);

  const insights = useMemo(() => generateInsights(playerStatsList, teamStats, goalsByType), [playerStatsList, teamStats, goalsByType]);

  const playerById = useMemo(() => new Map(allPlayers.map(p => [p.id, p])), [allPlayers]);

  const allComboStats = useMemo(
    () => computeAllComboStats(eventsByMatch, filteredMatchIds, playerById),
    [eventsByMatch, filteredMatchIds, playerById]
  );

  const comboInsightCards = useMemo(() => generateComboInsightCards(allComboStats, playerById), [allComboStats, playerById]);

  const dashboard = useMemo(
    () => buildTeamDashboard(filteredMatches, eventsByMatch, allPlayers),
    [filteredMatches, eventsByMatch, allPlayers]
  );
  const filteredEvents = useMemo(
    () => filteredMatches.flatMap(m => eventsByMatch[m.id] ?? []),
    [filteredMatches, eventsByMatch]
  );
  const signals = useMemo(() => buildSignals(dashboard, goalsByType), [dashboard, goalsByType]);

  const allInsights = useMemo(
    () => mergeInsights(signals, [...insights, ...comboInsightCards]),
    [signals, insights, comboInsightCards]
  );

  // ─── Empty states ────────────────────────────────────────────────────────

  if (!activeTeamId || !activeTeam) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 320 }}>
        <EmptyState icon={BarChart3} title="Aucune équipe sélectionnée" description="Choisissez une équipe depuis la sidebar." />
      </div>
    );
  }
  if (loading) {
    return (
      <div style={{ padding: theme.space.lg }}>
        <SkeletonStats />
      </div>
    );
  }

  const played = dashboard.matches.length;
  const average = (goals: number) => (played > 0 ? (goals / played).toFixed(1).replace('.', ',') : '—');

  const headline = [
    { label: 'Matchs', value: String(played) },
    { label: 'Bilan V-N-D', value: `${teamStats.wins}-${teamStats.draws}-${teamStats.losses}` },
    { label: 'Victoires', value: played > 0 ? `${teamStats.winRate} %` : '—' },
    { label: 'Marqués / match', value: average(teamStats.goalsFor) },
    { label: 'Encaissés / match', value: average(teamStats.goalsAgainst) },
  ];

  return (
    <div>
      {/* ── Bandeau : équipe, chiffres clés, filtres ── */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl px-4 py-2.5" style={{ backgroundColor: bp.brand, color: bp.onBrand }}>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-black leading-tight">{activeTeam.name}</h1>
          {teamStats.form.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1" title="Du plus récent au plus ancien">
              {teamStats.form.map((r, i) => (
                <span key={i} className="flex h-5 w-5 items-center justify-center rounded text-xs font-bold" style={{ background: r === 'W' ? c.positive.fill : r === 'D' ? c.warning.fill : c.negative.fill, color: c.text.onFill }}>
                  {r === 'W' ? 'V' : r === 'D' ? 'N' : 'D'}
                </span>
              ))}
              <span className="ml-1 text-xs" style={{ color: bp.onBrandMuted }}>récent à gauche</span>
            </div>
          )}
        </div>
        <dl className="m-0 flex flex-wrap gap-x-3 gap-y-2 2xl:gap-x-6">
          {headline.map(k => (
            <div key={k.label} className="flex flex-col-reverse text-center">
              <dt className="text-xs" style={{ color: bp.onBrandMuted }}>{k.label}</dt>
              <dd className="m-0 text-lg font-bold leading-tight tabular-nums">{k.value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-1.5">
          <BandFilter label="Compétition" options={COMPETITION_FILTERS} active={filterComp} onSelect={setFilterComp} allLabel="Toutes" />
          <BandFilter label="Lieu" options={LOCATION_FILTERS} active={filterLoc} onSelect={setFilterLoc} allLabel="Tous" />
        </div>
      </div>

      {matches.length === 0 ? (
        <Card>
          <EmptyState icon={BarChart3} title="Aucun match enregistré" description="Créez un match dans le Calendrier, puis suivez-le en direct pour générer des statistiques." compact />
        </Card>
      ) : detail ? (
        <DetailShell detail={detail} onSelect={setDetail}>
          {detail === 'matches' && <SeasonDetail data={dashboard} />}
          {detail === 'insights' && <InsightsDetail insights={allInsights} onOpen={setDetail} />}
          {detail === 'periods' && <PeriodsDetail data={dashboard} matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} />}
          {detail === 'types' && <TypesDetail data={dashboard} goalsByType={goalsByType} />}
          {detail === 'efficiency' && <EfficiencyDetail data={dashboard} playerById={playerById} />}
          {detail === 'shots' && <ShotZonesDetail events={filteredEvents} />}
          {detail === 'players' && (
            <PlayersDetail
              players={playerStatsList}
              fieldPlayers={fieldPlayerStats}
              matches={filteredMatches}
              eventsByMatch={eventsByMatch}
              filteredMatchIds={filteredMatchIds}
              clubTraining={isSeniorTeam(activeTeam) ? { teamId: activeTeam.id, canEdit: canEditActiveTeam, sheetPlayerIds } : null}
            />
          )}
          {detail === 'combos' && <CombosDetail combos={allComboStats} playerById={playerById} />}
          {detail === 'scenarios' && <ScenariosDetail data={dashboard} />}
        </DetailShell>
      ) : (
        <AnalyticsDashboard
          data={dashboard}
          signals={signals}
          goalsByType={goalsByType}
          players={fieldPlayerStats}
          combos={allComboStats}
          playerById={playerById}
          events={filteredEvents}
          onOpen={openDetail}
        />
      )}
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────────

export function SectionHeader({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'warning' }) {
  const { theme } = useTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: theme.space.sm, paddingLeft: theme.space.lg, paddingTop: theme.space.lg, paddingBottom: theme.space.md }}>
      <div style={{ width: 3, height: 14, borderRadius: 2, backgroundColor: tone === 'warning' ? theme.colors.warning.default : theme.colors.accent.default }} />
      <Text variant="caption" tone="secondary" weight={700}>{label}</Text>
    </div>
  );
}

/** Filtre posé sur le bandeau de marque. */
function BandFilter({ label, options, active, onSelect, allLabel }: {
  label: string; options: readonly string[]; active: string; onSelect: (v: string) => void; allLabel: string;
}) {
  const { theme } = useTheme();
  const bp = fmPalette(theme.colors, theme.scheme);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(v => {
        const isActive = active === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(v)}
            className="min-h-7 rounded-full px-2 text-xs font-semibold transition-colors"
            style={{ background: isActive ? bp.onBrand : bp.onBrandFill, color: isActive ? bp.brand : bp.onBrand }}
          >
            {v === 'all' ? allLabel : v}
          </button>
        );
      })}
    </div>
  );
}

export function RecordPill({ value, label, color, labelColor }: { value: number; label: string; color: string; labelColor: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
      <Text variant="display" color={color} numeric>{value}</Text>
      <Text variant="caption" color={labelColor}>{label}</Text>
    </div>
  );
}

export function FilterRow({ label, options, active, onSelect, allLabel }: {
  label: string; options: string[]; active: string; onSelect: (v: string) => void; allLabel: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: theme.space.md, flexWrap: 'wrap' }}>
      <Text variant="caption" tone="tertiary" weight={600} style={{ minWidth: 76 } as React.CSSProperties}>{label}</Text>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flex: 1 }}>
        {options.map(v => {
          const isActive = active === v;
          const chipLabel = v === 'all' ? allLabel : v;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onSelect(v)}
              style={{
                minHeight: 32, padding: `${theme.space.xs}px ${theme.space.md}px`, borderRadius: theme.radius.sm,
                border: `1px solid ${isActive ? c.accent.default : c.border.subtle}`,
                backgroundColor: isActive ? c.accent.subtle : c.bg.sunken, cursor: 'pointer',
              }}
            >
              <Text variant="caption" tone={isActive ? 'accent' : 'secondary'} weight={600}>{chipLabel}</Text>
            </button>
          );
        })}
      </div>
    </div>
  );
}
