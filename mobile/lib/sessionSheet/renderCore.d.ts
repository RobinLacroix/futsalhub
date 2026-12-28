import type { MoteurSchema } from './sessionSheetHtml';
import type { SvgTexte } from './svgTexte';

export function creerMoteur(document: { createElementNS: (ns: string, tag: string) => SvgTexte }): MoteurSchema<SvgTexte>;
