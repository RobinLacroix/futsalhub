/**
 * Élément SVG minimal, pour faire tourner le moteur de schémas du web
 * (render-core.js) sans navigateur : il ne sait que construire un arbre et le
 * sortir en texte. L'impression Android n'exécute pas de JavaScript, les
 * schémas doivent donc être dessinés avant.
 */
const echapper = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class SvgTexte {
  style: Record<string, string> = {};
  textContent = '';
  private enfants: SvgTexte[] = [];
  private attributs = new Map<string, string>();

  constructor(private tag: string) {}

  setAttribute(nom: string, valeur: unknown) { this.attributs.set(nom, String(valeur)); }
  getAttribute(nom: string) { return this.attributs.get(nom) ?? null; }
  appendChild(enfant: SvgTexte) { this.enfants.push(enfant); return enfant; }
  removeChild(enfant: SvgTexte) { this.enfants = this.enfants.filter((e) => e !== enfant); return enfant; }
  get firstChild(): SvgTexte | null { return this.enfants[0] ?? null; }
  addEventListener() { /* rendu statique */ }

  /** Seul sélecteur utilisé par le moteur : `#id`. */
  querySelector(selecteur: string): SvgTexte | null {
    for (const e of this.enfants) {
      if (`#${e.getAttribute('id')}` === selecteur) return e;
      const trouve = e.querySelector(selecteur);
      if (trouve) return trouve;
    }
    return null;
  }

  get outerHTML(): string {
    const attributs = [...this.attributs].map(([n, v]) => ` ${n}="${echapper(v)}"`).join('');
    return `<${this.tag}${attributs}>${echapper(this.textContent)}${this.enfants.map((e) => e.outerHTML).join('')}</${this.tag}>`;
  }
}

export const documentSvg = { createElementNS: (_ns: string, tag: string) => new SvgTexte(tag) };
