'use client';

import { useState, type ReactNode } from 'react';
import type { SessionBlock, SessionBlockType } from '@/lib/services/sessionsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { isBlockEmpty } from '@/lib/sessionPlan';
import { useTheme } from '../../../contexts/ThemeContext';
import { blockMeta } from '../constants';
import { AddBlockMenu } from './AddBlockMenu';
import { PROCEDURE_DRAG } from './ProcedureShelf';

const BLOCK_DRAG = 'application/x-fh-bloc';

/** Le déroulé : chaque bloc prend une hauteur proportionnelle à sa durée. Le glisser est doublé par les flèches du bloc choisi. */
export function BlockLane({ blocks, procedureById, selectedId, templates, onSelect, onReorder, onDropProcedure, onAdd }: {
  blocks: SessionBlock[];
  procedureById: Map<string, TrainingProcedureRecord>;
  selectedId: string | null;
  templates?: ReactNode;
  onSelect: (id: string) => void;
  onReorder: (id: string, targetId: string) => void;
  onDropProcedure: (blockId: string, procedureId: string) => void;
  onAdd: (type: SessionBlockType) => void;
}) {
  const c = useTheme().theme.colors;
  const [over, setOver] = useState<string | null>(null);
  return (
    <section aria-label="Déroulé de la séance" className="flex min-h-0 min-w-0 flex-col rounded-xl border p-3" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Déroulé</h2>
        {templates}
      </div>
      <ol className="mb-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {blocks.length === 0 && <li className="py-6 text-center text-[13px]" style={{ color: c.text.secondary }}>Ajoute un premier bloc.</li>}
        {blocks.map((b) => {
          const meta = blockMeta(b.type);
          const procedure = b.procedureId ? procedureById.get(b.procedureId) : undefined;
          const active = b.id === selectedId;
          const empty = isBlockEmpty(b);
          return (
            <li
              key={b.id} className="flex min-h-[46px]" style={{ flex: `${Math.max(b.duration, 1)} 0 46px`, maxHeight: 170 }}
              draggable onDragStart={(e) => { e.dataTransfer.setData(BLOCK_DRAG, b.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { e.preventDefault(); setOver(b.id); }}
              onDragLeave={() => setOver((v) => (v === b.id ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const moved = e.dataTransfer.getData(BLOCK_DRAG);
                const dropped = e.dataTransfer.getData(PROCEDURE_DRAG);
                if (moved) onReorder(moved, b.id);
                else if (dropped) onDropProcedure(b.id, dropped);
              }}
            >
              <button
                type="button" aria-pressed={active} onClick={() => onSelect(b.id)}
                className="flex w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-md border pl-4 pr-3 text-left"
                style={{
                  borderColor: active || over === b.id ? c.accent.default : c.border.subtle, boxShadow: `inset 4px 0 0 ${meta.color}`,
                  background: active || over === b.id ? c.accent.subtle : c.bg.surface,
                }}
              >
                <b className="w-8 shrink-0 text-base font-bold tabular-nums">{b.duration}&#39;</b>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs" style={{ color: c.text.secondary }}>{meta.label}{meta.isCore ? ', cœur de séance' : ''}</span>
                  <span className="block truncate text-[13px] font-semibold" style={{ color: empty ? c.warning.default : c.text.primary }}>
                    {procedure?.title || (b.procedureId ? 'Procédé archivé' : b.intentionPedagogique.trim() || (b.type === 'MatchLibre' ? 'Jeu libre' : 'Choisir un procédé'))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <AddBlockMenu onAdd={onAdd} />
    </section>
  );
}
