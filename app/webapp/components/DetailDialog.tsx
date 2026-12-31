'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface DetailDialogColors { bg: string; header: string; border: string; text: string }

/** Panneau de détail d'un tableau de bord. `<dialog>` natif : Échap, focus et voile sont gérés par le navigateur. */
export function DetailDialog({ title, colors, onClose, children }: {
  title: string;
  colors: DetailDialogColors;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      // Le contenu remplit la boîte : un clic reçu par le dialog lui-même vient du voile.
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      className="m-auto max-h-[90dvh] w-[min(1080px,calc(100vw-2rem))] max-w-none overflow-hidden rounded-2xl p-0 backdrop:bg-black/50"
      style={{ background: colors.bg, color: colors.text }}
    >
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex items-center justify-between px-5 py-3" style={{ background: colors.header, borderBottom: `1px solid ${colors.border}` }}>
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" aria-label="Fermer" onClick={() => ref.current?.close()} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5">
            <X size={18} />
          </button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}
