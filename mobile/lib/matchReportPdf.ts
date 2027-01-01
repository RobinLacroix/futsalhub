// GÉNÉRÉ par mobile/scripts/sync-session-sheet.mjs depuis lib/matchReportPdf.ts. Ne pas modifier.
/**
 * Rapport de match pour les joueurs : une page A4 portrait.
 *
 * Diffusé au groupe : ni note (calculée ou du staff), ni avis du staff. Les stats
 * individuelles y sont, par ordre alphabétique pour ne pas dresser de classement.
 * CSS limité à ce que `htmlEnPdf` sait recopier (ni dégradé, ni ombre, ni rotation).
 */
import { conversionRate, type MatchReport, type PlayerLine, type SeasonAverage, type Takeaway } from './matchReport';
import type { GoalType, Match } from '../types';

export interface PlayerReportInput {
  match: Match;
  report: MatchReport;
  season: SeasonAverage | null;
  team: string;
  club: string | null;
  logo: string | null;
  points: Takeaway[];
  /** Mot du staff, écrit au moment d'exporter. */
  message: string;
}

const US = '#5B4BD6';
const THEM = '#C81E1E';
const MUTED = '#5A6473';
const LINE = '#D9DEE6';
/** Hauteur de la frise, en mm : réduite quand la page est chargée. */
const FILM = { tall: 42, short: 32 };
/** Au-delà, avec un mot du staff, tout se resserre pour tenir sur une page. */
const ROOMY_LINES = 12;
const GOAL_LABELS: Record<GoalType, string> = { offensive: 'Phase off.', transition: 'Transition', cpa: 'CPA', superiority: 'Supériorité' };

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const playerReportTitle = (m: Match) => `${m.title}, ${m.score_team}-${m.score_opponent}`;

export function playerReportFileName(m: Match): string {
  const slug = m.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return `rapport-match${slug ? `-${slug}` : ''}.pdf`;
}

