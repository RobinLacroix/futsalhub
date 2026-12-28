// GÉNÉRÉ par mobile/scripts/sync-session-sheet.mjs depuis lib/sessionSheet/sessionSheetHtml.ts. Ne pas modifier.
/**
 * Fiche de séance -> HTML A4 paysage : une page jusqu'à 5 procédés, deux à partir de 6.
 *
 * Fonctions pures, sans DOM ni dépendance. SOURCE UNIQUE : ce fichier est copié tel
 * quel dans mobile/lib/sessionSheet/ par `node mobile/scripts/sync-session-sheet.mjs`.
 * Ne jamais modifier la copie mobile.
 *
 * Toutes les colonnes ont la même largeur, même vides. Un échauffement simple
 * (ni schéma ni texte : mobilité, routine) va dans le bandeau, pas en colonne.
 *
 * Tenir dans la page : la taille du texte se règle procédé par procédé, entre
 * POLICE.max et POLICE.min. Si ça ne suffit pas, on réduit les schémas et les
 * évolutions, et seulement ensuite on retire les dernières phrases des règles
 * (mention « Suite dans l'appli »).
 */

export interface SheetProcedure {
  title?: string | null;
  objectives?: string | null;
  instructions?: string | null;
  variants?: string | null;
  corrections?: string | null;
  rapport_numerique?: string | null;
  field_dimensions?: string | null;
  scoring?: string[] | null;
  comportements?: string[] | null;
  variables_plus?: string[] | null;
  variables_moins?: string[] | null;
}

export interface SheetBlock {
  type: string;
  duration: number;
  intentionPedagogique?: string;
  procedure?: SheetProcedure | null;
  /** <svg> en texte, URL d'image, ou null. */
  schema?: string | null;
}

export interface SessionSheet {
  name: string;
  meta: { objectif?: string; principe?: string; moyen?: string; theme?: string; effectif?: string };
  blocks: SheetBlock[];
  club?: string | null;
  team?: string | null;
  date?: string | null;
  logo?: string | null;
  accent?: string;
}

interface Bloc {
  type: string; duration: number; schema: string | null; titre: string; infos: string;
  but: string; butSuite: string[]; regles: string[]; points: string[]; consignes: string[];
  evolutions: [string, string][];
  coupe: boolean; simple: boolean; pt: number; debut: number; numero: number;
}

const TYPES: Record<string, string> = {
  Echauffement: 'Échauffement', Problematisation: 'Problématisation', Situation: 'Situation isolée',
  Analytique: 'Analytique', JeuOriente: 'Jeu orienté', MatchLibre: 'Match libre',
};
const MARGE = 8;
const PAGE = { w: 281, h: 194 };       // A4 paysage moins la marge, en mm
const GAP = 2;
/** Taille du texte des règles, en points. Sous 7,5 pt, illisible à bout de bras. */
const POLICE = { max: 9.4, min: 7.5 };
const MAX = { consignes: 3, points: 3, evolutions: 3 };

const esc = (v: unknown) => String(v ?? '')
  .replace(/ ([:;!?=])/g, '\u00a0$1').replace(/(\d)-(\d)/g, '$1\u2060-\u2060$2') // pas de ligne qui commence par « : » ni de « 4-0 » coupé
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lines = (v: string | string[] | null | undefined): string[] => (Array.isArray(v) ? v : v == null ? [] : [v])
  .flatMap((l) => String(l).split(/[\n\r\v\u2028]+/)) // \v : retours à la ligne collés depuis PowerPoint
  .map((l) => String(l).replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);
/** Retire la dernière phrase des règles, sans couper sur un numéro d'étape (« 1. »). */
function retirerPhrase(regles: string[]): string[] {
  const reste = regles.slice(0, -1);
  const phrases = regles[regles.length - 1].match(/^(?:\d+[.)]\s+)?.*?[.!?](?=\s|$)|\S.*?[.!?](?=\s|$)|\S.*$/g) || [];
  return phrases.length > 1 ? [...reste, phrases.slice(0, -1).join(' ')] : reste;
}

