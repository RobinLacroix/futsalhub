/**
 * Accueil staff : la prochaine échéance, ce qui demande une action, l'état du groupe.
 * Chaque brique ouvre la page ou le détail correspondant.
 */
'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AVAILABILITY_META, GROUP_LABELS, GROUP_ORDER, countByGroup, groupOf, infirmary, resolveRoster, type AvailabilityGroup, type AvailabilityRow } from '@/lib/availability';
import { zoneLabel } from '@/lib/painMap';
import type { MatchPlayerRating, Player } from '@/types';
import { useActiveTeam } from '../../hooks/useActiveTeam';
import { useUrlTab } from '../../hooks/useUrlTab';
import { useTheme } from '../../contexts/ThemeContext';
import type { Team } from '../../contexts/ActiveTeamContext';
import { Empty, Figure, WellnessTile } from '../../manager/performance/components/PerformanceDashboard';
import { DashboardTile } from '../DashboardTile';
import { DetailDialog } from '../DetailDialog';
import { playerHref } from '../PlayerLink';
import { STAFF_NOTIFICATIONS, isOver, useHomeBriefing, type HomeBriefing, type HomeEvent, type HomeMatch } from './useHomeBriefing';

const CALENDAR = '/webapp/manager/calendar';
const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MUTED = 'rgba(255,255,255,0.75)';

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Jours calendaires entre deux dates. L'arrondi absorbe les changements d'heure. */
const daysBetween = (from: Date, to: Date) => Math.round((midnight(to).getTime() - midnight(from).getTime()) / DAY);
const time = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const shortDay = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const longDay = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const decimal = (v: number) => v.toFixed(1).replace('.', ',');
/** Le texte d'une douleur déclarée contient l'identifiant de la zone (« knee_l ») : on affiche son nom. */
const readable = (body: string) => body.replace(/\b[a-z]+(?:_[a-z]+)*\b/g, zoneLabel);
const eventHref = (id: string) => `${CALENDAR}?evenement=${id}`;

function relativeDay(date: Date, now = new Date()): string {
  const d = daysBetween(now, date);
  if (d === 0) return "aujourd'hui";
  if (d === 1) return 'demain';
  if (d === -1) return 'hier';
  return d > 0 ? `dans ${d} jours` : `il y a ${-d} jours`;
}

type Result = 'V' | 'N' | 'D';
const resultOf = (m: HomeMatch): Result => (m.score_team > m.score_opponent ? 'V' : m.score_team < m.score_opponent ? 'D' : 'N');
const RESULT_LABELS: Record<Result, string> = { V: 'Victoire', N: 'Nul', D: 'Défaite' };
const matchTitle = (m: HomeMatch) => m.title || m.opponent_team || 'Match';

export function HomeDashboard({ team }: { team: Team }) {
  const router = useRouter();
  const c = useTheme().theme.colors;
  const briefing = useHomeBriefing(team);
  const [detail, setDetail] = useUrlTab<'notifications' | ''>('detail', ['notifications'], '', { history: true });
  const { loading, error, events, played } = briefing;

  return (
    <div className="w-full">
      <Band team={team} events={events} played={played} />
      {error ? (
        <Panel><p role="alert" className="text-sm" style={{ color: c.negative.default }}>Données indisponibles : {error}</p></Panel>
      ) : loading ? (
        <Panel><p role="status" className="py-10 text-center text-sm" style={{ color: c.text.secondary }}>Chargement…</p></Panel>
      ) : (
        <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)]">
          <div className="grid min-w-0 gap-2">
            <NextEventPanel events={events} players={briefing.players} availability={briefing.availability} />
            <div className="grid min-w-0 gap-2 md:grid-cols-2">
              <LastMatchTile match={played[0]} ratings={briefing.ratings} players={briefing.players} onOpen={() => router.push(played[0] ? `/webapp/tracker/match-report/${played[0].id}` : CALENDAR)} />
              <FormTile played={played} onOpen={() => router.push('/webapp/manager/analyse')} />
            </div>
          </div>
          <div className="grid min-w-0 gap-2 md:grid-cols-2 lg:grid-cols-1">
            <TodoTile notifications={briefing.notifications} onOpen={() => setDetail('notifications')} />
            <AvailabilityTile players={briefing.players} rows={briefing.availability} onOpen={() => router.push('/webapp/manager/performance?detail=disponibilite')} />
            {briefing.loadRows && <WellnessTile rows={briefing.loadRows} onOpen={() => router.push('/webapp/manager/performance?detail=charge')} />}
          </div>
        </div>
      )}
      {detail === 'notifications' && (
        <DetailDialog title="À traiter" colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={() => setDetail('')}>
          <NotificationsDetail notifications={briefing.notifications} onMarkRead={briefing.markNotificationsRead} />
        </DetailDialog>
      )}
    </div>
  );
}

