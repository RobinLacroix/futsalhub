/** Section Joueurs de l'Analyse : un sous-onglet par question, le tableau en premier. */
'use client';

import { useMemo, useState } from 'react';
import { Goal, RefreshCw, Share2, Star, Target, TrendingUp } from 'lucide-react';
import { dataColor, type Theme } from '@/lib/design/tokens';
import type { Match, MatchEvent } from '@/types';
import { PlayerLink } from '../../components/PlayerLink';
import { useTheme } from '../../contexts/ThemeContext';
import { useUrlTab } from '../../hooks/useUrlTab';
import { totalShots } from './aggregate';
import { ClubTrainingSection } from './ClubTrainingSection';
import { Panel, Segmented } from './DetailShell';
import { PlayerScatter } from './PlayerScatter';
import { abbrevName, type PlayerStats } from './playerStats';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { PlayingTimeTrendChart } from './PlayingTimeTrendChart';
import { Card, EmptyState, Text } from './ui';

type IconType = typeof Goal;

const TABS = ['stats', 'tops', 'compare', 'time', 'club'] as const;
type PlayersTab = (typeof TABS)[number];
const TAB_LABELS: Record<PlayersTab, string> = {
  stats: 'Statistiques', tops: 'Classements', compare: 'Comparer', time: 'Temps de jeu', club: 'Formation du club',
};

export interface PlayersDetailProps {
  players: PlayerStats[];
  fieldPlayers: PlayerStats[];
  matches: Match[];
  eventsByMatch: Record<string, MatchEvent[]>;
  filteredMatchIds: Set<string>;
  /** Équipe senior seulement : suivi des joueurs formés au club. */
  clubTraining: { teamId: string; canEdit: boolean; sheetPlayerIds: string[] } | null;
}

export function PlayersDetail(props: PlayersDetailProps) {
  const { players, fieldPlayers, matches, eventsByMatch, filteredMatchIds, clubTraining } = props;
  const { space } = useTheme().theme;
  const [saved, setTab] = useUrlTab<PlayersTab>('joueurs', TABS, 'stats');
  const tab = saved === 'club' && !clubTraining ? 'stats' : saved;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Segmented
          label="Vue des joueurs" value={tab} onChange={setTab}
          options={TABS.filter((key) => key !== 'club' || clubTraining).map((key) => ({ key, label: TAB_LABELS[key] }))}
        />
      </div>
      {tab === 'stats' && (
        <PlayerStatsPanel rows={players} emptyDescription={filteredMatchIds.size === 0 ? 'Aucun match ne correspond aux filtres.' : 'Aucun match enregistré avec le Tracker.'} />
      )}
      {tab === 'tops' && <Tops players={players} />}
      {tab === 'compare' && <PlayerScatter rows={fieldPlayers} />}
      {tab === 'time' && <PlayingTime players={players} matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} />}
      {tab === 'club' && clubTraining && (
        // La section porte ses propres marges latérales, prévues pour une page pleine largeur.
        <div style={{ margin: `0 -${space.lg}px` }}>
          <ClubTrainingSection key={clubTraining.teamId} {...clubTraining} matches={matches} eventsByMatch={eventsByMatch} />
        </div>
      )}
    </div>
  );
}

// ─── Classements ──────────────────────────────────────────────────────────────

const TOP = 5;
/** Sous ce nombre de tirs, un but suffit à classer un joueur premier. */
const MIN_SHOTS = 10;

interface TopItem { playerId: string; name: string; value: string; sub?: string; valueColor?: string }

function topItems(players: PlayerStats[], score: (p: PlayerStats) => number, format: (p: PlayerStats) => Omit<TopItem, 'playerId' | 'name'>): TopItem[] {
  return players
    .filter((p) => score(p) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, TOP)
    .map((p) => ({ playerId: p.playerId, name: abbrevName(p.playerName), ...format(p) }));
}

const ratingColor = (theme: Theme, rating: number) => dataColor(theme, rating, 5, 1.5);