function prepare(block: SheetBlock, debut: number): Bloc {
  const p: SheetProcedure = block.procedure || {};
  const plus = lines(p.variables_plus);
  const moins = lines(p.variables_moins);
  const nbMoins = Math.min(moins.length, plus.length ? 1 : MAX.evolutions);
  const evolutions: [string, string][] = [
    ...plus.slice(0, MAX.evolutions - nbMoins).map((t): [string, string] => ['+', t]),
    ...moins.slice(0, nbMoins).map((t): [string, string] => ['−', t]),
  ];
  if (!evolutions.length) lines(p.variants).slice(0, MAX.evolutions).forEach((t) => evolutions.push(['+', t]));
  // L'objectif du procédé reste le but. L'intention du bloc, propre à la séance, passe en consigne.
  const intention = lines(block.intentionPedagogique);
  const objectifs = lines(p.objectives);
  const buts = objectifs.length ? objectifs : intention;
  const b: Bloc = {
    type: block.type, duration: block.duration || 0, schema: block.schema || null,
    titre: p.title || TYPES[block.type] || '',
    infos: [p.rapport_numerique, p.field_dimensions].filter(Boolean).join(' · '),
    but: buts[0] || '',
    butSuite: buts.slice(1),
    regles: lines(p.instructions),
    points: lines(p.scoring).slice(0, MAX.points),
    consignes: [...(objectifs.length ? intention : []), ...lines(p.comportements?.length ? p.comportements : p.corrections)].slice(0, MAX.consignes),
    evolutions, coupe: false, simple: false, pt: POLICE.max, debut, numero: 0,
  };
  b.simple = b.type === 'Echauffement'
    && !(b.schema || b.but || b.regles.length || b.points.length || b.consignes.length || evolutions.length);
  return b;
}

/** 1 page jusqu'à 5 procédés, puis répartition équilibrée (6 = 3 + 3, 7 = 4 + 3). */
function repartir(blocks: Bloc[]) {
  const nbPages = blocks.length < 6 ? 1 : Math.max(2, Math.ceil(blocks.length / 5));
  const parPage = Math.ceil(blocks.length / nbPages);
  const pages = Array.from({ length: nbPages }, (_, i) => blocks.slice(i * parPage, (i + 1) * parPage));
  const colonnes = Math.max(3, parPage);
  return { pages, colonnes, largeur: (PAGE.w - GAP * (colonnes - 1)) / colonnes };
}

// --- calcul de hauteur, en mm -----------------------------------------------
// Largeurs Helvetica (millièmes de corps) : on simule le retour à la ligne mot
// par mot. Un comptage de caractères se trompe trop et ferait déborder du texte.
const PT = 0.3528;
const LARGEURS: Record<string, number> = {};
([[222, "ijl'’|"], [278, ' .,:;!/ftI\u00a0·'], [333, '()-r"'], [500, 'ckvxyzsJç'], [556, 'abdeghnopqu0123456789Léèêëàâùûôö?_…'],
  [584, '+=−<>'], [611, 'FTZ'], [667, 'ABEKPSVXYÉÈÊÀ&'], [722, 'CDHNRUw'], [778, 'GOQ'], [833, 'mM'], [944, 'W'], [889, '%']] as [number, string][])
  .forEach(([w, cs]) => { for (const c of cs) LARGEURS[c] = w; });
const largeur = (t: string) => { let n = 0; for (const c of t) n += LARGEURS[c] ?? 556; return n / 1000; };

function nbLignes(texte: string, mm: number, pt: number, gras = false): number {
  const max = mm / (pt * PT) / (gras ? 1.09 : 1.03); // marge pour les variantes de police
  const mots = String(texte).replace(/ ([:;!?=])/g, '\u00a0$1').split(' ');
  let n = 1; let x = 0;
  mots.forEach((m) => {
    const w = largeur(m);
    if (x && x + 0.278 + w > max) { n += 1; x = w; } else x += (x ? 0.278 : 0) + w;
  });
  return n;
}
const maxi = (l: number[]) => Math.max(0, ...l);
const hLignes = (items: string[], mm: number, pt: number, gras = false) => items.reduce((n, t) => n + nbLignes(t, mm, pt, gras), 0) * pt * 1.28 * PT;
const H3 = 3.34; const AVANT_H3 = 0.8; const PUCE = 2.6; const COTES = 4;

