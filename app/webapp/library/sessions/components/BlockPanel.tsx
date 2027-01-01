'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus, Trash2 } from 'lucide-react';
import type { SessionBlock } from '@/lib/services/sessionsService';
import { schematicsService, type SchematicRecord } from '@/lib/services/schematicsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { SchematicAnimatedPlayer } from '../../components/SchematicAnimatedPlayer';
import { useTheme } from '../../../contexts/ThemeContext';
import { blockMeta } from '../constants';

/** Le bloc choisi : son schéma, sa durée, sa place et ce qu'on en attend. */
export function BlockPanel({ block, index, total, procedure, renderReady, onPatch, onMove, onRemove, onDetails }: {
  block: SessionBlock | null;
  index: number;
  total: number;
  procedure: TrainingProcedureRecord | null;
  renderReady: boolean;
  onPatch: (patch: Partial<SessionBlock>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onDetails: (p: TrainingProcedureRecord) => void;
}) {
  const c = useTheme().theme.colors;
  if (!block) {
    return (
      <section aria-label="Bloc choisi" className="rounded-xl border p-3 text-[13px]" style={{ background: c.bg.surface, borderColor: c.border.subtle, color: c.text.secondary }}>
        Choisis un bloc du déroulé pour le régler.
      </section>
    );
  }
  const rule = procedure?.mecanismes?.[0]?.regle || procedure?.scoring?.[0] || procedure?.objectives;
  const facts = procedure ? [procedure.type, procedure.min_players ? `${procedure.min_players} joueurs min.` : null, procedure.field_dimensions, procedure.intensite ? `intensité ${procedure.intensite.toLowerCase()}` : null].filter(Boolean) : [];
  return (
    <section aria-label="Bloc choisi" className="flex min-h-0 min-w-0 flex-col gap-2.5 overflow-y-auto rounded-xl border p-3" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="h-3 w-1 rounded-sm" style={{ background: blockMeta(block.type).color }} />
        <h2 className="mr-auto truncate text-sm font-semibold">{blockMeta(block.type).label}</h2>
        <IconButton label="Monter le bloc" disabled={index === 0} onClick={() => onMove(-1)}><ChevronUp size={15} /></IconButton>
        <IconButton label="Descendre le bloc" disabled={index === total - 1} onClick={() => onMove(1)}><ChevronDown size={15} /></IconButton>
        <IconButton label="Retirer le bloc" onClick={onRemove}><Trash2 size={14} /></IconButton>
      </div>
      <div className="flex items-center gap-1.5">
        <IconButton label="5 minutes de moins" disabled={block.duration <= 0} onClick={() => onPatch({ duration: Math.max(0, block.duration - 5) })}><Minus size={14} /></IconButton>
        <input
          type="number" min={0} max={150} inputMode="numeric" aria-label="Durée du bloc en minutes" value={block.duration}
          onChange={(e) => onPatch({ duration: Math.min(150, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
          className="h-8 w-14 rounded-lg border text-center text-sm font-bold tabular-nums" style={{ background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary }}
        />
        <IconButton label="5 minutes de plus" onClick={() => onPatch({ duration: Math.min(150, block.duration + 5) })}><Plus size={14} /></IconButton>
        <span className="text-xs" style={{ color: c.text.secondary }}>minutes</span>
      </div>
      {procedure ? (
        <>
          {procedure.schematic_id && <Schematic key={procedure.schematic_id} id={procedure.schematic_id} ready={renderReady} />}
          <div>
            <p className="text-sm font-semibold leading-snug">{procedure.title}</p>
            <p className="text-xs" style={{ color: c.text.secondary }}>{facts.join(', ')}</p>
          </div>
          {rule && <p className="line-clamp-3 shrink-0 text-[13px]"><span style={{ color: c.text.secondary }}>Règle clé : </span>{rule}</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold" style={{ color: c.accent.default }}>
            <button type="button" className="hover:underline" onClick={() => onDetails(procedure)}>Voir la fiche</button>
            <button type="button" className="hover:underline" onClick={() => onPatch({ procedureId: null })}>Retirer le procédé</button>
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-[13px]" style={{ borderColor: c.border.strong, color: c.text.secondary }}>
          Choisis un procédé dans la liste, ou glisse-le sur le bloc.
        </p>
      )}
      <label className="block text-xs" style={{ color: c.text.secondary }}>
        Intention
        <textarea
          rows={2} value={block.intentionPedagogique} onChange={(e) => onPatch({ intentionPedagogique: e.target.value })} placeholder="Ce que ce bloc doit produire"
          className="mt-1 block w-full resize-none rounded-lg border px-2.5 py-1.5 text-[13px]" style={{ background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary }}
        />
      </label>
    </section>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <button
      type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border hover:opacity-70 disabled:cursor-not-allowed disabled:opacity-35" style={{ borderColor: c.border.subtle, color: c.text.primary }}
    >
      {children}
    </button>
  );
}

function Schematic({ id, ready }: { id: string; ready: boolean }) {
  const c = useTheme().theme.colors;
  const [record, setRecord] = useState<SchematicRecord | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    schematicsService.getSchematicById(id).then((r) => { if (!cancelled) setRecord(r); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [id]);
  if (record) return <SchematicAnimatedPlayer drill={record.data} ready={ready} />;
  return <div className="flex aspect-video items-center justify-center rounded-lg text-xs" style={{ background: c.bg.sunken, color: c.text.secondary }}>{failed ? 'Schéma introuvable' : 'Chargement du schéma…'}</div>;
}