function Tops({ players }: { players: PlayerStats[] }) {
  const { theme } = useTheme();
  const series = theme.colors.chartSeries;
  const rate = (p: PlayerStats) => Math.round((p.goals / totalShots(p)) * 100);
  const lists: { title: string; Icon: IconType; items: TopItem[] }[] = [
    { title: 'Meilleures notes', Icon: Star, items: topItems(players, (p) => p.avgRating ?? 0, (p) => ({ value: (p.avgRating ?? 0).toFixed(1).replace('.', ','), valueColor: ratingColor(theme, p.avgRating ?? 0) })) },
    { title: 'Buteurs', Icon: Goal, items: topItems(players, (p) => p.goals, (p) => ({ value: String(p.goals) })) },
    { title: 'Passes décisives', Icon: Share2, items: topItems(players, (p) => p.assist, (p) => ({ value: String(p.assist) })) },
    { title: 'Récupérations', Icon: RefreshCw, items: topItems(players, (p) => p.recovery, (p) => ({ value: String(p.recovery) })) },
    { title: '+/- buts', Icon: TrendingUp, items: topItems(players, (p) => p.plusMinusGoals, (p) => ({ value: `+${p.plusMinusGoals}` })) },
    {
      title: `Efficacité au tir (${MIN_SHOTS} tirs et plus)`, Icon: Target,
      items: topItems(players.filter((p) => totalShots(p) >= MIN_SHOTS), rate, (p) => ({ value: `${rate(p)} %`, sub: `${p.goals} sur ${totalShots(p)}` })),
    },
  ];
  if (players.length === 0) return <EmptyState icon={Star} title="Aucune statistique" description="Aucun joueur sur cette sélection." compact />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {lists.map((list, i) => <TopList key={list.title} {...list} color={series[i]} />)}
    </div>
  );
}

function TopList({ title, Icon, color, items }: { title: string; Icon: IconType; color: string; items: TopItem[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Card style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold" style={{ color: c.text.primary }}>
        <Icon size={16} color={color} aria-hidden />{title}
      </h3>
      {items.length === 0 ? <Text variant="caption" tone="secondary">Pas encore de données</Text> : (
        <ol className="m-0 list-none p-0 text-sm tabular-nums">
          {items.map((item, i) => (
            <li key={item.playerId} className="flex items-center gap-2 py-1.5" style={{ borderTop: i > 0 ? `1px solid ${c.border.subtle}` : undefined, color: c.text.primary }}>
              <span className="w-4 shrink-0 text-xs" style={{ color: c.text.secondary }}>{i + 1}</span>
              <span className={`min-w-0 flex-1 truncate ${i === 0 ? 'font-bold' : ''}`}><PlayerLink playerId={item.playerId}>{item.name}</PlayerLink></span>
              {item.sub && <span className="text-xs" style={{ color: c.text.secondary }}>{item.sub}</span>}
              <b style={{ color: item.valueColor }}>{item.value}</b>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

// ─── Temps de jeu ─────────────────────────────────────────────────────────────

function PlayingTime({ players, matches, eventsByMatch, filteredMatchIds }: Pick<PlayersDetailProps, 'players' | 'matches' | 'eventsByMatch' | 'filteredMatchIds'>) {
  const c = useTheme().theme.colors;
  const [picked, setPicked] = useState('');
  const ranked = useMemo(() => players.filter((p) => p.totalTimeSeconds > 0).sort((a, b) => b.totalTimeSeconds - a.totalTimeSeconds), [players]);
  if (ranked.length === 0) return <EmptyState icon={RefreshCw} title="Aucun temps de jeu" description="Aucun match suivi en direct sur cette sélection." compact />;
  const selected = ranked.find((p) => p.playerId === picked) ?? ranked[0];
  const max = ranked[0].totalTimeSeconds;
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(280px,2fr)_3fr]">
      <Panel title="Temps de jeu total" hint="minutes, par match joué">
        <ul className="m-0 flex list-none flex-col p-0 text-sm tabular-nums">
          {ranked.map((p) => {
            const active = p.playerId === selected.playerId;
            return (
              <li key={p.playerId}>
                <button
                  type="button" aria-pressed={active} onClick={() => setPicked(p.playerId)}
                  className="grid min-h-8 w-full grid-cols-[8.5rem_1fr_2.5rem_2.5rem] items-center gap-2 rounded-md px-2 text-left"
                  style={{ background: active ? c.accent.subtle : undefined, color: active ? c.accent.default : c.text.primary, fontWeight: active ? 700 : 400 }}
                >
                  <span className="truncate">{abbrevName(p.playerName)}</span>
                  <span className="h-1.5 overflow-hidden rounded-full" style={{ background: c.bg.sunken }}>
                    <span className="block h-full rounded-full" style={{ width: `${(p.totalTimeSeconds / max) * 100}%`, background: c.chartSeries[0] }} />
                  </span>
                  <span className="text-right">{Math.round(p.totalTimeSeconds / 60)}</span>
                  <span className="text-right" style={{ color: c.text.secondary }}>{Math.round(p.totalTimeSeconds / 60 / Math.max(1, p.matchesPlayed))}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title={selected.playerName} hint={<PlayerLink playerId={selected.playerId} className="underline">Voir sa fiche</PlayerLink>}>
        <PlayingTimeTrendChart matches={matches} eventsByMatch={eventsByMatch} filteredMatchIds={filteredMatchIds} playerId={selected.playerId} />
      </Panel>
    </div>
  );
}
