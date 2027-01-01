'use client';

/**
 * Création d'une séance sur un écran : procédés à gauche, déroulé au centre, bloc choisi à droite.
 * Sur grand écran la page ne défile pas, seules ses listes défilent.
 */
import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Script from 'next/script';
import { CalendarDays, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import type { SessionBlock } from '@/lib/services/sessionsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { exportSessionPdf } from '@/lib/sessionSheet/exportSessionPdf';
import type { ModeleFiche } from '@/lib/sessionSheet/sessionSheetHtml';
import { DEFAULT_SLOT, TRAINING_THEMES, isBlockEmpty, isTrainingOver, plannedLoad, recordableDuration, sessionMinutes, type SessionTheme } from '@/lib/sessionPlan';
import { useActiveTeam } from '../../../hooks/useActiveTeam';
import { useTheme } from '../../../contexts/ThemeContext';
import { DetailDialog } from '../../../components/DetailDialog';
import { newBlock } from '../constants';
import { useSessionEditor } from '../useSessionEditor';
import { ProcedureShelf } from '../components/ProcedureShelf';
import { BlockLane } from '../components/BlockLane';
import { BlockPanel } from '../components/BlockPanel';
import { PlanDialog } from '../components/PlanDialog';
import { SessionHeaderForm } from '../components/SessionHeaderForm';
import { ExportPdfMenu } from '../components/ExportPdfMenu';
import { ProcedureDetailsDialog } from '../components/ProcedureDetailsDialog';

const LIST = '/webapp/library/sessions';
const when = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ON_BAND = { background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.3)', color: '#FFFFFF' };
const OPTION = { color: '#1A2332', background: '#FFFFFF' };

export default function SessionEditorPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { theme: { colors: c } } = useTheme();
  const { activeTeam, teams, canEditTeam } = useActiveTeam();
  const editor = useSessionEditor(sessionId);
  const { draft, setBlocks, patchMeta, procedureById, training, newTraining } = editor;
  const { blocks, meta } = draft;

  const [chosen, setChosen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'plan' | 'infos' | null>(null);
  const [details, setDetails] = useState<TrainingProcedureRecord | null>(null);
  const [renderReady, setRenderReady] = useState(false);
  const [exporting, setExporting] = useState(false);

  const block = blocks.find((b) => b.id === chosen) ?? blocks.find(isBlockEmpty) ?? blocks[0] ?? null;
  const index = block ? blocks.indexOf(block) : -1;
  const patchBlock = useCallback((id: string, patch: Partial<SessionBlock>) => {
    setChosen(id);
    setBlocks((list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }, [setBlocks]);
  const moveTo = useCallback((id: string, target: number) => setBlocks((list) => {
    const from = list.findIndex((b) => b.id === id);
    if (from < 0 || target < 0 || target >= list.length || from === target) return list;
    const next = [...list];
    next.splice(target, 0, ...next.splice(from, 1));
    return next;
  }), [setBlocks]);

  const teamId = training?.team_id ?? newTraining?.teamId;
  const writableTeams = useMemo(() => teams.filter((t) => canEditTeam(t.id)), [teams, canEditTeam]);
  const readOnly = writableTeams.length === 0;
  const pastUses = editor.attached.filter((t) => t.id !== training?.id && isTrainingOver(t)).length;

  const exportPdf = async (modele: ModeleFiche) => {
    if (!editor.clubId) return;
    setExporting(true);
    editor.setError(null);
    try {
      await exportSessionPdf({
        clubId: editor.clubId, name: draft.name, meta: { ...meta, dureeTotaleMin: sessionMinutes(blocks) }, blocks, procedureById,
        team: teamId ? editor.teamNameById.get(teamId) ?? null : null, date: training?.date ?? newTraining?.date ?? null,
      }, modele);
    } catch (e) {
      editor.setError(e instanceof Error ? e.message : 'Échec de l’export PDF');
    } finally {
      setExporting(false);
    }
  };

  if (editor.loading || editor.loadError) {
    return (
      <div className="py-16 text-center text-sm" style={{ color: c.text.secondary }}>
        {editor.loadError ? <p role="alert">{editor.loadError} <Link href={LIST} className="underline">Retour aux séances</Link></p> : <p role="status">Chargement…</p>}
      </div>
    );
  }

  const status = editor.saving ? 'Enregistrement…' : editor.changed ? 'Brouillon gardé sur cet appareil' : editor.unlinked ? 'Date à enregistrer' : editor.recordId ? 'Enregistré' : 'Nouvelle séance';
  const templates = editor.sessions.filter((s) => !s.meta?.figee && s.blocks.length > 0).sort((a, b) => Number(!!b.meta?.modele) - Number(!!a.meta?.modele));

  return (
    <div className="flex flex-col gap-2 lg:h-[calc(100dvh-2.75rem-32px)] lg:min-h-[540px]" style={{ color: c.text.primary }}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2.5 text-white" style={{ background: '#1B2F52' }}>
        <Link href={LIST} aria-label="Retour aux séances" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"><ChevronLeft size={18} /></Link>
        <div className="min-w-[200px] flex-1">
          <input
            aria-label="Nom de la séance" value={draft.name} onChange={(e) => editor.setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Nom de la séance"
            className="block w-full truncate rounded bg-transparent px-1 text-lg font-black leading-tight placeholder:!text-white/75" style={{ background: 'transparent', color: '#FFFFFF' }}
          />
          <input
            aria-label="Objectif de la séance" value={meta.objectif ?? ''} onChange={(e) => patchMeta({ objectif: e.target.value })} placeholder="Objectif : ce que les joueurs doivent savoir faire à la fin"
            className="block w-full truncate rounded bg-transparent px-1 text-[13px] placeholder:!text-white/75" style={{ background: 'transparent', color: 'rgba(255,255,255,0.85)' }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <button type="button" onClick={() => setDialog('plan')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 font-semibold hover:opacity-85" style={ON_BAND}>
            <CalendarDays size={14} aria-hidden />
            {training || newTraining ? `${when((training ?? newTraining)!.date)}, ${editor.teamNameById.get(teamId ?? '') ?? ''}` : 'Date et équipe'}
          </button>
          <select
            aria-label="Thème" value={draft.theme ?? ''} onChange={(e) => editor.setTheme(e.target.value as SessionTheme)} className="h-9 rounded-lg border px-2" style={ON_BAND}
          >
            <option value="" disabled style={OPTION}>Thème</option>
            {TRAINING_THEMES.map((t) => <option key={t} value={t} style={OPTION}>{t}</option>)}
          </select>
          <span className="inline-flex h-9 items-center gap-1 rounded-lg border px-2" style={ON_BAND}>
            Intensité
            {(['rpeMin', 'rpeMax'] as const).map((key, i) => (
              <span key={key} className="inline-flex items-center gap-1">
                {i === 1 && 'à'}
                <select
                  aria-label={i === 0 ? 'Intensité minimale visée' : 'Intensité maximale visée'} value={meta[key] ?? ''} className="bg-transparent font-semibold" style={{ background: 'transparent', color: '#FFFFFF' }}
                  onChange={(e) => patchMeta({ [key]: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="" style={OPTION}>–</option>
                  {Array.from({ length: 10 }, (_, n) => <option key={n} value={n + 1} style={OPTION}>{n + 1}</option>)}
                </select>
              </span>
            ))}
          </span>
          <button type="button" aria-label="Principe, moyen et autres informations" title="Principe, moyen, phase" onClick={() => setDialog('infos')} className="flex h-9 w-9 items-center justify-center rounded-lg border hover:opacity-85" style={ON_BAND}><SlidersHorizontal size={15} /></button>
          <button
            type="button" onClick={editor.save} disabled={editor.saving || readOnly || (!editor.changed && !editor.unlinked && !!editor.recordId)}
            className="h-9 rounded-lg px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-60" style={{ background: c.accent.fill, color: c.text.onFill }}
          >
            Enregistrer
          </button>
        </div>
      </header>

      {editor.error && <Notice tone={c.negative.default}><span role="alert">{editor.error}</span></Notice>}
      {editor.recovered && (
        <Notice tone={c.warning.default}>
          Un brouillon non enregistré de cette séance existe sur cet appareil.
          <button type="button" className="font-semibold underline" onClick={() => { editor.resume(); setChosen(null); }}>Reprendre</button>
          <button type="button" className="underline" onClick={editor.discard}>Supprimer le brouillon</button>
        </Notice>
      )}
      {editor.changed && pastUses > 0 && (
        <Notice tone={c.accent.default}>Cette séance a déjà servi {pastUses} fois. Les entraînements passés gardent leur version.</Notice>
      )}

      <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(210px,1fr)_minmax(0,1.3fr)_minmax(270px,1.15fr)]">
        {/* Sur téléphone, le déroulé passe avant la bibliothèque. */}
        <div className="order-3 grid min-h-0 min-w-0 lg:order-1">
          <ProcedureShelf
            procedures={editor.procedures} blockType={block?.type ?? null} selectedId={block?.procedureId ?? null} theme={draft.theme} lastUse={editor.lastUse}
            onPick={(id) => { if (block) patchBlock(block.id, { procedureId: id }); }} onDetails={setDetails}
          />
        </div>
        <div className="order-1 grid min-h-0 min-w-0 lg:order-2">
          <BlockLane
            blocks={blocks} procedureById={procedureById} selectedId={block?.id ?? null} onSelect={setChosen}
            onReorder={(id, targetId) => { moveTo(id, blocks.findIndex((b) => b.id === targetId)); setChosen(id); }}
            onDropProcedure={(id, procedureId) => patchBlock(id, { procedureId })}
            onAdd={(type) => { const added = newBlock(type); setBlocks((list) => [...list, added]); setChosen(added.id); }}
            templates={!editor.recordId && templates.length > 0 && (
              <select
                aria-label="Partir d'une séance existante" value="" className="h-7 max-w-[55%] rounded-lg border px-1.5 text-xs" style={{ background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary }}
                onChange={(e) => {
                  const template = templates.find((s) => s.id === e.target.value);
                  if (template && (!blocks.some((b) => b.procedureId) || window.confirm('Remplacer le déroulé actuel par celui de cette séance ?'))) { editor.applyTemplate(template); setChosen(null); }
                }}
              >
                <option value="">Partir d&apos;un modèle</option>
                {templates.map((s) => <option key={s.id} value={s.id}>{s.meta?.modele ? '★ ' : ''}{s.name || 'Sans titre'}</option>)}
              </select>
            )}
          />
        </div>
        <div className="order-2 grid min-h-0 min-w-0 lg:order-3">
          <BlockPanel
            block={block} index={index} total={blocks.length} procedure={block?.procedureId ? procedureById.get(block.procedureId) ?? null : null} renderReady={renderReady}
            onPatch={(patch) => { if (block) patchBlock(block.id, patch); }}
            onMove={(dir) => { if (block) { moveTo(block.id, index + dir); setChosen(block.id); } }}
            onRemove={() => { if (block) { setBlocks((list) => list.filter((b) => b.id !== block.id)); setChosen(null); } }}
            onDetails={setDetails}
          />
        </div>
      </div>

      <Checks editor={editor} status={status}>
        <ExportPdfMenu onExport={exportPdf} exporting={exporting} disabled={!renderReady || blocks.length === 0} />
      </Checks>

      {dialog === 'plan' && (
        <PlanDialog
          teams={writableTeams} teamNameById={editor.teamNameById} trainings={editor.trainings} attached={editor.attached} current={training} draft={newTraining}
          defaultTeamId={activeTeam?.id ?? ''} readyPlayers={editor.readyPlayers ?? []}
          onChooseExisting={editor.chooseTraining}
          onChooseNew={(plan) => { editor.setNewTraining(plan); editor.setTraining(null); }}
          onDetach={editor.detach} onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'infos' && (
        <DetailDialog title="Informations de la séance" colors={{ bg: c.bg.canvas, header: c.bg.surface, border: c.border.subtle, text: c.text.primary }} onClose={() => setDialog(null)}>
          <SessionHeaderForm meta={meta} onMetaChange={patchMeta} />
        </DetailDialog>
      )}
      {details && <ProcedureDetailsDialog procedure={details} onClose={() => setDetails(null)} renderReady={renderReady} />}
      <Script src="/tools/tactics/render-core.js" strategy="afterInteractive" onReady={() => setRenderReady(true)} />
    </div>
  );
}

function Notice({ tone, children }: { tone: string; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-[13px]" style={{ background: c.bg.surface, borderColor: tone }}>{children}</div>;
}

/** Ce qui cloche avant d'aller au gymnase : temps, charge, effectif, blocs à remplir. */
function Checks({ editor, status, children }: { editor: ReturnType<typeof useSessionEditor>; status: string; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  const { draft: { blocks, meta }, procedureById, group } = editor;
  const minutes = sessionMinutes(blocks);
  const slot = meta.creneauMin ?? DEFAULT_SLOT;
  const load = plannedLoad(minutes, meta.rpeMin, meta.rpeMax);
  const needed = Math.max(0, ...blocks.map((b) => procedureById.get(b.procedureId ?? '')?.min_players ?? 0));
  const empty = blocks.filter(isBlockEmpty).length;
  const short = !!group && needed > group.count;
  const warn = c.warning.default;
  return (
    <footer className="grid grid-cols-2 items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-2 md:flex md:flex-wrap md:gap-x-8" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <Check label="Durée" color={minutes > slot || recordableDuration(minutes) === null ? warn : undefined}
        note={minutes > slot ? `${minutes - slot} min de trop` : recordableDuration(minutes) === null ? 'hors 45 à 150, sans charge' : minutes < slot ? `${slot - minutes} min libres` : 'créneau rempli'}>
        {minutes} /
        <input
          type="number" min={45} max={150} step={5} aria-label="Créneau de gymnase en minutes" value={slot} onChange={(e) => editor.patchMeta({ creneauMin: parseInt(e.target.value, 10) || DEFAULT_SLOT })}
          className="mx-1 w-12 rounded border px-1 text-sm font-bold tabular-nums" style={{ background: c.bg.surface, borderColor: c.border.subtle, color: c.text.primary }}
        />min
      </Check>
      <Check label="Charge prévue" note={load === null ? "fixe l'intensité visée" : 'durée × intensité'}>{load === null ? '–' : load.toLocaleString('fr-FR')}</Check>
      <Check label="Effectif" color={short ? warn : undefined} note={needed > 0 ? `${needed} requis par les procédés` : 'aucun minimum connu'}>{group ? `${group.count} ${group.label}` : 'Non chargé'}</Check>
      <Check label="Contenu" color={empty > 0 ? warn : undefined} note={`${blocks.length} bloc${blocks.length > 1 ? 's' : ''}`}>{empty > 0 ? `${empty} à remplir` : 'Complet'}</Check>
      <span role="status" className="text-xs md:ml-auto" style={{ color: c.text.secondary }}>{status}</span>
      {children}
    </footer>
  );
}

function Check({ label, note, color, children }: { label: string; note: string; color?: string; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <div className="min-w-0">
      <span className="block text-xs" style={{ color: c.text.secondary }}>{label}</span>
      <b className="block whitespace-nowrap text-sm font-bold tabular-nums" style={{ color }}>{children}</b>
      <span className="block text-xs" style={{ color: c.text.secondary }}>{note}</span>
    </div>
  );
}