function hRegles(b: Bloc, w: number, pt: number): number {
  const parts = [
    b.but ? H3 + hLignes([b.but], w - COTES, pt, true) + hLignes(b.butSuite, w - COTES - PUCE, pt) : 0,
    b.regles.length ? H3 + hLignes(b.regles, w - COTES - PUCE, pt) : 0,
    b.points.length ? H3 + hLignes(b.points, w - COTES - PUCE, pt) : 0,
  ].filter(Boolean);
  return 3 + parts.reduce((x, y) => x + y, 0) + AVANT_H3 * Math.max(0, parts.length - 1) + (b.coupe ? 3.8 : 0);
}

/** Hauteur disponible pour les règles de chaque bloc. pt : taille des consignes et évolutions. */
function placeRegles(blocks: Bloc[], w: number, pt: number, hSchema: number, hFixe: number): number[] {
  const liste = (textes: (b: Bloc) => string[]) => (blocks.some((b) => textes(b).length)
    ? 2.8 + H3 + maxi(blocks.map((b) => hLignes(textes(b), w - COTES - PUCE, pt))) : 0);
  const cons = liste((b) => b.consignes);
  const evo = liste((b) => b.evolutions.map((e) => e[1]));
  const bandeau = 2.8 + 5 + maxi(blocks.map((b) => nbLignes(b.titre, w - COTES, 10.2, true) * 4.18
    + nbLignes(`${b.infos ? `${b.infos} · ` : ''}000' à 000'`, w - COTES, 7.4) * 3.14));
  const rangs = 2 + (hSchema ? 1 : 0) + (cons ? 1 : 0) + (evo ? 1 : 0);
  const reste = PAGE.h - 0.5 - hFixe - GAP - bandeau - hSchema - cons - evo - GAP * (rangs - 1) - 0.8;
  return blocks.map((b) => reste + (hSchema && !b.schema ? hSchema + GAP : 0));
}

/** Plus grande taille qui tient, ou null si même le minimum déborde. */
function policeBloc(b: Bloc, w: number, place: number, min = POLICE.min): number | null {
  for (let pt = POLICE.max; pt >= min - 0.001; pt -= 0.1) if (hRegles(b, w, pt) <= place) return pt;
  return null;
}

/**
 * Fixe b.pt pour chaque bloc et renvoie la taille commune des consignes et évolutions (pt)
 * et la hauteur des schémas (mm). Raccourcit les règles en dernier recours.
 * hFixe : hauteur du bandeau, plus la ligne de bilan sur la dernière page.
 */
function ajuster(blocks: Bloc[], w: number, hSchema: number, hFixe: number): { pt: number; hSchema: number } {
  const niveaux = [
    { h: hSchema, pt: 9, min: 8.6, evolutions: 3 },
    { h: Math.min(hSchema, 31), pt: 8.6, min: 8.2, evolutions: 3 },
    { h: Math.min(hSchema, 27), pt: 8, min: POLICE.min, evolutions: 2 },
  ];
  for (const { h, pt, min, evolutions } of niveaux) {
    // Séance chargée : 2 consignes, une évolution « + » et une « − » par bloc, la place va aux règles.
    if (evolutions === 2) {
      blocks.forEach((b) => {
        b.consignes = b.consignes.slice(0, 2);
        if (b.evolutions.length > 2) b.evolutions = [b.evolutions[0], b.evolutions[b.evolutions.length - 1]];
      });
    }
    const place = placeRegles(blocks, w, pt, h, hFixe);
    const tailles = blocks.map((b, i) => policeBloc(b, w, place[i], min));
    if (tailles.every((t) => t !== null)) {
      blocks.forEach((b, i) => { b.pt = tailles[i] ?? POLICE.min; });
      return { pt, hSchema: h };
    }
  }
  const { h, pt } = niveaux[2];
  const place = placeRegles(blocks, w, pt, h, hFixe);
  blocks.forEach((b, i) => {
    let taille = policeBloc(b, w, place[i]);
    while (taille === null && (b.regles.length || b.points.length)) {
      b.coupe = true;
      if (b.regles.length > 1 || (b.regles.length && !b.points.length)) b.regles = retirerPhrase(b.regles);
      else b.points = b.points.slice(0, -1);
      taille = policeBloc(b, w, place[i]);
    }
    b.pt = taille ?? POLICE.min;
  });
  return { pt, hSchema: h };
}

