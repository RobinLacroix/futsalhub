'use client';

/** Espace joueur, « Ma fiche » : ses chiffres match par match. */
import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useTheme } from '../../contexts/ThemeContext';
import {
  formatCards,
  formatLiveDetail,
  formatPlayTime,
  getPlayerMatchStats,
  type PlayerMatchFilter,
  type PlayerMatchStat,
} from '@/lib/services/playerMatchStatsService';

const PREVIEW = 5;

export function PlayerMatchList({ playerId, teamId, filter }: {
  playerId: string;
  teamId: string | null;
  filter: PlayerMatchFilter;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [matches, setMatches] = useState<PlayerMatchStat[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setMatches(null);
    setFailed(false);
    setExpanded(false);
    if (!teamId) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    // Sans saison, comme les totaux affichés juste au-dessus : les lignes doivent retomber dessus.
    getPlayerMatchStats(playerId, teamId, filter)
      .then((rows) => { if (!cancelled) setMatches(rows); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [playerId, teamId, filter, attempt]);

  const linkClass = 'min-h-11 text-sm font-semibold underline';

  if (failed) {
    return (
      <p role="alert" className="text-sm" style={{ color: c.text.primary }}>
        Tes matchs ne se chargent pas.{' '}
        <button type="button" className={linkClass} onClick={() => setAttempt((n) => n + 1)}>Réessayer</button>
      </p>
    );
  }
  if (!matches) return <p className="text-sm" style={{ color: c.text.secondary }}>Chargement…</p>;
  if (matches.length === 0) {
    return <p className="py-4 text-center text-sm" style={{ color: c.text.tertiary }}>Aucun match pour l&apos;instant.</p>;
  }

  const visible = expanded ? matches : matches.slice(0, PREVIEW);
  return (
    <>
      <ul className="m-0 list-none p-0">
        {visible.map((m, i) => {
          const detail = formatLiveDetail(m);
          const cells = [
            { label: 'Temps', value: formatPlayTime(m.timePlayed) },
            { label: 'Buts', value: m.goals },
            { label: 'Passes déc.', value: m.assists },
            { label: 'Cartons', value: formatCards(m) },
          ];
          return (
            <li
              key={m.matchId}
              className="flex flex-col gap-2 py-3"
              style={{ borderTop: i > 0 ? `1px solid ${c.border.subtle}` : undefined }}
            >
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-sm font-bold" style={{ color: c.text.primary }}>{m.opponent}</p>
                  <p className="m-0 text-xs" style={{ color: c.text.tertiary }}>
                    {format(parseISO(m.date), 'EEE d MMM yyyy', { locale: fr })}{m.competition ? ` · ${m.competition}` : ''}
                  </p>
                </div>
                {m.mvp && (
                  <span className="rounded px-2 py-0.5 text-xs font-bold" style={{ background: c.positive.subtle, color: c.positive.default }}>MVP</span>
                )}
                <span className="text-base font-bold tabular-nums" style={{ color: c.text.primary }}>
                  {m.scoreTeam !== null && m.scoreOpponent !== null ? `${m.scoreTeam} - ${m.scoreOpponent}` : '—'}
                </span>
              </div>
              <dl className="m-0 grid grid-cols-4 rounded-lg py-2 text-center" style={{ background: c.bg.sunken }}>
                {cells.map((s) => (
                  <div key={s.label} className="flex flex-col-reverse px-1">
                    <dt className="text-xs" style={{ color: c.text.tertiary }}>{s.label}</dt>
                    <dd className="m-0 text-sm font-bold tabular-nums" style={{ color: c.text.primary }}>{s.value}</dd>
                  </div>
                ))}
              </dl>
              {detail && <p className="m-0 text-xs" style={{ color: c.text.secondary }}>{detail}</p>}
            </li>
          );
        })}
      </ul>
      {matches.length > PREVIEW && (
        <button type="button" className={linkClass} style={{ color: c.text.primary }} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Réduire' : `Voir les ${matches.length} matchs`}
        </button>
      )}
    </>
  );
}
