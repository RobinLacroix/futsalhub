import { clubsService } from '@/lib/services/clubsService';
import { schematicsService } from '@/lib/services/schematicsService';
import type { SessionBlock, SessionMeta } from '@/lib/services/sessionsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { htmlEnPdf } from './htmlToPdf';
import { buildSessionSheetHtml, dateDeLaFiche, nomDuFichier, schemaEnTexte, type ModeleFiche, type MoteurSchema } from './sessionSheetHtml';

export interface ExportSessionInput {
  clubId: string;
  name: string;
  meta: SessionMeta;
  blocks: SessionBlock[];
  procedureById: Map<string, TrainingProcedureRecord>;
  team: string | null;
  date: string | Date | null;
}

/** Télécharge la fiche PDF de la séance, au modèle choisi. */
export async function exportSessionPdf(input: ExportSessionInput, modele: ModeleFiche): Promise<void> {
  const moteur = window.DrillRender as MoteurSchema<SVGSVGElement> | undefined;
  if (!moteur) throw new Error('Le moteur de schémas n’est pas encore chargé. Réessaie dans un instant.');

  const procedureDe = (b: SessionBlock) => (b.procedureId ? input.procedureById.get(b.procedureId) ?? null : null);
  const ids = input.blocks.map((b) => procedureDe(b)?.schematic_id).filter((id): id is string => !!id);
  const [club, schemas] = await Promise.all([
    clubsService.getClubIdentity(input.clubId),
    schematicsService.getSchematicsByIds([...new Set(ids)]),
  ]);
  const drillById = new Map(schemas.map((s) => [s.id, s.data as unknown]));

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
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      return { ...b, procedure, schema: schemaEnTexte(drill, moteur, svg) ?? procedure?.image_url ?? null };
    }),
  }, modele);

  const pdf = await htmlEnPdf(html, modele === 'portrait' ? { w: 210, h: 297 } : { w: 297, h: 210 });
  pdf.save(nomDuFichier(nom, modele));
}