// --- schémas ----------------------------------------------------------------
interface Entite { type: string; team?: string; x: number; y: number; size?: number; [k: string]: unknown }
interface DrillImprimable {
  pitch: { length: number; width: number };
  keyframes: { entities: Entite[]; [k: string]: unknown }[];
  teams?: Record<string, { size?: number } | undefined>;
  [k: string]: unknown;
}

/** Les deux fonctions utilisées de public/tools/tactics/render-core.js. */
export interface MoteurSchema<Svg> {
  renderStatic: (svg: Svg, drill: unknown, kfIndex: number) => unknown;
  computeArrows: (drill: unknown, kfIndex: number) => unknown[];
}

const HORS_TERRAIN = 0.9;

/**
 * Copie du schéma pour l'impression : joueurs et ballon grossis (à 45 mm de large, la taille
 * écran est illisible). Le cadrage reste celui de l'éditeur, donc la même marge fixe pour tous
 * les procédés. Un objet posé trop loin est ramené à 0,9 m de la ligne pour rester entier.
 */
function preparerSchema(source: DrillImprimable): DrillImprimable {
  const drill = JSON.parse(JSON.stringify(source)) as DrillImprimable; // le moteur modifie ce qu'il dessine
  const borner = (v: number, max: number) => Math.min(max + HORS_TERRAIN, Math.max(-HORS_TERRAIN, v));
  drill.keyframes.forEach((k) => (k.entities || []).forEach((e) => {
    const ballon = e.type === 'ball';
    if (!ballon && e.type !== 'player' && e.type !== 'support') return;
    const equipe = e.type === 'support' || (e.team !== 'home' && e.team !== 'away') ? 'support' : e.team;
    e.size = ballon ? (e.size || 1) * 1.4 : (e.size || drill.teams?.[equipe]?.size || 0.9) * 1.7;
    e.x = borner(e.x, drill.pitch.length);
    e.y = borner(e.y, drill.pitch.width);
  }));
  return drill;
}

/**
 * Dessine un schéma de l'éditeur dans `svg` et le renvoie en texte. Schéma animé : première
 * étape avec des flèches. Renvoie null si le schéma est absent ou à un ancien format.
 */
export function schemaEnTexte<Svg extends { outerHTML: string }>(source: unknown, moteur: MoteurSchema<Svg>, svg: Svg): string | null {
  const d = source as DrillImprimable | null | undefined;
  if (!d?.pitch || !d.keyframes?.length) return null;
  const drill = preparerSchema(d);
  const etape = drill.keyframes.findIndex((_, i) => moteur.computeArrows(drill, i).length > 0);
  moteur.renderStatic(svg, drill, Math.max(0, etape));
  return svg.outerHTML;
}

/** « Mer. 23/09 » */
export function dateDeLaFiche(date: string | Date | null | undefined): string | null {
  if (!date) return null;
  const d = new Date(date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return d.charAt(0).toUpperCase() + d.slice(1);
}

/** Entraînement affiché dans le bandeau : le prochain, sinon le plus récent. */
export function entrainementDeLaFiche<T extends { date: string | Date }>(rattaches: T[], maintenant = new Date()): T | null {
  const jour = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()).getTime();
  const tries = [...rattaches].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  return tries.find((t) => new Date(t.date).getTime() >= jour) ?? tries[tries.length - 1] ?? null;
}

// --- rendu ------------------------------------------------------------------
const puces = (items: string[]) => `<ul>${items.map((i) => `<li${/^\d+[.)]\s/.test(i) ? ' class="etape"' : ''}>${esc(i)}</li>`).join('')}</ul>`;
const section = (label: string, html: string) => (html ? `<h3>${label}</h3>${html}` : '');

