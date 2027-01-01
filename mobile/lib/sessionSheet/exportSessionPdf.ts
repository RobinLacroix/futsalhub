import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { requireOptionalNativeModule } from 'expo';
import { getClubIdentity } from '../services/clubs';
import { getSchematicsByIds } from '../services/schematicsService';
import type { SessionBlock, SessionMeta } from '../services/sessionsService';
import type { TrainingProcedureRecord } from '../services/trainingProceduresService';
import { creerMoteur } from './renderCore';
import { buildSessionSheetHtml, dateDeLaFiche, nomDuFichier, schemaEnTexte, type ModeleFiche } from './sessionSheetHtml';
import { SvgTexte, documentSvg } from './svgTexte';

/** A4, en points. */
const A4 = { paysage: { width: 842, height: 595 }, portrait: { width: 595, height: 842 } };

export interface ExportSessionInput {
  clubId: string;
  name: string;
  meta: SessionMeta;
  blocks: SessionBlock[];
  procedureById: Map<string, TrainingProcedureRecord>;
  team: string | null;
  date: string | null;
}

/**
 * expo-print est un module natif : il n'existe que dans les builds faits après son
 * ajout. On vérifie sa présence AVANT de l'importer : en production, une erreur au
 * chargement d'un module ferme l'application, un try/catch ne la rattrape pas.
 */
async function chargerImpression() {
  if (!requireOptionalNativeModule('ExpoPrint')) {
    throw new Error('L’export PDF demande la dernière version de l’application. Mets-la à jour, puis réessaie.');
  }
  return import('expo-print');
}

/** Écrit la page dans un PDF A4 nommé `nom` et rend son adresse. */
export async function creerPdf(html: string, format: keyof typeof A4, nom: string): Promise<string> {
  const Print = await chargerImpression();
  // textZoom : sans lui, Android applique la taille de texte du téléphone et la fiche déborde.
  const { uri } = await Print.printToFileAsync({ html, ...A4[format], textZoom: 100 });
  const fichier = `${FileSystem.cacheDirectory}${nom}`;
  await FileSystem.deleteAsync(fichier, { idempotent: true });
  await FileSystem.moveAsync({ from: uri, to: fichier });
  return fichier;
}

/** Fiche PDF de la séance, proposée dans la feuille de partage (AirDrop, Fichiers, impression...). */
export async function exportSessionPdf(input: ExportSessionInput, modele: ModeleFiche): Promise<void> {
  await chargerImpression();

  const procedureDe = (b: SessionBlock) => (b.procedureId ? input.procedureById.get(b.procedureId) ?? null : null);
  const ids = input.blocks.map((b) => procedureDe(b)?.schematic_id).filter((id): id is string => !!id);
  const [club, schemas] = await Promise.all([getClubIdentity(input.clubId), getSchematicsByIds([...new Set(ids)])]);
  const drillById = new Map(schemas.map((s) => [s.id, s.data]));
  const moteur = creerMoteur(documentSvg);
  const nom = input.name.trim() || 'Séance';

  const html = buildSessionSheetHtml({
    name: nom,
    meta: input.meta,
    club: club?.name,
    logo: club?.logo_url,
    team: input.team,
    date: dateDeLaFiche(input.date),
    blocks: input.blocks.map((b) => {
      const procedure = procedureDe(b);
      const drill = procedure?.schematic_id ? drillById.get(procedure.schematic_id) : null;
      return { ...b, procedure, schema: schemaEnTexte(drill, moteur, new SvgTexte('svg')) ?? procedure?.image_url ?? null };
    }),
  }, modele);

  const fichier = await creerPdf(html, modele, nomDuFichier(nom, modele));
  await Sharing.shareAsync(fichier, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: nom });
}
