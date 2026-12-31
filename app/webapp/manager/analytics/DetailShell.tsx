/**
 * Vue de détail de l'Analyse : prend la place du tableau de bord, sous le même
 * bandeau de filtres. Les sections se suivent sans repasser par le tableau de bord.
 */
'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { DETAIL_KEYS, DETAIL_NAV_LABELS, DETAIL_TITLES, type DetailKey } from './AnalyticsDashboard';

/** Hauteur de l'en-tête fixe de l'application (app/webapp/layout.tsx). */
const APP_HEADER = 44;

export function DetailShell({ detail, onSelect, children }: {
  detail: DetailKey;
  /** `''` : retour au tableau de bord. */
  onSelect: (key: DetailKey | '') => void;
  children: ReactNode;
}) {
  const c = useTheme().theme.colors;
  const top = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // À l'ouverture, le lecteur d'écran et le clavier partent du titre.
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    const anchor = top.current;
    if (anchor) {
      const y = anchor.getBoundingClientRect().top + window.scrollY - APP_HEADER;
      // Sur téléphone, le bandeau remplit l'écran : on descend jusqu'à la section.
      window.scrollTo({ top: y > window.innerHeight / 3 ? y : 0 });
    }
    const row = tabs.current;
    const active = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.clientWidth) / 2;
  }, [detail]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('dialog[open], [role="dialog"]') || (e.target as HTMLElement).closest?.('input, select, textarea')) return;
      onSelect('');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  return (
    <div>
      <div ref={top} />
      <div className="sticky top-11 z-20 -mx-1 mb-3 px-1 py-1" style={{ background: c.bg.canvas }}>
        <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}` }}>
          <button
            type="button" onClick={() => onSelect('')} aria-label="Retour au tableau de bord" title="Tableau de bord (Échap)"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ color: c.accent.default, '--hover': c.accent.subtle } as CSSProperties}
          >
            <ArrowLeft size={16} aria-hidden /><span className="hidden lg:inline">Tableau de bord</span>
          </button>
          <span aria-hidden className="h-5 w-px shrink-0" style={{ background: c.border.strong }} />
          <nav aria-label="Sections de l'analyse" className="min-w-0 flex-1">
            <div ref={tabs} className="relative flex gap-0.5 overflow-x-auto [scrollbar-width:none]">
              {DETAIL_KEYS.map((key) => {
                const active = key === detail;
                return (
                  <button
                    key={key} type="button" aria-current={active ? 'page' : undefined} onClick={() => onSelect(key)}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-sm transition-colors hover:bg-[var(--hover)]"
                    style={{
                      background: active ? c.accent.subtle : undefined, color: active ? c.accent.default : c.text.secondary,
                      fontWeight: active ? 700 : 500, '--hover': c.bg.sunken,
                    } as CSSProperties}
                  >
                    {DETAIL_NAV_LABELS[key]}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>
      <h2 ref={title} tabIndex={-1} className="mb-3 text-lg font-bold outline-none" style={{ color: c.text.primary }}>{DETAIL_TITLES[detail]}</h2>
      {children}
    </div>
  );
}

// ─── Blocs communs aux sections ───────────────────────────────────────────────

export interface Fact {
  label: string;
  value: string;
  sub?: string;
  tone?: 'good' | 'bad';
  /** De 0 à 1 : trace une jauge sous la valeur. */
  ratio?: number;
}

/** L'essentiel de la section en une ligne, avant tout tableau. */
export function Facts({ items }: { items: Fact[] }) {
  const c = useTheme().theme.colors;
  if (items.length === 0) return null;
  return (
    <dl className="m-0 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
      {items.map((f) => (
        <div key={f.label} className="flex flex-col rounded-xl px-4 py-3" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}` }}>
          <dt className="text-xs" style={{ color: c.text.secondary }}>{f.label}</dt>
          <dd className="m-0 mt-0.5 text-lg font-bold leading-snug tabular-nums" style={{ color: f.tone === 'good' ? c.positive.default : f.tone === 'bad' ? c.negative.default : c.text.primary }}>
            {f.value}
          </dd>
          {f.sub && <dd className="m-0 text-xs" style={{ color: c.text.secondary }}>{f.sub}</dd>}
          {f.ratio !== undefined && (
            <dd aria-hidden className="m-0 mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: c.bg.sunken }}>
              <span className="block h-full rounded-full" style={{ width: `${f.ratio * 100}%`, background: c.chartSeries[0] }} />
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function Panel({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl p-4" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}` }}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold" style={{ color: c.text.primary }}>{title}</h3>
        {hint && <span className="text-xs" style={{ color: c.text.secondary }}>{hint}</span>}
      </div>
      {children}
    </section>
  );
}

/** Choix exclusif compact. */
export function Segmented<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: { key: T; label: string }[]; value: T; onChange: (key: T) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.5 [scrollbar-width:none]" style={{ background: c.bg.sunken }}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <button
            key={o.key} type="button" aria-pressed={active} onClick={() => onChange(o.key)}
            className="h-8 whitespace-nowrap rounded-md px-3 text-sm transition-colors"
            style={{ background: active ? c.bg.surface : 'transparent', color: active ? c.accent.default : c.text.secondary, fontWeight: active ? 700 : 500, boxShadow: active ? '0 1px 2px rgba(0,0,0,0.12)' : 'none' }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
