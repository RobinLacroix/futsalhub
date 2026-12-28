import { CPA_TYPES, type CpaType } from '@/lib/tactics/procedureNature';

/** Choix du type de CPA dans le formulaire d'une fiche, affiché seulement pour un CPA. */
export function CpaTypeField({
  value,
  onChange,
  fromDrill,
}: {
  value: CpaType | null;
  onChange: (v: CpaType) => void;
  /** Le schéma lié est un CPA : la phase de jeu n'est plus modifiable ici. */
  fromDrill: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Type de CPA">
      <p className="block text-sm font-medium mb-2" style={{ color: '#1A2332' }}>
        Type de CPA *
      </p>
      <div className="flex flex-wrap gap-2">
        {CPA_TYPES.map((t) => {
          const active = value === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(t)}
              style={{
                backgroundColor: active ? '#F5F3FF' : '#FFFFFF',
                color: active ? '#7c3aed' : '#697585',
                border: `1.5px solid ${active ? '#7c3aed' : '#DDE1EA'}`,
                fontWeight: active ? 600 : 400,
              }}
              className="px-3 py-1 rounded-full text-xs transition-all hover:opacity-80"
            >
              {t}
            </button>
          );
        })}
      </div>
      {fromDrill && (
        <p className="mt-2 text-xs" style={{ color: '#697585' }}>
          Le schéma lié est un CPA. Pour en faire un procédé, change sa catégorie dans l&apos;éditeur.
        </p>
      )}
    </div>
  );
}
