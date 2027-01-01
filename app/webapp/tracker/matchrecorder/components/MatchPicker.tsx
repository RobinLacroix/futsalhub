/**
 * Choix du match à enregistrer. Le match du jour, ou le prochain, est proposé
 * d'abord ; les matchs déjà saisis mènent à leur rapport. Les matchs se créent
 * dans le calendrier.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../hooks/useActiveTeam';
import type { Match } from '../types';

const MUTED = 'rgba(255,255,255,0.75)';
const DAY = 24 * 60 * 60 * 1000;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysUntil = (m: Match) => Math.round((startOfDay(new Date(m.date)) - startOfDay(new Date())) / DAY);
const isRecorded = (m: Match) => (m.score_team ?? 0) > 0 || (m.score_opponent ?? 0) > 0;
const nameOf = (m: Match) => m.title || m.opponent_team || 'Match sans titre';
const shortDate = (m: Match) => new Date(m.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const longDate = (m: Match) => {
  const d = new Date(m.date);
  return `${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};
const countdown = (days: number) => (days === 0 ? "Aujourd'hui" : days === 1 ? 'Demain' : `Dans ${days} jours`);
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function MatchPicker({ matches, onSelect }: { matches: Match[]; onSelect: (match: Match) => void }) {
  const c = useTheme().theme.colors;
  const { loading: teamsLoading } = useActiveTeam();
  const [elsewhere, setElsewhere] = useState(false);
  const [query, setQuery] = useState('');
  const [competition, setCompetition] = useState('');

  // Lien direct (`?matchId=`) depuis le rapport ou l'Analyse. Retiré de l'adresse une
  // fois suivi : sinon le retour au choix du match rouvrirait aussitôt le même.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get('matchId');
    const wanted = matches.find((m) => m.id === id);
    setElsewhere(!!id && !wanted && matches.length > 0);
    if (!wanted) return;
    url.searchParams.delete('matchId');
    window.history.replaceState(null, '', url);
    onSelect(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches]);

  const { today, upcoming, missing, recorded } = useMemo(() => {
    const dated = matches.filter((m) => m.date).sort((a, b) => +new Date(a.date) - +new Date(b.date));
    return {
      today: dated.filter((m) => daysUntil(m) === 0),
      upcoming: dated.filter((m) => daysUntil(m) > 0),
      missing: dated.filter((m) => daysUntil(m) < 0 && !isRecorded(m)).reverse(),
      recorded: dated.filter((m) => daysUntil(m) < 0 && isRecorded(m)).reverse(),
    };
  }, [matches]);
  const featured = today.length > 0 ? today : upcoming.slice(0, 1);
  const later = today.length > 0 ? upcoming : upcoming.slice(1);
  const competitions = [...new Set(recorded.flatMap((m) => (m.competition ? [m.competition] : [])))].sort();
  const shown = recorded.filter((m) => (!competition || m.competition === competition) && plain(`${nameOf(m)} ${m.opponent_team ?? ''}`).includes(plain(query.trim())));

  const panel = { background: c.bg.surface, borderColor: c.border.subtle };
  const field = { background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary };
  const margin = (m: Match) => (m.score_team ?? 0) - (m.score_opponent ?? 0);
  const resultColor = (m: Match) => (margin(m) > 0 ? c.positive.default : margin(m) < 0 ? c.negative.default : c.text.secondary);
  const result = (m: Match) => (margin(m) > 0 ? 'V' : margin(m) < 0 ? 'D' : 'N');

  const row = (m: Match, action: string) => (
    <li key={m.id} style={{ borderTop: `1px solid ${c.border.subtle}` }}>
      <button type="button" onClick={() => onSelect(m)} className="flex min-h-12 w-full items-center gap-3 py-1.5 text-left text-sm hover:opacity-75">
        <span className="w-24 shrink-0 text-[13px] tabular-nums" style={{ color: c.text.secondary }}>{shortDate(m)}</span>
        <span className="min-w-0 flex-1"><span className="block font-medium leading-tight">{nameOf(m)}</span><span className="block text-xs" style={{ color: c.text.secondary }}>{[m.competition, m.location].filter(Boolean).join(', ')}</span></span>
        <span className="shrink-0 text-[13px] font-semibold" style={{ color: c.accent.default }}>{action}</span>
      </button>
    </li>
  );

  if (teamsLoading) return <p role="status" className="py-12 text-center text-sm" style={{ color: c.text.secondary }}>Chargement…</p>;
  return (
    <div className="grid gap-2" style={{ color: c.text.primary }}>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-white" style={{ background: '#1B2F52' }}>
        <div>
          <h1 className="text-xl font-black leading-tight">Enregistrer un match</h1>
          <p className="text-sm" style={{ color: MUTED }}>{recorded.length} saisis cette saison, {today.length + upcoming.length} à venir</p>
        </div>
        <Link href="/webapp/manager/calendar" className="inline-flex h-10 items-center rounded-lg border border-white/40 px-4 text-sm font-semibold hover:bg-white/10">Créer un match</Link>
      </header>

      {elsewhere && <p role="status" className="rounded-lg border px-3 py-2 text-[13px]" style={{ ...panel, borderColor: c.warning.default }}>Le match demandé appartient à une autre équipe ou à une autre saison. Change l&apos;équipe ou la saison active pour ouvrir sa saisie.</p>}

      {matches.length === 0 && <p className="rounded-xl border px-4 py-10 text-center text-sm" style={panel}>Aucun match cette saison. Crée d&apos;abord le match dans le calendrier pour pouvoir le suivre en direct.</p>}

      {featured.map((m) => (
        <section key={m.id} aria-label={countdown(daysUntil(m))} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border px-5 py-5" style={{ ...panel, borderColor: daysUntil(m) === 0 ? c.accent.default : c.border.subtle }}>
          <div className="min-w-0 flex-1 basis-72">
            <p className="text-sm font-semibold" style={{ color: c.accent.default }}>{countdown(daysUntil(m))}</p>
            <h2 className="text-2xl font-black leading-tight md:text-3xl">{nameOf(m)}</h2>
            <p className="mt-1 text-sm" style={{ color: c.text.secondary }}>{[m.competition, longDate(m), m.location].filter(Boolean).join(', ')}</p>
          </div>
          {isRecorded(m) ? (
            <div className="flex flex-wrap items-center gap-2">
              <b className="mr-2 text-3xl tabular-nums">{m.score_team} - {m.score_opponent}</b>
              <button type="button" onClick={() => onSelect(m)} className="inline-flex h-12 items-center rounded-lg border px-5 text-base font-semibold hover:opacity-80" style={field}>Ouvrir la saisie</button>
              <Link href={`/webapp/tracker/match-report/${m.id}`} className="inline-flex h-12 items-center rounded-lg px-5 text-base font-semibold hover:opacity-85" style={{ background: c.accent.fill, color: c.text.onFill }}>Voir le rapport</Link>
            </div>
          ) : (
            <button type="button" onClick={() => onSelect(m)} className="inline-flex h-12 w-full items-center justify-center rounded-lg px-6 text-base font-semibold hover:opacity-85 sm:w-auto" style={{ background: c.accent.fill, color: c.text.onFill }}>Enregistrer ce match</button>
          )}
        </section>
      ))}

      <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="grid gap-2">
          {missing.length > 0 && (
            <section aria-label="Joués sans score" className="rounded-xl border px-4 pb-1 pt-3" style={{ ...panel, borderColor: c.warning.default }}>
              <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold">Joués, sans score <span className="text-xs font-normal" style={{ color: c.text.secondary }}>{missing.length}</span></h2>
              <ul>{missing.map((m) => row(m, 'Saisir'))}</ul>
            </section>
          )}
          <section aria-label="À venir" className="rounded-xl border px-4 pb-1 pt-3" style={panel}>
            <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold">{featured.length > 0 ? 'Ensuite' : 'À venir'} <span className="text-xs font-normal" style={{ color: c.text.secondary }}>{later.length || ''}</span></h2>
            {later.length === 0 ? <p className="pb-2 text-[13px]" style={{ color: c.text.secondary }}>Aucun autre match au calendrier.</p> : <ul>{later.map((m) => row(m, 'Enregistrer'))}</ul>}
          </section>
        </div>

        <section aria-label="Déjà saisis" className="min-w-0 rounded-xl border px-4 pb-1 pt-3" style={panel}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-sm font-semibold">Déjà saisis</h2>
            {competitions.length > 1 && (
              <select aria-label="Compétition" value={competition} onChange={(e) => setCompetition(e.target.value)} className="h-9 max-w-44 rounded-lg border px-2 text-[13px]" style={field}>
                <option value="">Toutes compétitions</option>
                {competitions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            )}
            <label className="relative">
              <Search size={14} aria-hidden className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: c.text.secondary }} />
              <input type="search" aria-label="Chercher un adversaire" placeholder="Adversaire" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 w-36 rounded-lg border pl-8 pr-2 text-[13px]" style={field} />
            </label>
          </div>
          {shown.length === 0 && <p className="pb-2 text-[13px]" style={{ color: c.text.secondary }}>{recorded.length === 0 ? 'Aucun match saisi cette saison.' : 'Aucun match ne correspond.'}</p>}
          <ul>
            {shown.map((m) => (
              <li key={m.id} className="flex min-h-12 items-center gap-3 py-1.5 text-sm" style={{ borderTop: `1px solid ${c.border.subtle}` }}>
                <span className="hidden w-24 shrink-0 text-[13px] tabular-nums sm:block" style={{ color: c.text.secondary }}>{shortDate(m)}</span>
                <Link href={`/webapp/tracker/match-report/${m.id}`} className="min-w-0 flex-1 hover:opacity-75"><span className="block font-medium leading-tight">{nameOf(m)}</span><span className="block text-xs" style={{ color: c.text.secondary }}><span className="sm:hidden">{shortDate(m)}, </span>{m.competition}</span></Link>
                <b className="w-16 shrink-0 whitespace-nowrap text-right tabular-nums"><span style={{ color: resultColor(m) }}>{result(m)}</span> {m.score_team}-{m.score_opponent}</b>
                <button type="button" onClick={() => onSelect(m)} className="h-9 shrink-0 rounded-lg px-2 text-[13px] hover:underline" style={{ color: c.text.secondary }}>Saisie</button>
                <Link href={`/webapp/tracker/match-report/${m.id}`} className="hidden shrink-0 text-[13px] font-semibold hover:underline sm:block" style={{ color: c.accent.default }}>Rapport</Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
