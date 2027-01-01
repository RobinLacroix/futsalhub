'use client';

import { useMemo, useState } from 'react';
import { Info, Search } from 'lucide-react';
import type { SessionBlockType } from '@/lib/services/sessionsService';
import type { TrainingProcedureRecord } from '@/lib/services/trainingProceduresService';
import { SUGGESTED_TYPES, procedureTheme } from '@/lib/sessionPlan';
import { useTheme } from '../../../contexts/ThemeContext';
import { blockMeta } from '../constants';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const PROCEDURE_DRAG = 'application/x-fh-procede';

/** Bibliothèque de procédés : ceux qui conviennent au bloc choisi d'abord, puis ceux du thème de la séance. */
export function ProcedureShelf({ procedures, blockType, selectedId, theme, lastUse, onPick, onDetails }: {
  procedures: TrainingProcedureRecord[];
  blockType: SessionBlockType | null;
  selectedId: string | null;
  theme: string | null;
  lastUse: Map<string, Date>;
  onPick: (id: string) => void;
  onDetails: (p: TrainingProcedureRecord) => void;
}) {
  const c = useTheme().theme.colors;
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const query = norm(search);

  const visible = useMemo(() => {
    // Une recherche porte sur toute la bibliothèque, quel que soit le bloc.
    const list = procedures.filter((p) => {
      if (query) return [p.title, p.theme, p.type, ...(p.principes ?? [])].some((v) => norm(v ?? '').includes(query));
      return all || !blockType || SUGGESTED_TYPES[blockType].includes(p.type);
    });
    const onTheme = (p: TrainingProcedureRecord) => (theme && procedureTheme(p) === theme ? 0 : 1);
    return list.sort((a, b) => onTheme(a) - onTheme(b) || a.title.localeCompare(b.title));
  }, [procedures, query, all, blockType, theme]);

  return (
    <section aria-label="Procédés" className="flex min-h-0 min-w-0 flex-col rounded-xl border p-3" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Procédés</h2>
        <span className="text-xs tabular-nums" style={{ color: c.text.secondary }}>{visible.length} sur {procedures.length}</span>
      </div>
      <label className="relative mb-2 block">
        <span className="sr-only">Rechercher un procédé</span>
        <Search size={14} aria-hidden className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: c.text.tertiary }} />
        <input
          type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, thème, principe"
          className="h-9 w-full rounded-lg border pl-8 pr-2 text-[13px]" style={{ background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary }}
        />
      </label>
      {!query && blockType && (
        <div role="group" aria-label="Procédés affichés" className="mb-2 flex gap-1 text-xs">
          {[false, true].map((value) => (
            <button
              key={String(value)} type="button" aria-pressed={all === value} onClick={() => setAll(value)} className="min-w-0 truncate rounded-full border px-2.5 py-1"
              style={all === value ? { background: c.accent.subtle, borderColor: c.accent.default, color: c.accent.default, fontWeight: 600 } : { borderColor: c.border.subtle, color: c.text.secondary }}
            >
              {value ? 'Tous' : `Pour ${blockMeta(blockType).shortLabel.toLowerCase()}`}
            </button>
          ))}
        </div>
      )}
      <ul className="-mr-1.5 max-h-96 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1.5 lg:max-h-none">
        {visible.length === 0 && (
          <li className="py-4 text-[13px]" style={{ color: c.text.secondary }}>{query ? 'Aucun procédé ne correspond.' : 'Aucun procédé de ce format. Affiche « Tous ».'}</li>
        )}
        {visible.map((p) => {
          const used = lastUse.get(p.id);
          const active = p.id === selectedId;
          return (
            <li
              key={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData(PROCEDURE_DRAG, p.id); e.dataTransfer.effectAllowed = 'copy'; }}
              className="flex items-stretch rounded-lg border" style={{ borderColor: active ? c.accent.default : c.border.subtle, background: active ? c.accent.subtle : undefined }}
            >
              <button type="button" aria-pressed={active} onClick={() => onPick(p.id)} className="min-w-0 flex-1 cursor-pointer rounded-l-lg px-2.5 py-1.5 text-left hover:opacity-75">
                <span className="line-clamp-2 text-[13px] font-medium leading-snug">{p.title || 'Sans titre'}</span>
                <span className="block text-xs" style={{ color: c.text.secondary }}>
                  {[procedureTheme(p), p.min_players ? `${p.min_players} j. min` : null, p.intensite?.toLowerCase()].filter(Boolean).join(', ')}
                </span>
                <span className="block text-xs" style={{ color: c.text.secondary }}>
                  {used ? `Fait le ${used.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: used.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}` : 'Pas encore utilisé'}
                </span>
              </button>
              <button type="button" aria-label={`Détail de ${p.title}`} title="Voir la fiche" onClick={() => onDetails(p)} className="flex w-8 shrink-0 items-center justify-center hover:opacity-70" style={{ color: c.text.tertiary }}>
                <Info size={14} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
