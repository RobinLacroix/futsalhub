'use client';

import { useEffect, useRef, useState } from 'react';
import { FileDown } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import type { ModeleFiche } from '@/lib/sessionSheet/sessionSheetHtml';

const MODELES: { value: ModeleFiche; label: string; detail: string }[] = [
  { value: 'paysage', label: 'Slide paysage', detail: 'La séance en colonnes, à projeter ou afficher' },
  { value: 'portrait', label: 'Fiche A4 portrait', detail: 'Le détail de chaque procédé, à emporter sur le terrain' },
];

/** « Exporter en PDF » : choix du modèle, puis téléchargement. */
export function ExportPdfMenu({ onExport, exporting, disabled }: { onExport: (modele: ModeleFiche) => void; exporting: boolean; disabled: boolean }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const fermer = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', fermer);
    document.addEventListener('keydown', fermer);
    return () => {
      document.removeEventListener('mousedown', fermer);
      document.removeEventListener('keydown', fermer);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={disabled || exporting}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-50"
        style={{ background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary }}
      >
        <FileDown className="h-4 w-4" /> {exporting ? 'Préparation…' : 'Exporter en PDF'}
      </button>
      {open && (
        <div role="menu" className="absolute z-10 bottom-full right-0 mb-2 w-72 max-w-[calc(100vw-4.5rem)] bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
          {MODELES.map((m) => (
            <button
              key={m.value}
              role="menuitem"
              onClick={() => { setOpen(false); onExport(m.value); }}
              className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50"
            >
              <span className="w-7 flex justify-center shrink-0" aria-hidden>
                <span className={`block rounded-sm border-2 border-gray-300 ${m.value === 'paysage' ? 'w-7 h-5' : 'w-5 h-7'}`} />
              </span>
              <span>
                <span className="block text-sm font-medium text-gray-800">{m.label}</span>
                <span className="block text-xs text-gray-500">{m.detail}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
