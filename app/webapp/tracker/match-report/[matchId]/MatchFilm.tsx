/**
 * Film du match : tirs, buts, pertes et cartons minute par minute, et dessous les
 * relais de chaque joueur sur la même échelle. Choisir un joueur isole ce qui s'est
 * passé avec lui sur le terrain.
 */
'use client';

import { useState } from 'react';
import { REPORT_GOAL_LABELS, minuteOf, type FilmGoal, type FilmMark, type MatchReport } from '@/lib/matchReport';
import { useTheme } from '../../../contexts/ThemeContext';
import { useSides } from '../../../manager/analytics/AnalyticsDashboard';
import { abbrevName } from '../../../manager/analytics/playerStats';

const HEIGHT = 128;
const MID = HEIGHT / 2;
const TALL = 24;
const SHORT = 12;
/** Sous cet écart, deux scores voisins se chevauchent : le second passe une ligne plus loin. */
const LABEL_GAP = 0.06;
/** Téléphone : la frise prend toute la largeur, sous le nom et les chiffres. */
const ROW = 'grid w-full grid-cols-[minmax(0,1fr)_2.4rem_2.6rem] items-center gap-x-2 sm:grid-cols-[8rem_minmax(0,1fr)_2.5rem_2.75rem_3.25rem]';

const TRACK = 'order-last col-span-3 sm:order-none sm:col-span-1';

