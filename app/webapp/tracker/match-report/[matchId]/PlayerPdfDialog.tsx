/** PDF pour les joueurs : mot du staff, aperçu, puis téléchargement ou partage dans l'espace joueur. */
'use client';

import { useMemo, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { sharedContentService } from '@/lib/services';
import { htmlEnPdf } from '@/lib/sessionSheet/htmlToPdf';
import type { MatchReport, SeasonAverage, Takeaway } from '@/lib/matchReport';
import { buildPlayerReportHtml, playerReportFileName, playerReportTitle } from '@/lib/matchReportPdf';
import type { Match } from '@/types';
import { useTheme } from '../../../contexts/ThemeContext';

const A4 = { w: 210, h: 297 };
/** A4 à 96 points par pouce, réduit pour tenir à côté du formulaire. */
const PREVIEW_SCALE = 0.55;
const A4_PX = { w: 793.7, h: 1122.5 };
const MAX_MESSAGE = 400;

export function PlayerPdfDialog({ match, report, season, takeaways, team, club, canShare }: {
  match: Match;
  report: MatchReport;
  season: SeasonAverage | null;
  takeaways: Takeaway[];
  team: { id: string; name: string; clubId: string | null } | null;
  club: { name: string; logo_url: string | null } | null;
  canShare: boolean;
}) {
  const c = useTheme().theme.colors;
  const [message, setMessage] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const html = useMemo(() => buildPlayerReportHtml({
    match, report, season, team: team?.name ?? '', club: club?.name ?? null, logo: club?.logo_url ?? null,
    points: takeaways.filter((t) => !excluded.has(t.title)), message,
  }), [match, report, season, team, club, takeaways, excluded, message]);

  const run = async (kind: 'download' | 'share') => {
    setBusy(kind); setError(null);
    try {
      const pdf = await htmlEnPdf(html, A4);
      const name = playerReportFileName(match);
      if (kind === 'download') pdf.save(name);
      else if (team?.clubId) {
        const file = new File([pdf.output('blob')], name, { type: 'application/pdf' });
        await sharedContentService.createSharedFile({ clubId: team.clubId, teamId: team.id, title: `Rapport de match : ${playerReportTitle(match)}`, description: '', file, folderId: null });
        setShared(true);
      }
    } catch {
      setError(kind === 'share' ? 'Le partage a échoué. Télécharge le PDF et réessaie plus tard.' : 'Le PDF n’a pas pu être créé.');
    } finally { setBusy(null); setConfirming(false); }
  };
  const toggle = (title: string) => setExcluded((all) => {
    const next = new Set(all);
    if (!next.delete(title)) next.add(title);
    return next;
  });
  const button = 'inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold hover:opacity-85 disabled:opacity-50';
  const secondary = { border: `1px solid ${c.border.strong}`, background: c.bg.surface, color: c.text.primary };

  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="grid gap-4 text-sm">
        <p style={{ color: c.text.secondary }}>Une page A4 à envoyer au groupe. Les stats de chaque joueur y figurent, pertes comprises. Ni notes, ni avis du staff.</p>
        {report.checks.length > 0 && <p className="rounded-lg border px-3 py-2" style={{ borderColor: c.warning.default }}>À corriger avant d&apos;envoyer : {report.checks.join('. ')}.</p>}
        <label className="grid gap-1 font-semibold">
          Le mot du staff
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={MAX_MESSAGE} rows={4} placeholder="Facultatif" className="w-full resize-y rounded-lg border px-3 py-2 text-base font-normal md:text-sm" style={{ borderColor: c.border.strong, background: c.bg.surface, color: c.text.primary }} />
        </label>
        {takeaways.length > 0 && (
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-semibold">Points affichés</legend>
            {takeaways.map((t) => (
              <label key={t.title} className="flex cursor-pointer items-start gap-2 py-1">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={!excluded.has(t.title)} onChange={() => toggle(t.title)} />
                <span>{t.forPlayers}</span>
              </label>
            ))}
          </fieldset>
        )}
        {error && <p role="alert" style={{ color: c.negative.default }}>{error}</p>}
        {shared && <p role="status" style={{ color: c.positive.default }}>Partagé : les joueurs le trouvent dans leur espace, rubrique contenus.</p>}
        {confirming ? (
          <div className="grid gap-2 rounded-lg border p-3" style={{ borderColor: c.border.strong }}>
            <p>Tous les joueurs de {team?.name} verront ce PDF dans leur espace. Le partager ?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy !== null} onClick={() => void run('share')} style={{ background: c.accent.fill, color: c.text.onFill }}>{busy === 'share' ? 'Partage…' : 'Partager'}</button>
              <button type="button" className={button} disabled={busy !== null} onClick={() => setConfirming(false)} style={secondary}>Annuler</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy !== null} onClick={() => void run('download')} style={{ background: c.accent.fill, color: c.text.onFill }}><Download size={16} aria-hidden />{busy === 'download' ? 'Préparation…' : 'Télécharger'}</button>
            {canShare && team?.clubId && !shared && <button type="button" className={button} disabled={busy !== null} onClick={() => setConfirming(true)} style={secondary}><Send size={16} aria-hidden />Partager à l&apos;équipe</button>}
          </div>
        )}
      </div>
      <div className="mx-auto overflow-hidden rounded border" style={{ width: A4_PX.w * PREVIEW_SCALE, maxWidth: '100%', height: A4_PX.h * PREVIEW_SCALE, borderColor: c.border.strong }}>
        <iframe title="Aperçu du PDF" srcDoc={html} sandbox="" scrolling="no" className="border-0" style={{ width: A4_PX.w, height: A4_PX.h, transform: `scale(${PREVIEW_SCALE})`, transformOrigin: '0 0' }} />
      </div>
    </div>
  );
}