function grilleHtml(blocks: Bloc[], { colonnes, largeur, pt, hSchema }: { colonnes: number; largeur: number; pt: number; hSchema: number }): string {
  const avecSchema = blocks.some((b) => b.schema);
  const consignes = blocks.some((b) => b.consignes.length);
  const evolutions = blocks.some((b) => b.evolutions.length);
  const cellules = blocks.map((b, i) => {
    const cell = (row: number, cls: string, html: string, fin?: number, corps?: number) => `<div class="${cls}" style="grid-column:${i + 1};grid-row:${row}${fin ? ` / ${fin}` : ''}${corps ? `;font-size:${corps.toFixed(1)}pt` : ''}">${html}</div>`;
    const visuel = !b.schema ? '' : b.schema.trim().startsWith('<svg') ? b.schema : `<img src="${esc(b.schema)}" alt="">`;
    const out = [cell(1, `bandeau${b.type === 'Situation' ? ' coeur' : ''}`,
      `<div class="ligne"><small>${b.numero}. ${TYPES[b.type] || ''}</small><b>${b.duration}'</b></div><h2>${esc(b.titre)}</h2><p>${b.infos ? `${esc(b.infos)} · ` : ''}<em>${b.debut}' à ${b.debut + b.duration}'</em></p>`)];
    if (visuel) out.push(cell(2, 'schema', visuel));
    // Sans schéma, le texte récupère la hauteur du dessin.
    out.push(cell(visuel || !avecSchema ? 3 : 2, 'regles',
      section('But', b.but ? `<p class="but">${esc(b.but)}</p>${b.butSuite.length ? puces(b.butSuite) : ''}` : '')
      + (b.regles.length || !b.but ? `<h3>Organisation et règles</h3>${puces(b.regles)}` : '')
      + section('Points', b.points.length ? puces(b.points) : '')
      + (b.coupe ? '<p class="suite">Suite dans l\'appli</p>' : ''), 4, b.pt));
    if (consignes) out.push(cell(4, 'consignes', `<h3>Consignes</h3>${puces(b.consignes)}`));
    if (evolutions) out.push(cell(consignes ? 5 : 4, 'evolution', `<h3>Évolution</h3><ul>${b.evolutions.map(([s, e]) => `<li class="signe"><b>${s}</b>${esc(e)}</li>`).join('')}</ul>`));
    return out.join('');
  }).join('\n');
  const rangs = ['auto', avecSchema ? `${hSchema.toFixed(1)}mm` : '0', '1fr', consignes && 'auto', evolutions && 'auto'].filter(Boolean).join(' ');
  return `<div class="grille" style="font-size:${pt.toFixed(1)}pt;grid-template-columns:repeat(${colonnes},${largeur.toFixed(2)}mm);grid-template-rows:${rangs}">${cellules}</div>`;
}

