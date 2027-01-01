'use client';

import type { CSSProperties, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

/** Brique de tableau de bord : toute la surface ouvre le détail. */
export function DashboardTile({ title, hint, highlight, onOpen, children }: {
  title: string;
  hint?: ReactNode;
  /** Bordure d'alerte : quelque chose est à traiter dans cette brique. */
  highlight?: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <button
      type="button" onClick={onOpen}
      className="group flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-xl border border-[var(--edge)] px-3.5 py-3 text-left transition-colors hover:border-[var(--accent)]"
      style={{ background: c.bg.surface, color: c.text.primary, '--edge': highlight ? c.warning.default : c.border.subtle, '--accent': c.accent.default } as CSSProperties}
    >
      <span className="flex w-full items-center gap-2">
        <span className="truncate text-sm font-semibold">{title}</span>
        <span className="ml-auto shrink-0 text-xs" style={{ color: c.text.secondary }}>{hint}</span>
        <ChevronRight size={14} aria-hidden className="shrink-0" style={{ color: c.text.tertiary }} />
      </span>
      {children}
    </button>
  );
}