function Panel({ children, label }: { children: ReactNode; label?: string }) {
  const c = useTheme().theme.colors;
  return <section aria-label={label} className="min-w-0 rounded-xl border px-4 py-3.5" style={{ background: c.bg.surface, borderColor: c.border.subtle, color: c.text.primary }}>{children}</section>;
}

/** Bandeau : où on en est aujourd'hui, et le bilan de la saison affichée. */
function Band({ team, events, played }: { team: Team; events: HomeEvent[]; played: HomeMatch[] }) {
  const now = new Date();
  const nextMatch = events.find((e) => e.kind === 'match' && !isOver(e.date));
  const today = capital(now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
  const toMatch = nextMatch ? daysBetween(now, nextMatch.date) : null;
  const phase = toMatch === null ? null : toMatch <= 0 ? 'jour de match' : `J-${toMatch} avant ${nextMatch!.title}`;
  const count = (r: Result) => played.filter((m) => resultOf(m) === r).length;
  const perMatch = (key: 'score_team' | 'score_opponent') => decimal(played.reduce((sum, m) => sum + (m[key] ?? 0), 0) / played.length);
  const figures: [string, string][] = played.length === 0 ? [] : [
    [`${count('V')}-${count('N')}-${count('D')}`, 'V-N-D'],
    [`${Math.round((count('V') / played.length) * 100)} %`, 'Victoires'],
    [perMatch('score_team'), 'Buts pour / match'],
    [perMatch('score_opponent'), 'Buts contre / match'],
  ];
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl px-4 py-3 text-white" style={{ background: '#1B2F52' }}>
      <div className="min-w-0">
        <h1 className="text-xl font-black leading-tight">{team.name}</h1>
        <p className="text-sm" style={{ color: MUTED }}>{[today, phase].filter(Boolean).join(', ')}</p>
      </div>
      {figures.length > 0 && (
        <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:w-auto sm:text-center md:ml-auto">
          {figures.map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs" style={{ color: MUTED }}>{label}</dt>
              <dd className="text-2xl font-bold leading-tight tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function Action({ href, primary, children }: { href: string; primary?: boolean; children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <Link
      href={href} className="inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-semibold hover:opacity-85"
      style={primary ? { background: c.accent.fill, borderColor: c.accent.fill, color: c.text.onFill } : { borderColor: c.border.strong, color: c.text.primary }}
    >
      {children}
    </Link>
  );
}

/** Le grand bloc : le prochain rendez-vous, match ou séance, et la semaine autour. */
function NextEventPanel({ events, players, availability }: { events: HomeEvent[]; players: Player[]; availability: AvailabilityRow[] | null }) {
  const c = useTheme().theme.colors;
  const { canEditActiveTeam } = useActiveTeam();
  const upcoming = events.filter((e) => !isOver(e.date));
  const next = upcoming[0];
  const nextMatch = upcoming.find((e) => e.kind === 'match');

  if (!next) {
    const last = events.at(-1);
    return (
      <Panel label="Prochaine échéance">
        <h2 className="text-sm font-semibold">Prochaine échéance</h2>
        <p className="mt-2 text-2xl font-bold">Rien de programmé</p>
        <p className="mt-1 text-sm" style={{ color: c.text.secondary }}>
          {last ? `Dernier rendez-vous : ${last.title}, ${relativeDay(last.date)}.` : 'Aucun match ni séance sur cette saison.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {canEditActiveTeam && <Action href="/webapp/library/sessions/new" primary>Nouvelle séance</Action>}
          {canEditActiveTeam && <Action href={`${CALENDAR}?nouveau=match`}>Nouveau match</Action>}
          {!canEditActiveTeam && <Action href={CALENDAR}>Ouvrir le calendrier</Action>}
        </div>
        <Week events={events} anchor={new Date()} />
      </Panel>
    );
  }

  const isMatch = next.kind === 'match';
  const today = daysBetween(new Date(), next.date) <= 0;
  return (
    <Panel label="Prochaine échéance">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-sm font-semibold">{isMatch ? 'Prochain match' : 'Prochaine séance'}</h2>
        <span className="text-sm font-semibold" style={{ color: c.accent.default }}>{capital(relativeDay(next.date))}, {time(next.date)}</span>
      </div>
      <p className="mt-2 text-2xl font-bold leading-tight [overflow-wrap:anywhere]">{next.title}</p>
      <p className="mt-1 text-sm" style={{ color: c.text.secondary }}>{[capital(longDay(next.date)), next.competition, next.location].filter(Boolean).join(' · ')}</p>
      <Convoked event={next} players={players} availability={availability} />
      <div className="mt-4 flex flex-wrap gap-2">
        {isMatch && today && canEditActiveTeam && <Action href="/webapp/tracker/matchrecorder" primary>Enregistrer le match</Action>}
        {!isMatch && canEditActiveTeam && (
          <Action href={`/webapp/library/sessions/${next.sessionId ?? 'new'}?entrainement=${next.id}`} primary>{next.sessionId ? 'Ouvrir la séance' : 'Préparer la séance'}</Action>
        )}
        <Action href={eventHref(next.id)} primary={canEditActiveTeam ? isMatch && !today : true}>{isMatch ? 'Voir le match' : canEditActiveTeam ? 'Présences' : 'Voir la séance'}</Action>
      </div>
      {nextMatch && nextMatch !== next && (
        <p className="mt-3 text-sm" style={{ color: c.text.secondary }}>
          Prochain match : <Link href={eventHref(nextMatch.id)} className="font-semibold underline-offset-2 hover:underline" style={{ color: c.text.primary }}>{nextMatch.title}</Link>, {relativeDay(nextMatch.date)}
        </p>
      )}
      <Week events={events} anchor={next.date} />
    </Panel>
  );
}

function groupTones(c: ReturnType<typeof useTheme>['theme']['colors']): Record<AvailabilityGroup, string> {
  return { apte: c.positive.default, reprise: c.warning.default, absent: c.negative.default };
}

/** Qui est convoqué et dans quel état. La base ne connaît pas de « confirmation » : on ne l'invente pas. */
function Convoked({ event, players, availability }: { event: HomeEvent; players: Player[]; availability: AvailabilityRow[] | null }) {
  const c = useTheme().theme.colors;
  const n = event.convokedIds.length;
  if (n === 0) return <p className="mt-4 text-sm font-semibold" style={{ color: c.warning.default }}>Aucun joueur convoqué pour l&apos;instant</p>;
  const tones = groupTones(c);
  const roster = new Map(players.map((p) => [p.id, p]));
  const resolved = resolveRoster(event.convokedIds.map((id) => roster.get(id) ?? { id, first_name: '', last_name: '' }), availability ?? []);
  const counts = countByGroup(resolved);
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 sm:gap-x-8">
      <Figure value={String(n)} label={n > 1 ? 'Convoqués' : 'Convoqué'} />
      {availability && GROUP_ORDER.map((group) => (
        <Figure key={group} value={String(counts[group])} label={GROUP_LABELS[group]} color={counts[group] > 0 ? tones[group] : undefined} />
      ))}
      {event.kind === 'training' && <Figure value={String(event.declaredOut)} label="Absences déclarées" color={event.declaredOut > 0 ? c.warning.default : undefined} />}
    </div>
  );
}

/** Du lundi au dimanche, la semaine du rendez-vous affiché. */
function Week({ events, anchor }: { events: HomeEvent[]; anchor: Date }) {
  const c = useTheme().theme.colors;
  const now = new Date();
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const days = WEEKDAYS.map((label, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return { label, date, events: events.filter((e) => daysBetween(date, e.date) === 0) };
  });
  return (
    <div className="mt-4 border-t pt-3" style={{ borderColor: c.border.subtle }}>
      <h3 className="mb-2 text-xs" style={{ color: c.text.secondary }}>Semaine du {shortDay(monday)}</h3>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] sm:text-xs">
        {days.map((day) => {
          const today = daysBetween(now, day.date) === 0;
          return (
            <div
              key={day.label} aria-current={today ? 'date' : undefined} className="min-w-0 rounded-lg border py-1.5"
              style={{ borderColor: today ? c.accent.default : 'transparent', background: day.events.length > 0 ? c.bg.sunken : undefined }}
            >
              <span className="block" style={{ color: day.events.length > 0 || today ? c.text.primary : c.text.secondary }}>{day.label} {day.date.getDate()}</span>
              {day.events.map((e) => (
                <Link
                  key={e.id} href={eventHref(e.id)} title={`${e.title}, ${time(e.date)}`} className="block py-0.5 font-semibold underline-offset-2 hover:underline"
                  style={{ color: e.kind === 'match' ? c.accent.default : c.positive.default }}
                >
                  {e.kind === 'match' ? 'Match' : 'Séance'}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ResultChip({ result }: { result: Result }) {
  const c = useTheme().theme.colors;
  const tone = { V: [c.positive.fill, c.text.onFill], N: [c.bg.sunken, c.text.primary], D: [c.negative.fill, c.text.onFill] }[result];
  return <span title={RESULT_LABELS[result]} className="inline-block min-w-7 rounded px-1.5 py-0.5 text-center text-xs font-bold" style={{ background: tone[0], color: tone[1] }}>{result}</span>;
}

/** Les cinq derniers matchs, du plus récent au plus ancien. */
function FormTile({ played, onOpen }: { played: HomeMatch[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const last = played.slice(0, 5);
  return (
    <DashboardTile title="Forme" hint={last.length > 1 ? `${last.length} derniers` : undefined} onOpen={onOpen}>
      {last.length === 0 ? <Empty>Aucun match joué cette saison.</Empty> : last.map((m) => (
        <span key={m.id} className="flex w-full items-center gap-2 text-[13px]">
          <ResultChip result={resultOf(m)} />
          <span className="min-w-0 flex-1 truncate">{matchTitle(m)}</span>
          <span className="shrink-0 text-xs" style={{ color: c.text.secondary }}>{shortDay(new Date(m.date))}</span>
          <b className="w-10 shrink-0 text-right tabular-nums">{m.score_team}-{m.score_opponent}</b>
        </span>
      ))}
    </DashboardTile>
  );
}

function LastMatchTile({ match, ratings, players, onOpen }: { match?: HomeMatch; ratings: MatchPlayerRating[]; players: Player[]; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  if (!match) return <DashboardTile title="Dernier match" onOpen={onOpen}><Empty>Aucun match joué cette saison.</Empty></DashboardTile>;
  const nameOf = (id: string) => ratings.find((r) => r.player_id === id)?.player_name ?? players.filter((p) => p.id === id).map((p) => `${p.first_name} ${p.last_name}`)[0];
  const mvp = (match.mvp_player_ids ?? []).map(nameOf).filter(Boolean);
  const best = [...ratings].sort((a, b) => b.rating - a.rating).slice(0, 3);
  return (
    <DashboardTile title="Dernier match" hint={shortDay(new Date(match.date))} onOpen={onOpen}>
      <span className="flex w-full items-center gap-2.5">
        <b className="text-2xl leading-tight tabular-nums">{match.score_team}-{match.score_opponent}</b>
        <ResultChip result={resultOf(match)} />
        <span className="min-w-0 flex-1 truncate text-right text-[13px]">{matchTitle(match)}</span>
      </span>
      {mvp.length > 0 && <span className="text-[13px]"><span style={{ color: c.text.secondary }}>MVP : </span><b className="font-semibold">{mvp.join(', ')}</b></span>}
      {best.length === 0 ? <span className="text-xs" style={{ color: c.text.secondary }}>Match non enregistré dans le tracker : pas de notes.</span> : (
        <>
          <span className="text-xs" style={{ color: c.text.secondary }}>Meilleures notes sur 10</span>
          {best.map((r) => (
            <span key={r.player_id} className="flex w-full justify-between gap-2 text-[13px]"><span className="truncate">{r.player_name}</span><b className="tabular-nums">{decimal(r.rating)}</b></span>
          ))}
        </>
      )}
    </DashboardTile>
  );
}

const MAX_OUT = 3;

function AvailabilityTile({ players, rows, onOpen }: { players: Player[]; rows: AvailabilityRow[] | null; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const resolved = useMemo(() => resolveRoster(players, rows ?? []), [players, rows]);
  const counts = countByGroup(resolved);
  const tones = groupTones(c);
  const out = infirmary(resolved);
  return (
    <DashboardTile title="Disponibilité" hint={plural(players.length, 'joueur')} onOpen={onOpen}>
      {!rows ? <Empty>Disponibilités non chargées.</Empty> : players.length === 0 ? <Empty>Aucun joueur dans cette équipe.</Empty> : (
        <>
          <span aria-hidden className="flex h-2 w-full gap-0.5">
            {GROUP_ORDER.filter((g) => counts[g] > 0).map((g) => <span key={g} className="rounded-sm" style={{ flex: counts[g], background: tones[g] }} />)}
          </span>
          <span className="flex w-full justify-between gap-3">
            {GROUP_ORDER.map((g) => <Figure key={g} value={String(counts[g])} label={GROUP_LABELS[g]} color={counts[g] > 0 ? tones[g] : undefined} />)}
          </span>
          {out.slice(0, MAX_OUT).map((entry) => (
            <span key={entry.player.id} className="flex w-full justify-between gap-2 text-[13px]">
              <span className="truncate">{entry.player.first_name} {entry.player.last_name}</span>
              <span className="shrink-0 font-semibold" style={{ color: tones[groupOf(entry.status)] }}>{AVAILABILITY_META[entry.status].label}</span>
            </span>
          ))}
          {out.length > MAX_OUT && <span className="text-xs" style={{ color: c.text.secondary }}>et {plural(out.length - MAX_OUT, 'autre')}</span>}
        </>
      )}
    </DashboardTile>
  );
}

function groupNotifications(items: NonNullable<HomeBriefing['notifications']>) {
  return Object.entries(STAFF_NOTIFICATIONS)
    .map(([type, label]) => ({ type, label, items: items.filter((n) => n.type === type) }))
    .filter((g) => g.items.length > 0);
}

/** Notifications non lues du compte : elles couvrent toutes ses équipes, pas seulement l'équipe active. */
function TodoTile({ notifications, onOpen }: { notifications: HomeBriefing['notifications']; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const groups = groupNotifications(notifications ?? []);
  return (
    <DashboardTile title="À traiter" hint="toutes équipes" highlight={groups.length > 0} onOpen={onOpen}>
      {!notifications ? <Empty>Notifications non chargées.</Empty> : groups.length === 0 ? <Empty>Rien à traiter.</Empty> : groups.map((g) => (
        <span key={g.type} className="flex w-full justify-between gap-2 text-[13px]"><span>{g.label}</span><b className="tabular-nums" style={{ color: c.warning.default }}>{g.items.length}</b></span>
      ))}
    </DashboardTile>
  );
}

function NotificationsDetail({ notifications, onMarkRead }: { notifications: HomeBriefing['notifications']; onMarkRead: () => Promise<void> }) {
  const c = useTheme().theme.colors;
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const groups = groupNotifications(notifications ?? []);
  if (groups.length === 0) return <p className="py-6 text-center text-sm" style={{ color: c.text.secondary }}>{notifications ? 'Rien à traiter.' : 'Notifications non chargées.'}</p>;

  const markRead = async () => {
    setState('busy');
    try { await onMarkRead(); setState('idle'); } catch { setState('error'); }
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" style={{ color: c.text.secondary }}>Notifications non lues, toutes équipes confondues. Les mêmes que dans l&apos;app mobile.</p>
        <button type="button" disabled={state === 'busy'} onClick={markRead} className="min-h-10 cursor-pointer rounded-lg border px-4 text-sm font-semibold disabled:opacity-50" style={{ borderColor: c.border.strong }}>
          {state === 'busy' ? 'En cours…' : 'Tout marquer comme lu'}
        </button>
      </div>
      {state === 'error' && <p role="alert" className="text-sm" style={{ color: c.negative.default }}>Les notifications n&apos;ont pas pu être marquées comme lues.</p>}
      {groups.map((g) => (
        <Panel key={g.type}>
          <h3 className="text-sm font-semibold">{g.label} <span style={{ color: c.text.secondary }}>({g.items.length})</span></h3>
          <ul className="mt-1 divide-y divide-[var(--fh-border-subtle)]">
            {g.items.map((n) => {
              const href = (g.type === 'absence_report' || g.type === 'injury') && n.data?.training_id ? eventHref(String(n.data.training_id))
                : n.data?.player_id ? playerHref(String(n.data.player_id), '/webapp') : null;
              const row = (
                <>
                  <span className="min-w-0 flex-1 text-[13px]">{n.type === 'pain_report' ? readable(n.body) : n.body || n.title}</span>
                  <span className="shrink-0 text-xs" style={{ color: c.text.secondary }}>{shortDay(new Date(n.created_at))}</span>
                </>
              );
              return <li key={n.id}>{href ? <Link href={href} className="flex gap-3 py-2 hover:underline">{row}</Link> : <span className="flex gap-3 py-2">{row}</span>}</li>;
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