export function buildSessionSheetHtml({ name, meta, blocks: source, club, team, date, logo, accent = '#F6C52E' }: SessionSheet): string {
  let t = 0;
  const tous = source.map((b) => { const p = prepare(b, t); t += p.duration; return p; });
  const simples = tous.filter((b) => b.simple);
  const procedes = tous.filter((b) => !b.simple);
  procedes.forEach((b, i) => { b.numero = i + 1; });

  const { pages, colonnes, largeur } = repartir(procedes);
  const hTete = 17 + (meta.objectif ? 3.4 + nbLignes(meta.objectif, 232, 12, true) * 5.3 : 0);
  const ajustements = pages.map((blocks, i) => ajuster(blocks, largeur,
    blocks.some((b) => b.schema) ? Math.min(46, largeur * 0.552) : 0, hTete + (i === pages.length - 1 ? 5 + GAP : 0)));
  // Mêmes consignes et mêmes schémas d'une page à l'autre.
  const pt = Math.min(...ajustements.map((a) => a.pt));
  const hSchema = Math.min(...ajustements.map((a) => a.hSchema).filter(Boolean), 46);

  const chiffres = [...simples.map((b): [string, string] => [b.titre, `${b.duration}'`]), ['Date', date], ['Effectif', meta.effectif], ['Durée totale', `${t}'`]]
    .filter(([, v]) => v).map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
  const reperes = [['Principe', meta.principe], ['Moyen', meta.moyen], ['Thème', meta.theme]]
    .filter(([, v]) => v).map(([k, v]) => `<span><i>${k}</i> ${esc(v)}</span>`).join('');
  const tete = (i: number) => `<div class="tete"><div class="haut">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<div class="nom"><h1>${esc(name)}</h1><p>${[club, team].filter(Boolean).map(esc).join(' · ')}${reperes}</p></div><div class="chiffres">${chiffres}${pages.length > 1 ? `<div><small>Page</small><b>${i + 1}/${pages.length}</b></div>` : ''}</div></div>
${meta.objectif ? `<div class="objectif"><small>Objectif de la séance</small><div>${esc(meta.objectif)}</div></div>` : ''}</div>`;
  const bilan = '<div class="bilan"><span>RPE ressenti ……… / 10</span><span>À reprendre</span><i></i></div>';

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${name.replace(/[<>&]/g, ' ')}</title><style>
/* Marge portée par .page : l'impression iOS ignore celle de @page. */
@page{size:A4 landscape;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
:root{--or:${accent};--noir:#141414;--gris:#585858}
body{font:9pt/1.28 "Helvetica Neue",Helvetica,Arial,sans-serif;color:var(--noir);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:${PAGE.w + 2 * MARGE}mm;height:${PAGE.h + 2 * MARGE - 0.5}mm;padding:${MARGE}mm;display:flex;flex-direction:column;gap:${GAP}mm;overflow:hidden}
.page+.page{break-before:page;page-break-before:always}
small,i,em{font-style:normal}
.tete{border-radius:1.5mm;overflow:hidden;flex:none}
.haut{display:flex;align-items:center;gap:4mm;background:var(--noir);color:#fff;padding:2mm 4mm;height:17mm}
.haut img{width:13.5mm;height:13.5mm;border-radius:50%}
.nom{flex:1;min-width:0}h1{font-size:16pt;line-height:1.12;letter-spacing:-.01em}
.nom p{font-size:8pt;color:#c9c9c9;margin-top:.6mm}.nom span{color:#fff;font-weight:600;margin-left:5mm}.nom i{color:var(--or);font-weight:500}
.chiffres{display:flex;gap:6mm;text-align:right}.chiffres small{display:block;font-size:7.5pt;color:#c9c9c9}.chiffres b{font-size:12.5pt;line-height:1.1;white-space:nowrap}
.objectif{display:flex;align-items:baseline;gap:3mm;background:var(--or);padding:1.7mm 4mm;font-size:12pt;line-height:1.25;font-weight:700}
.objectif small{font-size:8pt;font-weight:500;white-space:nowrap}
.grille{flex:1;min-height:0;display:grid;gap:${GAP}mm}
.grille>div{border-radius:1.2mm;min-width:0;overflow:hidden}
.bandeau{background:var(--noir);color:#fff;padding:1.4mm 2mm}
.ligne{display:flex;justify-content:space-between;align-items:baseline;gap:1mm}.ligne small{font-size:7pt;color:#c9c9c9}.ligne b{font-size:12pt;line-height:1.1}
h2{font-size:10.2pt;line-height:1.16;text-wrap:balance}.ligne small{white-space:nowrap}.bandeau p{font-size:7.4pt;line-height:1.2}
.bandeau em{white-space:nowrap}
.coeur{background:var(--or);color:var(--noir)}.coeur small{color:#3b3000}
.schema svg,.schema img{display:block;width:100%;height:100%;object-fit:contain}
.regles{background:#f2f2f2;padding:1.5mm 2mm}
.consignes{background:#fdf1c8;padding:1.2mm 2mm}
.evolution{border:.3mm solid #bdbdbd;padding:1.1mm 1.7mm}
h3{font-size:7pt;line-height:1.35;font-weight:600;color:var(--gris)}*+h3{margin-top:.8mm}
.but{font-weight:700}
ul{list-style:none}li{padding-left:2.6mm;position:relative}
li::before{content:"";position:absolute;left:.2mm;top:.5em;width:1mm;height:1mm;border-radius:50%;background:var(--noir)}
.etape::before,.signe::before{display:none}.signe b{position:absolute;left:0}
.suite{font-size:7pt;color:var(--gris);margin-top:.6mm}
.bilan{flex:none;display:flex;align-items:flex-end;gap:5mm;font-size:8pt;font-weight:600;height:5mm}.bilan i{flex:1;border-bottom:.3mm solid var(--gris)}
</style></head><body>${pages.map((blocks, i) => `<div class="page">${tete(i)}
${grilleHtml(blocks, { colonnes, largeur, pt, hSchema })}
${i === pages.length - 1 ? bilan : ''}</div>`).join('\n')}</body></html>`;
}
