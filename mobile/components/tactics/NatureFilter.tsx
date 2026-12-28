import { View } from 'react-native';
import { makeStyles } from '../../contexts/ThemeContext';
import {
  CPA_TYPES,
  CPA_UNTYPED,
  NATURE_OPTIONS,
  type CpaTypeFilterValue,
  type NatureFilterValue,
} from '../../lib/tactics/procedureNature';
import type { LibraryCard } from '../../lib/services/trainingProceduresService';
import { FilterChip } from './FilterChip';

/**
 * Filtre principal de la bibliothèque (racine et dossier) : tout, procédés, CPA
 * ou animations, puis type de CPA. `cards` = cartes déjà passées par les autres
 * filtres, pour que les compteurs signalent ce que la nature écarte.
 */
export function NatureFilter({
  cards,
  nature,
  cpaType,
  onNatureChange,
  onCpaTypeChange,
}: {
  cards: LibraryCard[];
  nature: NatureFilterValue;
  cpaType: CpaTypeFilterValue;
  onNatureChange: (v: NatureFilterValue) => void;
  onCpaTypeChange: (v: CpaTypeFilterValue) => void;
}) {
  const s = useStyles();
  const count = (v: NatureFilterValue) => (v === 'all' ? cards.length : cards.filter((card) => card.nature === v).length);
  const cpas = cards.filter((card) => card.nature === 'cpa');
  const untyped = cpas.filter((card) => card.cpaType === null).length;

  return (
    <>
      <View style={s.row}>
        {NATURE_OPTIONS.map((o) => (
          <FilterChip key={o.value} active={nature === o.value} label={`${o.label} (${count(o.value)})`} onPress={() => onNatureChange(o.value)} />
        ))}
      </View>
      {nature === 'cpa' && (
        <View style={s.row}>
          <FilterChip active={cpaType === ''} label="Tous les types" onPress={() => onCpaTypeChange('')} />
          {CPA_TYPES.map((t) => (
            <FilterChip
              key={t}
              active={cpaType === t}
              label={`${t} (${cpas.filter((card) => card.cpaType === t).length})`}
              onPress={() => onCpaTypeChange(t)}
            />
          ))}
          {(untyped > 0 || cpaType === CPA_UNTYPED) && (
            <FilterChip active={cpaType === CPA_UNTYPED} label={`À préciser (${untyped})`} onPress={() => onCpaTypeChange(CPA_UNTYPED)} />
          )}
        </View>
      )}
    </>
  );
}

const useStyles = makeStyles((t) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, marginBottom: t.space.md },
}));
