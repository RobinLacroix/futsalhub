'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import type { SessionTheme } from '@/lib/sessionPlan';
import type { GoalType } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';
import { buildSignals, buildTeamDashboard, countGoalsByType } from '../../../manager/analytics/teamDashboard';
import { useMatchAnalytics } from '../../../manager/analytics/useMatchAnalytics';

const THEME_OF: Record<GoalType, SessionTheme> = { offensive: 'Défensif', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };

/** Le type de but qui coûte le plus à l'équipe, et la séance pour y répondre. Même règle que « À retenir » dans l'Analyse. */
export function MatchNeedTile({ themeCounts, weeks, canEdit }: { themeCounts: Map<string, number>; weeks: number; canEdit: boolean }) {
  const c = useTheme().theme.colors;
  const { matches, eventsByMatch, clubPlayers, loading } = useMatchAnalytics();
  const need = useMemo(() => {
    const types = countGoalsByType(eventsByMatch, new Set(matches.map((m) => m.id)));
    const alert = buildSignals(buildTeamDashboard(matches, eventsByMatch, clubPlayers), types).find((s) => s.kind === 'type' && s.tone === 'alert');
    const worst = [...types].sort((a, b) => a.scored - a.conceded - (b.scored - b.conceded))[0];
    return alert ? { title: alert.title, body: alert.body, theme: THEME_OF[worst.key] } : null;
  }, [matches, eventsByMatch, clubPlayers]);
  const done = need ? themeCounts.get(need.theme) ?? 0 : 0;
  return (
    <section aria-label="Ce que disent les matchs" className="min-w-0 rounded-xl border px-3.5 py-3 text-[13px]" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <h2 className="mb-1.5 text-sm font-semibold">Ce que disent les matchs</h2>
      {loading ? <p style={{ color: c.text.secondary }}>Chargement…</p> : !need ? <p style={{ color: c.text.secondary }}>Aucun type de but nettement défavorable, ou pas assez de matchs enregistrés.</p> : (
        <>
          <p className="font-semibold" style={{ color: c.warning.default }}>{need.title}</p>
          <p>{need.body} cette saison.</p>
          <p className="mb-2" style={{ color: c.text.secondary }}>{done === 0 ? 'Aucune séance' : `${done} séance${done > 1 ? 's' : ''}`} {need.theme.toLowerCase() === 'cpa' ? 'CPA' : `sur le thème ${need.theme}`} en {weeks} semaines.</p>
          {canEdit && <Link href={`/webapp/library/sessions/new?theme=${encodeURIComponent(need.theme)}`} className="font-semibold hover:underline" style={{ color: c.accent.default }}>Créer une séance {need.theme}</Link>}
        </>
      )}
    </section>
  );
}