function film(r: MatchReport, height: number): string {
  const mid = height / 2;
  const k = height / 36;
  const left = (at: number) => `${((at / r.duration) * 100).toFixed(2)}%`;
  const box = (style: string) => `<div style="position:absolute;${style}"></div>`;
  const shots = r.marks.filter((m) => m.kind === 'on' || m.kind === 'off').map((m) => {
    const h = (m.kind === 'on' ? 6 : 3) * k;
    return box(`left:${left(m.at)};width:.7mm;margin-left:-.35mm;height:${h}mm;top:${m.side === 'us' ? mid - 0.6 - h : mid + 0.6}mm;background:${m.side === 'us' ? US : THEM}`);
  }).join('');
  const last = { us: -1, them: -1 };
  const level = { us: 0, them: 0 };
  const goals = r.goals.map((g) => {
    level[g.side] = last[g.side] >= 0 && (g.at - last[g.side]) / r.duration < 0.045 ? (level[g.side] + 1) % 2 : 0;
    last[g.side] = g.at;
    const y = g.side === 'us' ? mid - 6 * k - 2.6 : mid + 6 * k + 2.6;
    const shift = level[g.side] * 3.6;
    return box(`left:${left(g.at)};width:3mm;height:3mm;margin-left:-1.5mm;top:${y - 1.5}mm;border-radius:50%;background:${g.side === 'us' ? US : THEM}`)
      + `<div class="score" style="left:${left(g.at)};top:${g.side === 'us' ? y - 5.4 - shift : y + 1.8 + shift}mm">${g.score}</div>`;
  }).join('');
  return `<div class="film" style="height:${height}mm">
    ${box(`left:0;right:0;top:${mid}mm;height:.25mm;background:#8A94A3`)}${box(`left:${left(r.halfTime)};top:0;bottom:0;width:.25mm;background:#8A94A3`)}${shots}${goals}</div>
    <div class="axis"><span style="left:${left(r.halfTime / 2)}">1re période</span><span style="left:${left((r.halfTime + r.duration) / 2)}">2e période</span></div>`;
}

function duel(label: string, us: number, them: number, unit = ''): string {
  const max = Math.max(us, them, 1);
  const bar = (v: number, color: string, side: string) => `<div class="track"><div style="height:3mm;width:${(v / max) * 100}%;background:${color};${side}"></div></div>`;
  return `<div class="duel"><b>${us}${unit}</b>${bar(us, US, 'margin-left:auto')}<span>${label}</span>${bar(them, THEM, '')}<b class="r">${them}${unit}</b></div>`;
}

/** Marqués à gauche, encaissés à droite, un carré par but : la brique du rapport. */
function origins(r: MatchReport): string {
  const squares = (n: number, color: string, justify: string) => `<div class="sq" style="justify-content:${justify}">${`<div style="background:${color}"></div>`.repeat(n)}</div>`;
  return `<div class="orig muted"><span>Marqués</span><span>Encaissés</span></div>${r.types.map((t) => `<div class="orig"><b>${t.scored}</b>${squares(t.scored, US, 'flex-end')}<span class="lab">${GOAL_LABELS[t.key]}</span>${squares(t.conceded, THEM, 'flex-start')}<b>${t.conceded}</b></div>`).join('')}`;
}

const PLUS_MINUS = '+/-';
const COLUMNS: [string, (p: PlayerLine) => number][] = [
  ['Min', (p) => Math.round(p.seconds / 60)], ['Buts', (p) => p.goals], ['Passes', (p) => p.assists],
  ['Cadrés', (p) => p.onTarget], ['Non cad.', (p) => p.offTarget], ['Récup.', (p) => p.recoveries], ['Pertes', (p) => p.losses],
  ['B+', (p) => p.goalsFor], ['B-', (p) => p.goalsAgainst], [PLUS_MINUS, (p) => p.goalsFor - p.goalsAgainst], ['Cartons', (p) => p.yellow + p.red],
];

/** Entré quelques secondes sans rien faire : une ligne de zéros n'apprend rien. */
const hasPlayed = (p: PlayerLine) => p.seconds >= 30 || COLUMNS.some(([, value]) => value(p) !== 0);

function playerTable(players: PlayerLine[]): string {
  const last = (name: string) => name.split(' ').slice(1).join(' ') || name;
  const rows = players.filter(hasPlayed).sort((a, b) => last(a.name).localeCompare(last(b.name), 'fr'));
  return `<div class="pl head"><div class="n">Joueur</div>${COLUMNS.map(([h]) => `<div>${h}</div>`).join('')}</div>${rows.map((p) => `<div class="pl"><div class="n">${esc(p.name)}</div>${COLUMNS.map(([h, value]) => { const v = value(p); return `<div${v === 0 ? ' class="zero"' : ''}>${h === PLUS_MINUS && v > 0 ? '+' : ''}${v}</div>`; }).join('')}</div>`).join('')}
<p class="note">Cadrés, non cadrés : ses tirs. B+ et B- : buts marqués et encaissés par l’équipe quand il est sur le terrain. +/- : la différence.</p>`;
}

export function buildPlayerReportHtml({ match, report: r, season, team, club, logo, points, message }: PlayerReportInput): string {
  const date = new Date(match.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const strengths = points.filter((p) => p.tone === 'strength');
  const work = points.filter((p) => p.tone === 'alert').slice(0, 2);
  const list = (title: string, color: string, items: Takeaway[]) => (items.length === 0 ? '' : `<section><h2 style="color:${color}">${title}</h2><ul class="points">${items.map((p) => `<li>${esc(p.forPlayers)}</li>`).join('')}</ul></section>`);
  // Environ une ligne par 95 caractères pour le mot du staff, une par joueur.
  const messageLines = message.trim() ? message.trim().split(/\n+/).reduce((n, l) => n + Math.ceil(l.length / 95), 2) : 0;
  const tight = r.players.filter(hasPlayed).length + messageLines > ROOMY_LINES;
  const [u, t] = [conversionRate(r.total.us), conversionRate(r.total.them)];
  const average = (v: number) => (season ? ` <span class="muted">(moyenne ${v.toFixed(1).replace('.', ',')})</span>` : '');
  // Ni l'une ni l'autre : elles n'ont pas été saisies pendant ce match.
  const balls = r.total.recoveries + r.total.losses === 0 ? '' : `<div class="balls"><div>Récupérations <b>${r.total.recoveries}</b>${average(season?.recoveries ?? 0)}</div><div>Pertes <b>${r.total.losses}</b>${average(season?.losses ?? 0)}</div></div>`;

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(playerReportTitle(match))}</title><style>
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Helvetica,Arial,sans-serif;color:#141A22;background:#fff;font-size:11.5pt;line-height:1.35}
.page{position:relative;width:210mm;height:297mm;padding:${tight ? 8 : 10}mm 10mm;overflow:hidden;background:#fff}
.band{display:flex;align-items:center;gap:5mm;background:#1B2F52;color:#fff;border-radius:3mm;padding:5mm 6mm;margin-bottom:6mm}
.band img{width:17mm;height:17mm;object-fit:contain}
.band .t{flex:1;min-width:0}.band h1{font-size:16pt;line-height:1.15}.band p{font-size:9.5pt;color:#C9D2E0}
.band .s{font-size:32pt;font-weight:700;line-height:1;white-space:nowrap}
section{margin-bottom:${tight ? 4.5 : 6.5}mm}
h2{font-size:13pt;margin-bottom:2mm}
.legend{font-size:9pt;color:${MUTED};display:flex;gap:5mm;margin-bottom:1mm}
.legend div{display:flex;align-items:center;gap:1.2mm}.dot{width:2.6mm;height:2.6mm;border-radius:50%}
.film{position:relative}.score{position:absolute;width:14mm;margin-left:-7mm;text-align:center;font-size:9pt;font-weight:700;line-height:3.6mm}
.axis{position:relative;height:5mm;font-size:9pt;color:${MUTED}}.axis span{position:absolute;width:30mm;margin-left:-15mm;text-align:center}
.duel{display:flex;align-items:center;gap:2mm;height:6.2mm}.duel b{width:11mm;text-align:right}.duel b.r{text-align:left}.duel span{width:23mm;text-align:center;font-size:10pt}
.track{flex:1;height:3mm;background:#EEF1F5}
.cols{display:flex;gap:7mm}.cols>section{flex:1;min-width:0}
.orig{display:flex;align-items:center;justify-content:space-between;gap:1.5mm;height:6.2mm;font-size:10pt}.orig b{width:4mm;text-align:center}.orig .lab{width:21mm;text-align:center}
.sq{flex:1;display:flex;flex-wrap:wrap;gap:.5mm}.sq div{width:2.6mm;height:2.6mm;border-radius:.5mm}
.balls{display:flex;gap:6mm;font-size:10pt;padding-top:1.5mm}
.pl{display:flex;align-items:center;height:${tight ? 4.9 : 6}mm;border-bottom:.25mm solid ${LINE};font-size:10pt}.pl div{width:13.4mm;text-align:right}.pl .n{flex:1;width:auto;text-align:left;white-space:nowrap}
.head{font-size:8.5pt;font-weight:700}.zero{color:#8A94A3}.note{font-size:8.5pt;color:${MUTED};margin-top:1.5mm}
.muted{color:${MUTED}}
.points{list-style:none}.points li{position:relative;padding-left:4mm;margin-bottom:1mm}.points li::before{content:'';position:absolute;left:0;top:2mm;width:1.6mm;height:1.6mm;background:#1B2F52}
.word{background:#EEF1F5;border-radius:2mm;padding:3mm 4mm;font-size:${tight ? 10 : 11.5}pt}
</style></head><body><div class="page">
<div class="band">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<div class="t"><h1>${esc(match.title)}</h1><p>${esc([match.competition, date].filter(Boolean).join(', '))}</p><p>${esc([club, team].filter(Boolean).join(', '))}</p></div><div class="s">${match.score_team} - ${match.score_opponent}</div></div>
${message.trim() ? `<section class="word"><h2>Le mot du staff</h2>${message.trim().split(/\n+/).map((l) => `<p>${esc(l)}</p>`).join('')}</section>` : ''}
${r.tracked ? `<section><h2>Le film du match</h2><div class="legend"><div><div class="dot" style="background:${US}"></div>Nous</div><div><div class="dot" style="background:${THEM}"></div>${esc(match.opponent_team || 'Adversaire')}</div><div>Rond : but. Trait long : tir cadré. Trait court : tir non cadré.</div></div>${film(r, tight ? FILM.short : FILM.tall)}</section>` : ''}
${points.length > 0 ? `<div class="cols">${list('Ce qu’on garde', '#0F766E', strengths)}${list('Ce qu’on travaille', '#9A4A06', work)}</div>` : ''}
${r.tracked ? `<div class="cols"><section style="flex:1.5"><h2>Nous face à eux</h2>${duel('Tirs', r.total.us.shots, r.total.them.shots)}${duel('Tirs cadrés', r.total.us.onTarget, r.total.them.onTarget)}${u !== null && t !== null ? duel('Convertis', u, t, ' %') : ''}${balls}</section><section><h2>Origine des buts</h2>${origins(r)}</section></div>
<section><h2>Stats individuelles</h2>${playerTable(r.players)}</section>` : ''}
</div></body></html>`;
}
