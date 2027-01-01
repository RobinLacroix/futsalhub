'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Copy, Search, Star, Trash2 } from 'lucide-react';
import type { TrainingSessionRecord } from '@/lib/services/sessionsService';
import { TRAINING_THEMES, sessionMinutes } from '@/lib/sessionPlan';
import { useTheme } from '../../../contexts/ThemeContext';
import type { SessionUse } from '../useSessionsBoard';
import { BlocksBar } from './BlocksBar';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const day = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const SORTS = { recent: 'Dernière utilisation', used: 'Les plus utilisées', name: 'Nom' } as const;

export const usageLabel = (use: SessionUse | undefined) =>
  !use ? 'Jamais utilisée' : use.next ? `Prévue le ${day(use.next)}` : use.last ? `${use.count} fois, dernière le ${day(use.last)}` : 'Jamais utilisée';

/** Toutes les séances du club : retrouver, réutiliser, ranger. */
export function SessionLibrary({ sessions, usageBySession, canEdit, onToggleModel, onDelete }: {
  sessions: TrainingSessionRecord[];
  usageBySession: Map<string, SessionUse>;
  canEdit: boolean;
  onToggleModel: (s: TrainingSessionRecord) => void;
  onDelete: (s: TrainingSessionRecord) => void;
}) {
  const c = useTheme().theme.colors;
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState('');
  const [modelsOnly, setModelsOnly] = useState(false);
  const [sort, setSort] = useState<keyof typeof SORTS>('recent');

  const visible = useMemo(() => {
    const q = norm(search);
    const when = (s: TrainingSessionRecord) => {
      const use = usageBySession.get(s.id);
      return (use?.next ?? use?.last ?? new Date(s.updated_at)).getTime();
    };
    return sessions
      .filter((s) => (!theme || s.meta?.theme === theme) && (!modelsOnly || s.meta?.modele))
      .filter((s) => !q || [s.name, s.meta?.principe, s.meta?.moyen, s.meta?.theme, s.meta?.objectif].some((v) => norm(v ?? '').includes(q)))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'used' ? (usageBySession.get(b.id)?.count ?? 0) - (usageBySession.get(a.id)?.count ?? 0) : when(b) - when(a));
  }, [sessions, usageBySession, search, theme, modelsOnly, sort]);

  const field = { background: c.bg.surface, borderColor: c.border.strong, color: c.text.primary };
  const icon = 'flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5';
  return (
    <div className="space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Rechercher une séance</span>
          <Search size={14} aria-hidden className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: c.text.tertiary }} />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, principe, moyen" className="h-9 w-full rounded-lg border pl-8 pr-2" style={field} />
        </label>
        <select aria-label="Thème" value={theme} onChange={(e) => setTheme(e.target.value)} className="h-9 rounded-lg border px-2" style={field}>
          <option value="">Tous les thèmes</option>
          {TRAINING_THEMES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Trier par" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="h-9 rounded-lg border px-2" style={field}>
          {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" aria-pressed={modelsOnly} onClick={() => setModelsOnly((v) => !v)} className="h-9 rounded-lg border px-3" style={modelsOnly ? { background: c.accent.subtle, borderColor: c.accent.default, color: c.accent.default } : field}>Modèles</button>
      </div>
      {visible.length === 0 && <p className="py-8 text-center" style={{ color: c.text.secondary }}>{sessions.length === 0 ? 'Aucune séance enregistrée.' : 'Aucune séance ne correspond.'}</p>}
      <ul className="space-y-1">
        {visible.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-1.5 sm:flex-nowrap" style={{ background: c.bg.surface, borderColor: c.border.subtle }}>
            <Link href={`/webapp/library/sessions/${s.id}`} className="min-w-0 flex-1 basis-full hover:opacity-75 sm:basis-0">
              <span className="block truncate font-semibold">{s.name || 'Sans titre'}</span>
              <span className="block truncate text-xs" style={{ color: c.text.secondary }}>{[s.meta?.theme, s.meta?.principe].filter(Boolean).join(', ') || 'Aucun thème précisé'}</span>
            </Link>
            <span className="w-28 shrink-0"><span className="mb-1 block text-xs tabular-nums">{sessionMinutes(s.blocks)} min</span><BlocksBar blocks={s.blocks} /></span>
            <span className="w-44 shrink-0 text-xs" style={{ color: c.text.secondary }}>{usageLabel(usageBySession.get(s.id))}</span>
            {canEdit && (
              <span className="flex shrink-0">
                <button type="button" aria-pressed={!!s.meta?.modele} aria-label={`Modèle : ${s.name}`} title={s.meta?.modele ? 'Retirer des modèles' : 'Garder comme modèle'} onClick={() => onToggleModel(s)} className={icon}>
                  <Star size={15} fill={s.meta?.modele ? 'currentColor' : 'none'} style={{ color: s.meta?.modele ? c.accent.default : c.text.tertiary }} />
                </button>
                <Link href={`/webapp/library/sessions/new?modele=${s.id}`} aria-label={`Réutiliser ${s.name}`} title="Réutiliser : ouvre une copie" className={icon}><Copy size={15} /></Link>
                <button type="button" aria-label={`Supprimer ${s.name}`} title="Supprimer" onClick={() => onDelete(s)} className={icon} style={{ color: c.negative.default }}><Trash2 size={15} /></button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
