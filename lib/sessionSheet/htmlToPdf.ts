/**
 * Transforme la fiche HTML en fichier PDF, dans le navigateur.
 *
 * La fiche est mise en page par le navigateur dans une iframe cachée, puis recopiée
 * dans le PDF élément par élément : fonds, cadres, puces et textes restent vectoriels
 * (nets, sélectionnables), seuls les schémas et les photos deviennent des images.
 * Ne gère que le CSS utilisé par sessionSheetHtml.ts : pas de dégradé, d'ombre ni de rotation.
 */
import type { jsPDF } from 'jspdf';

const MM = 25.4 / 96; // px CSS -> mm
const PT = 72 / 96;   // px CSS -> points
const PIXELS_PAR_PX = 3.2; // schémas à environ 300 points par pouce

/** Polices standard du PDF : jeu de caractères Windows-1252 seulement. */
const REMPLACEMENTS: Record<string, string> = {
  '\u2212': '\u2013', '\u2192': '->', '\u2190': '<-', '\u2194': '<->', '\u21d2': '=>', '\u2265': '>=', '\u2264': '<=', '\u2260': '!=',
  '\u2011': '-', '\u2010': '-', '\u2032': "'", '\u2033': '"', '\u2713': 'x', '\u25cf': '\u2022', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ',
};
const CP1252 = /[\u0020-\u007e\u00a1-\u00ff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178]/;
const encodable = (texte: string) => [...texte.normalize('NFC')].map((c) => {
  const r = REMPLACEMENTS[c] ?? c;
  if ([...r].every((x) => CP1252.test(x))) return r;
  const base = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return CP1252.test(base) ? base : '';
}).join('');

type Couleur = [number, number, number];
function couleur(css: string): Couleur | null {
  const n = css.match(/[\d.]+/g)?.map(Number);
  return !n || n.length < 3 || n[3] === 0 ? null : [n[0], n[1], n[2]];
}

async function enPixels(src: string, w: number, h: number, contenir: boolean): Promise<HTMLCanvasElement | null> {
  const img = new Image();
  if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
  img.src = src;
  try { await img.decode(); } catch { return null; } // image supprimée ou refusée : la fiche sort sans elle
  const canvas = window.document.createElement('canvas');
  canvas.width = Math.round(w * PIXELS_PAR_PX);
  canvas.height = Math.round(h * PIXELS_PAR_PX);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const e = contenir && img.naturalWidth ? Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight) : 0;
  const lw = e ? img.naturalWidth * e : canvas.width;
  const lh = e ? img.naturalHeight * e : canvas.height;
  ctx.drawImage(img, (canvas.width - lw) / 2, (canvas.height - lh) / 2, lw, lh);
  return canvas;
}