export function MatchFilm({ report }: { report: MatchReport }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const nameById = new Map(report.players.map((p) => [p.id, abbrevName(p.name)]));
  const selected = report.players.find((p) => p.id === selectedId) ?? null;
  const left = (at: number) => `${(at / report.duration) * 100}%`;
  const dim = ({ onField }: { onField: string[] }) => (selected && !onField.includes(selected.id) ? 0.12 : 1);

  const describeGoal = (g: FilmGoal) => [
    `${minuteOf(g.at)} ${g.side === 'us' ? 'But' : 'But encaissé'}, ${g.score}`,
    g.scorerId && nameById.get(g.scorerId), g.assistId && `passe de ${nameById.get(g.assistId)}`, g.type && REPORT_GOAL_LABELS[g.type].toLowerCase(),
  ].filter(Boolean).join(', ');
  const KIND: Record<FilmMark['kind'], string> = { on: 'Tir cadré', off: 'Tir non cadré', loss: 'Perte', recovery: 'Récupération', yellow: 'Carton jaune', red: 'Carton rouge' };
  const describeMark = (m: FilmMark) => `${minuteOf(m.at)} ${KIND[m.kind]}${m.side === 'them' ? ' adverse' : ''}${m.playerId ? `, ${nameById.get(m.playerId) ?? ''}` : ''}`;
  const status = hovered ?? (selected
    ? `${abbrevName(selected.name)} sur le terrain : ${Math.round(selected.seconds / 60)} min, buts ${selected.goalsFor}-${selected.goalsAgainst}, tirs ${selected.shotsFor} à ${selected.shotsAgainst}.`
    : 'Choisis un joueur pour isoler ses relais, ou survole une action pour la lire.');

  /** Décale les scores trop proches, côté par côté. */
  const levels = new Map<string, number>();
  for (const side of ['us', 'them'] as const) {
    let last = -1; let level = 0;
    for (const g of report.goals.filter((x) => x.side === side)) {
      level = last >= 0 && (g.at - last) / report.duration < LABEL_GAP ? (level + 1) % 2 : 0;
      levels.set(g.id, level);
      last = g.at;
    }
  }

  return (
    <div className="grid gap-1.5">
      <div className={ROW}>
        <div className="hidden flex-col justify-around self-stretch text-xs font-semibold sm:flex"><span>Nous</span><span>Adversaire</span></div>
        <div className={`relative ${TRACK}`} style={{ height: HEIGHT }} role="img" aria-label={`Frise du match. ${report.goals.map(describeGoal).join('. ')}`}>
          <span className="absolute inset-x-0" style={{ top: MID, borderTop: `1px solid ${c.border.strong}` }} />
          <span className="absolute inset-y-0 border-l border-dashed" style={{ left: left(report.halfTime), borderColor: c.text.tertiary }} />
          {report.marks.map((m) => {
            const shot = m.kind === 'on' || m.kind === 'off';
            const over = { onMouseEnter: () => setHovered(describeMark(m)), onMouseLeave: () => setHovered(null) };
            if (shot) {
              const h = m.kind === 'on' ? TALL : SHORT;
              return (
                <span key={m.id} {...over} className="absolute flex w-2.5 -translate-x-1/2 justify-center" style={{ left: left(m.at), height: h, top: m.side === 'us' ? MID - 3 - h : MID + 4, opacity: dim(m) }}>
                  <span className="h-full w-[3px] rounded-sm" style={{ background: m.side === 'us' ? us : them }} />
                </span>
              );
            }
            if (m.kind === 'recovery') return null;
            return (
              <span key={m.id} {...over} className="absolute z-[1] flex h-3 w-3 -translate-x-1/2 -translate-y-1/2 items-center justify-center text-[11px] font-black leading-none" style={{ left: left(m.at), top: MID, opacity: dim(m), color: c.text.primary, background: c.bg.surface, borderRadius: 2 }}>
                {m.kind === 'loss' ? '×' : <span className="h-2.5 w-2 rounded-[1px]" style={{ background: m.kind === 'yellow' ? c.warning.default : c.negative.default }} />}
              </span>
            );
          })}
          {report.goals.map((g) => {
            const y = g.side === 'us' ? MID - 3 - TALL - 4 : MID + 4 + TALL + 4;
            const shift = (levels.get(g.id) ?? 0) * 13;
            return (
              <span key={g.id} onMouseEnter={() => setHovered(describeGoal(g))} onMouseLeave={() => setHovered(null)} className="absolute z-[2] -translate-x-1/2" style={{ left: left(g.at), top: 0, height: HEIGHT, width: 18, pointerEvents: 'none', opacity: dim(g) }}>
                <span className="pointer-events-auto absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ top: y, background: g.side === 'us' ? us : them, border: `2px solid ${c.bg.surface}` }} />
                <b className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs leading-none tabular-nums" style={{ background: c.bg.surface, top: g.side === 'us' ? y - 20 - shift : y + 9 + shift }}>{g.score}</b>
              </span>
            );
          })}
        </div>
        <span className="hidden sm:block" /><span className="hidden sm:block" /><span className="hidden sm:block" />
      </div>

      <div className={`${ROW} text-xs`} style={{ color: c.text.secondary }}>
        <span />
        <span className={`relative h-5 ${TRACK}`}>
          {[0, 1].map((i) => {
            const center = i === 0 ? report.halfTime / 2 : (report.halfTime + report.duration) / 2;
            return <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: left(center) }}>{i === 0 ? '1re période' : '2e période'}</span>;
          })}
        </span>
        <span className="text-right">Min</span><span className="text-right" title="Buts marqués et encaissés, joueur sur le terrain">B+/B-</span><span className="hidden text-right sm:block" title="Tirs pour et contre, joueur sur le terrain">Tirs</span>
      </div>

      <div className="grid gap-px">
        {report.players.map((p) => {
          const active = p.id === selectedId;
          return (
            <button
              key={p.id} type="button" aria-pressed={active} onClick={() => setSelectedId(active ? null : p.id)}
              className={`${ROW} rounded py-0.5 text-left text-[13px] leading-5 hover:bg-black/5 focus-visible:outline focus-visible:outline-2`}
              style={{ opacity: selected && !active ? 0.4 : 1 }}
            >
              <span className={`truncate ${active ? 'font-bold' : ''}`}>{abbrevName(p.name)}</span>
              <span className={`relative h-3 rounded-sm ${TRACK}`} style={{ background: c.bg.sunken }}>
                {p.stints.map((s) => (
                  <span key={s.start} className="absolute h-3 rounded-sm" style={{ left: left(s.start), width: `max(3px, calc(${((s.end - s.start) / report.duration) * 100}% - 1px))`, background: p.keeper ? c.neutralData : us, opacity: active ? 1 : 0.6 }} />
                ))}
              </span>
              <span className="text-right tabular-nums">{Math.round(p.seconds / 60)}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{p.goalsFor}-{p.goalsAgainst}</span>
              <span className="hidden whitespace-nowrap text-right tabular-nums sm:block" style={{ color: c.text.secondary }}>{p.shotsFor}-{p.shotsAgainst}</span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="min-h-5 text-[13px]" style={{ color: c.text.secondary }}>{status}</p>
    </div>
  );
}

export function FilmLegend() {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const bar = (color: string, h: number) => <span aria-hidden className="w-[3px] rounded-sm" style={{ height: h, background: color }} />;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: c.text.secondary }}>
      <span className="inline-flex items-center gap-1.5">{bar(us, 12)}{bar(them, 12)}Cadré</span>
      <span className="inline-flex items-center gap-1.5">{bar(us, 6)}{bar(them, 6)}Non cadré</span>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: us }} /><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: them }} />But</span>
      <span className="inline-flex items-center gap-1"><b aria-hidden>×</b>Perte</span>
    </span>
  );
}
