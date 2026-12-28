import {
  CPA_TYPES,
  CPA_UNTYPED,
  NATURE_OPTIONS,
  type CpaTypeFilterValue,
  type NatureFilterValue,
} from '@/lib/tactics/procedureNature';

const ACCENT = '#3B82F6';
const BORDER = '#DDE1EA';
const TEXT = '#1A2332';
const MUTED = '#697585';

/**
 * Filtre principal de la bibliothèque : procédés, CPA, animations ou tout, puis
 * type de CPA. Les compteurs tiennent compte des autres filtres et du dossier
 * ouvert : un contenu écarté par la nature reste signalé.
 */
export function NatureFilter({
  nature,
  cpaType,
  counts,
  cpaCounts,
  onNatureChange,
  onCpaTypeChange,
}: {
  nature: NatureFilterValue;
  cpaType: CpaTypeFilterValue;
  counts: Record<NatureFilterValue, number>;
  cpaCounts: Record<string, number>;
  onNatureChange: (v: NatureFilterValue) => void;
  onCpaTypeChange: (v: CpaTypeFilterValue) => void;
}) {
  const typeOptions: { value: CpaTypeFilterValue; label: string }[] = [
    { value: '', label: 'Tous les types' },
    ...CPA_TYPES.map((t) => ({ value: t, label: t })),
    ...(cpaCounts[CPA_UNTYPED] || cpaType === CPA_UNTYPED ? [{ value: CPA_UNTYPED, label: 'À préciser' } as const] : []),
  ];
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Nature" className="flex flex-wrap gap-2">
        {NATURE_OPTIONS.map((o) => {
          const active = nature === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onNatureChange(o.value)}
              style={{
                backgroundColor: active ? ACCENT : '#FFFFFF',
                color: active ? '#FFFFFF' : TEXT,
                border: `1px solid ${active ? ACCENT : BORDER}`,
              }}
              className="px-3 py-1.5 rounded-lg text-sm font-medium transition-opacity hover:opacity-80"
            >
              {o.label} <span className="opacity-70">{counts[o.value]}</span>
            </button>
          );
        })}
      </div>
      {nature === 'cpa' && (
        <div role="group" aria-label="Type de CPA" className="flex flex-wrap gap-1.5">
          {typeOptions.map((o) => {
            const active = cpaType === o.value;
            return (
              <button
                key={o.value || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => onCpaTypeChange(o.value)}
                style={{
                  backgroundColor: active ? '#EFF6FF' : '#FFFFFF',
                  color: active ? ACCENT : MUTED,
                  border: `1px solid ${active ? ACCENT : BORDER}`,
                  fontWeight: active ? 600 : 400,
                }}
                className="px-2.5 py-1 rounded-full text-xs transition-opacity hover:opacity-80"
              >
                {o.label}
                {o.value ? ` (${cpaCounts[o.value] || 0})` : ''}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
