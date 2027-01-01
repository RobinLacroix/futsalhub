/** Briques de séance de l'Effectif : présence, assiduité, thèmes. Chacune ouvre son détail. */
'use client';

import { useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { DashboardTile } from '../../components/DashboardTile';
import { DetailDialog } from '../../components/DetailDialog';
import { PlayerLink } from '../../components/PlayerLink';
import type { SessionPoint, SquadSessions } from './sessionStats';

type Detail = 'presence' | 'assiduite' | 'themes';
const TITLES: Record<Detail, string> = { presence: 'Présence en séance', assiduite: 'Assiduité', themes: 'Thèmes travaillés' };
const MAX_THEMES = 6;

interface SquadMember { id: string; first_name: string; last_name: string }

export function SquadSessionTiles({ sessions, players, state }: {
  sessions: SquadSessions;
  players: SquadMember[];
  state: 'loading' | 'ready' | 'error';
}) {
  const c = useTheme().theme.colors;
  const [detail, setDetail] = useState<Detail | null>(null);
  const { history, average, themes, byPlayer } = sessions;

  const rated = players
    .map((p) => ({ player: p, pct: byPlayer.get(p.id)?.attendance ?? null }))
    .filter((r): r is { player: SquadMember; pct: number } => r.pct !== null)
    .sort((a, b) => b.pct - a.pct);
  const groups = [
    { label: 'Piliers', range: '80 % et plus', color: c.positive.default, list: rated.filter((r) => r.pct >= 80) },
    { label: 'Irréguliers', range: '60 à 79 %', color: c.warning.default, list: rated.filter((r) => r.pct >= 60 && r.pct < 80) },
    { label: 'Souvent absents', range: 'moins de 60 %', color: c.negative.default, list: rated.filter((r) => r.pct < 60) },
  ];
  const muted = { color: c.text.secondary };
  const empty = (text: string) => <span className="py-4 text-sm" style={muted}>{state === 'loading' ? 'Chargement…' : state === 'error' ? 'Séances indisponibles, recharge la page.' : text}</span>;

  const themeBars = (list: typeof themes) => list.map((t) => (
    <span key={t.label} className="block">
      <span className="flex justify-between gap-2 text-[13px]"><span className="truncate">{t.label}</span><b className="tabular-nums">{t.count}</b></span>
      <span aria-hidden className="mt-1 block h-1.5 rounded-r-full" style={{ width: `${(t.count / themes[0].count) * 100}%`, background: c.chartSeries[0] }} />
    </span>
  ));

  return (
    <div className="grid content-start gap-2 md:grid-cols-3 lg:grid-cols-1">
      <DashboardTile title={TITLES.presence} hint="saison" onOpen={() => setDetail('presence')}>
        {average === null ? empty('Aucune séance avec présences') : (
          <>
            <span className="flex items-baseline gap-1.5"><b className="text-2xl tabular-nums">{average.toFixed(1).replace('.', ',')}</b><span className="text-xs" style={muted}>présents par séance</span></span>
            <AttendanceSpark points={history} average={average} />
          </>
        )}
      </DashboardTile>

      <DashboardTile title={TITLES.assiduite} hint={rated.length > 0 ? `${rated.length} joueur${rated.length > 1 ? 's' : ''}` : undefined} onOpen={() => setDetail('assiduite')}>
        {rated.length === 0 ? empty('Aucune présence saisie') : (
          <>
            <span aria-hidden className="my-1 flex h-2 gap-0.5">
              {groups.map((g) => g.list.length > 0 && <span key={g.label} className="rounded-sm" style={{ flex: g.list.length, background: g.color }} />)}
            </span>
            {groups.map((g) => (
              <span key={g.label} className="flex items-center gap-2 text-[13px]">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-sm" style={{ background: g.color }} />
                {g.label}<span className="text-xs" style={muted}>{g.range}</span>
                <b className="ml-auto tabular-nums">{g.list.length}</b>
              </span>
            ))}
          </>
        )}
      </DashboardTile>

      <DashboardTile title={TITLES.themes} hint={themes.length > MAX_THEMES ? `${MAX_THEMES} sur ${themes.length}` : undefined} onOpen={() => setDetail('themes')}>
        {themes.length === 0 ? empty('Aucun thème renseigné') : <span className="grid gap-2">{themeBars(themes.slice(0, MAX_THEMES))}</span>}
      </DashboardTile>

      {detail && (
        <DetailDialog title={TITLES[detail]} colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={() => setDetail(null)}>
          {detail === 'presence' && (history.length === 0 ? empty('Aucune séance avec présences') : (
            <>
              <p className="mb-3 text-sm" style={muted}>Joueurs présents à chaque séance, invités compris.</p>
              <AttendanceBars points={history} />
            </>
          ))}
          {detail === 'assiduite' && (rated.length === 0 ? empty('Aucune présence saisie') : (
            <div className="grid gap-5">
              {groups.map((g) => g.list.length > 0 && (
                <section key={g.label}>
                  <h3 className="mb-2 text-sm font-semibold"><span style={{ color: g.color }}>{g.label}</span> <span style={muted}>{g.range}, {g.list.length}</span></h3>
                  <div className="flex flex-wrap gap-2">
                    {g.list.map(({ player, pct }) => (
                      <span key={player.id} className="rounded-lg px-2.5 py-1 text-sm" style={{ background: c.bg.surface, border: `1px solid ${c.border.strong}` }}>
                        <PlayerLink playerId={player.id}>{player.first_name} {player.last_name}</PlayerLink> <b className="tabular-nums" style={{ color: g.color }}>{pct} %</b>
                      </span>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ))}
          {detail === 'themes' && (themes.length === 0 ? empty('Aucun thème renseigné') : <div className="grid gap-3">{themeBars(themes)}</div>)}
        </DetailDialog>
      )}
    </div>
  );
}

/** Courbe de la saison, moyenne en pointillé. */
function AttendanceSpark({ points, average }: { points: SessionPoint[]; average: number }) {
  const c = useTheme().theme.colors;
  const W = 300, H = 84, PAD = 6;
  const counts = points.map((p) => p.count);
  const min = Math.min(...counts), max = Math.max(...counts);
  const x = (i: number) => (points.length === 1 ? W / 2 : PAD + (i / (points.length - 1)) * (W - 2 * PAD));
  const y = (v: number) => (max === min ? H / 2 : H - PAD - ((v - min) / (max - min)) * (H - 2 * PAD));
  const last = points.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`De ${min} à ${max} présents sur ${points.length} séances, ${counts[last]} à la dernière`}>
      <line x1={0} x2={W} y1={y(average)} y2={y(average)} stroke={c.text.tertiary} strokeDasharray="3 3" />
      <polyline points={points.map((p, i) => `${x(i)},${y(p.count)}`).join(' ')} fill="none" stroke={c.chartSeries[1]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(counts[last])} r={3.5} fill={c.chartSeries[1]} />
    </svg>
  );
}

function AttendanceBars({ points }: { points: SessionPoint[] }) {
  const c = useTheme().theme.colors;
  const max = Math.max(...points.map((p) => p.count), 1);
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex items-end gap-1" style={{ minWidth: points.length * 34 }}>
        {points.map((p) => (
          <div key={p.id} className="flex flex-1 flex-col items-center gap-1 text-xs tabular-nums">
            <b>{p.count}</b>
            <span aria-hidden className="w-full max-w-7 rounded-t" style={{ height: Math.max(2, (p.count / max) * 180), background: c.chartSeries[1] }} />
            <span style={{ color: c.text.secondary }}>{p.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