function svgEnUrl(svg: Element, w: number, h: number): string {
  const copie = svg.cloneNode(true) as Element;
  copie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copie.setAttribute('width', String(w * PIXELS_PAR_PX));
  copie.setAttribute('height', String(h * PIXELS_PAR_PX));
  copie.removeAttribute('style');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copie))}`;
}

/** Découpe un texte en lignes telles que le navigateur les a affichées. */
function lignes(noeud: Text): { texte: string; rect: DOMRect }[] {
  const doc = noeud.ownerDocument;
  const out: { texte: string; debut: number; fin: number; haut: number }[] = [];
  const range = doc.createRange();
  for (let i = 0; i < noeud.data.length; i += 1) {
    range.setStart(noeud, i); range.setEnd(noeud, i + 1);
    const r = range.getClientRects()[0];
    if (!r || (!r.width && /\s/.test(noeud.data[i]))) continue;
    const derniere = out[out.length - 1];
    if (derniere && Math.abs(derniere.haut - r.top) < r.height / 2) { derniere.texte += noeud.data[i]; derniere.fin = i + 1; }
    else out.push({ texte: noeud.data[i], debut: i, fin: i + 1, haut: r.top });
  }
  return out.map((l) => {
    const avant = l.texte.length - l.texte.trimStart().length;
    const apres = l.texte.length - l.texte.trimEnd().length;
    range.setStart(noeud, l.debut + avant); range.setEnd(noeud, Math.max(l.debut + avant, l.fin - apres));
    return { texte: l.texte.trim(), rect: range.getBoundingClientRect() };
  }).filter((l) => l.texte);
}

export async function htmlEnPdf(html: string, page: { w: number; h: number }): Promise<jsPDF> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const paysage = page.w > page.h;
  const pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: paysage ? 'landscape' : 'portrait', compress: true, putOnlyUsedFonts: true });

  const iframe = window.document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = `position:fixed;left:-20000px;top:0;border:0;width:${page.w}mm;height:${page.h}mm`;
  window.document.body.append(iframe);
  try {
    const doc = iframe.contentDocument;
    const vue = iframe.contentWindow;
    if (!doc || !vue) throw new Error('Impossible de préparer la fiche.');
    doc.open(); doc.write(html); doc.close();
    pdf.setProperties({ title: encodable(doc.title), creator: 'FutsalHub' });
    await Promise.all(Array.from(doc.images).map((img) => img.decode().catch(() => undefined)));

    const metrique = window.document.createElement('canvas').getContext('2d');
    const pages = Array.from(doc.querySelectorAll('.page'));
    for (let p = 0; p < pages.length; p += 1) {
      if (p) pdf.addPage('a4', paysage ? 'landscape' : 'portrait');
      const origine = pages[p].getBoundingClientRect();
      const X = (x: number) => (x - origine.left) * MM;
      const Y = (y: number) => (y - origine.top) * MM;

      const forme = (r: { left: number; top: number; width: number; height: number }, rayon: number, style: 'F' | 'S' | null) => {
        const max = Math.min(r.width, r.height) / 2;
        const a = Math.min(rayon, max) * MM;
        pdf.roundedRect(X(r.left), Y(r.top), r.width * MM, r.height * MM, a, a, style as 'F');
      };

      const texte = (noeud: Text, css: CSSStyleDeclaration) => {
        const corps = parseFloat(css.fontSize);
        const gras = Number(css.fontWeight) >= 600;
        pdf.setFont('helvetica', gras ? 'bold' : 'normal');
        pdf.setFontSize(corps * PT);
        pdf.setTextColor(...(couleur(css.color) ?? [0, 0, 0]));
        for (const l of lignes(noeud)) {
          const t = encodable(l.texte);
          if (!t) continue;
          // Ligne de base : dans la hauteur du texte, la part au-dessus dépend de la police du navigateur.
          let part = 0.78;
          if (metrique) {
            metrique.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
            const m = metrique.measureText('H');
            if (m.fontBoundingBoxAscent) part = m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
          }
          // Helvetica du PDF et police de l'écran n'ont pas tout à fait la même chasse : on cale la largeur exacte.
          const ecart = (l.rect.width * MM - pdf.getTextWidth(t)) / t.length;
          pdf.text(t, X(l.rect.left), Y(l.rect.top + l.rect.height * part), { charSpace: Math.abs(ecart) < corps * MM * 0.12 ? ecart : 0 });
        }
      };

      const dessiner = async (el: Element): Promise<void> => {
        const css = vue.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (css.display === 'none' || !r.width || !r.height) return;
        const rayons = [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius]
          .map((v) => (v.endsWith('%') ? (parseFloat(v) / 100) * r.width : parseFloat(v) || 0));
        const rayon = Math.max(...rayons);

        if (el.tagName.toLowerCase() === 'svg' || el.tagName === 'IMG') {
          const svg = el.tagName !== 'IMG';
          const source = svg ? svgEnUrl(el, r.width, r.height) : (el as HTMLImageElement).src;
          const canvas = await enPixels(source, r.width, r.height, !svg);
          if (!canvas) return;
          pdf.saveGraphicsState();
          if (rayon) { forme(r, rayon, null); pdf.clip(); pdf.discardPath(); }
          pdf.addImage(canvas.toDataURL('image/png'), 'PNG', X(r.left), Y(r.top), r.width * MM, r.height * MM, undefined, 'FAST');
          pdf.restoreGraphicsState();
          return;
        }

        const decoupe = rayon > 0 && css.overflow === 'hidden';
        if (decoupe) { pdf.saveGraphicsState(); forme(r, rayon, null); pdf.clip(); pdf.discardPath(); }

        const fond = couleur(css.backgroundColor);
        if (fond) {
          pdf.setFillColor(...fond);
          forme(r, rayon, 'F');
          // Coins droits d'un seul côté (bandeau collé à sa case) : on recouvre la moitié non arrondie.
          if (rayon && !rayons[2] && !rayons[3]) pdf.rect(X(r.left), Y(r.top + r.height / 2), r.width * MM, (r.height / 2) * MM, 'F');
          if (rayon && !rayons[0] && !rayons[1]) pdf.rect(X(r.left), Y(r.top), r.width * MM, (r.height / 2) * MM, 'F');
        }
        const bas = parseFloat(css.borderBottomWidth);
        const haut = parseFloat(css.borderTopWidth);
        if (bas) {
          pdf.setDrawColor(...(couleur(css.borderBottomColor) ?? [0, 0, 0]));
          pdf.setLineWidth(bas * MM);
          if (haut) forme({ left: r.left + bas / 2, top: r.top + bas / 2, width: r.width - bas, height: r.height - bas }, rayon, 'S');
          else pdf.line(X(r.left), Y(r.bottom - bas / 2), X(r.right), Y(r.bottom - bas / 2));
        }
        if (el.tagName === 'LI') {
          const puce = vue.getComputedStyle(el, '::before');
          if (puce.display !== 'none' && puce.content !== 'none') {
            const d = parseFloat(puce.width);
            pdf.setFillColor(...(couleur(puce.backgroundColor) ?? [0, 0, 0]));
            pdf.circle(X(r.left + parseFloat(puce.left) + d / 2), Y(r.top + parseFloat(puce.top) + d / 2), (d / 2) * MM, 'F');
          }
        }
        for (const enfant of Array.from(el.childNodes)) {
          if (enfant.nodeType === Node.TEXT_NODE) { if ((enfant as Text).data.trim()) texte(enfant as Text, css); }
          else if (enfant.nodeType === Node.ELEMENT_NODE) await dessiner(enfant as Element);
        }
        if (decoupe) pdf.restoreGraphicsState();
      };
      await dessiner(pages[p]);
    }
    return pdf;
  } finally {
    iframe.remove();
  }
}
