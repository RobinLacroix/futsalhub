/**
 * Fiche PDF de séance : recopie dans mobile/ les deux sources du web.
 *   node mobile/scripts/sync-session-sheet.mjs          met à jour les copies
 *   node mobile/scripts/sync-session-sheet.mjs --check  échoue si une copie est périmée
 *
 * À relancer après toute modification de lib/sessionSheet/sessionSheetHtml.ts ou de
 * public/tools/tactics/render-core.js.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const racine = new URL('../../', import.meta.url);
const lire = (p) => readFileSync(new URL(p, racine), 'utf8');
const entete = (source) => `// GÉNÉRÉ par mobile/scripts/sync-session-sheet.mjs depuis ${source}. Ne pas modifier.\n`;

const template = 'lib/sessionSheet/sessionSheetHtml.ts';
const moteur = 'public/tools/tactics/render-core.js';
const copies = {
  'mobile/lib/sessionSheet/sessionSheetHtml.ts': entete(template) + lire(template),
  // Le moteur attend `window` et `document` : on les lui passe, sans toucher aux globales de l'appli.
  'mobile/lib/sessionSheet/renderCore.js': `${entete(moteur)}/* eslint-disable */\nexport function creerMoteur(document) {\nvar window = {};\n${lire(moteur)}\nreturn window.DrillRender;\n}\n`,
};

const verifier = process.argv.includes('--check');
let perimes = 0;
for (const [chemin, contenu] of Object.entries(copies)) {
  let actuel = '';
  try { actuel = lire(chemin); } catch { /* première génération */ }
  if (actuel === contenu) continue;
  perimes += 1;
  if (!verifier) writeFileSync(new URL(chemin, racine), contenu);
  console.log(`${verifier ? 'périmé' : 'mis à jour'} : ${chemin}`);
}
if (!perimes) console.log('Copies à jour.');
process.exitCode = verifier && perimes ? 1 : 0;
