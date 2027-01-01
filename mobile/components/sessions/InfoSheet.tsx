/** Thème, intensité, créneau, puis ce qui ne sert pas à chaque séance. */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { SessionEditor } from '../../hooks/useSessionEditor';
import { DEFAULT_SLOT, TRAINING_THEMES, type SessionTheme } from '../../lib/sessionPlan';
import type { LearningPhase } from '../../lib/services/sessionsService';
import { ChipGroup, Field, Input, Sheet, type ChipOption } from '../ui';
import { Stepper } from './sessionUi';

const THEMES: readonly ChipOption<SessionTheme>[] = TRAINING_THEMES.map((value) => ({ value, label: value }));
const PHASES: readonly ChipOption<LearningPhase | ''>[] = [
  { value: '', label: 'Non précisée' }, { value: 'Phase 1', label: 'Phase 1' }, { value: 'Phase 2', label: 'Phase 2' }, { value: 'Mix', label: 'Mix' },
];
const DEFAULT_RPE = { rpeMin: 5, rpeMax: 7 };

export function InfoSheet({ visible, editor, onClose }: { visible: boolean; editor: SessionEditor; onClose: () => void }) {
  const { draft: { meta, theme }, patchMeta, setTheme } = editor;
  const slot = meta.creneauMin ?? DEFAULT_SLOT;
  const rpe = (key: 'rpeMin' | 'rpeMax', label: string) => {
    const value = meta[key];
    const move = (by: number) => patchMeta({ [key]: value ? Math.min(10, Math.max(1, value + by)) : DEFAULT_RPE[key] });
    return <Stepper label={label} value={value ? String(value) : '–'} unit="/ 10" lessDisabled={value === 1} moreDisabled={value === 10} onLess={() => move(-1)} onMore={() => move(1)} />;
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Réglages de la séance" maxHeight="90%">
      <Field label="Thème"><ChipGroup label="Thème" options={THEMES} value={theme} onChange={setTheme} /></Field>
      <View style={styles.row}>
        <Field label="Intensité visée, de">{rpe('rpeMin', 'Intensité minimale')}</Field>
        <Field label="à">{rpe('rpeMax', 'Intensité maximale')}</Field>
        <Field label="Créneau de gymnase">
          <Stepper label="Créneau" value={String(slot)} unit="min" lessDisabled={slot <= 45} moreDisabled={slot >= 150} onLess={() => patchMeta({ creneauMin: Math.max(45, slot - 5) })} onMore={() => patchMeta({ creneauMin: Math.min(150, slot + 5) })} />
        </Field>
      </View>
      <Input label="Objectif" value={meta.objectif ?? ''} onChangeText={(objectif) => patchMeta({ objectif })} optional placeholder="Ce que les joueurs doivent savoir faire à la fin" />
      <Input label="Principe servi" value={meta.principe} onChangeText={(principe) => patchMeta({ principe })} optional placeholder="Ex : supériorité collective offensive" />
      <Input label="Moyen travaillé" value={meta.moyen ?? ''} onChangeText={(moyen) => patchMeta({ moyen })} optional placeholder="Ex : dualité meneur et ailier" />
      <Input label="Effectif prévu" value={meta.effectif ?? ''} onChangeText={(effectif) => patchMeta({ effectif })} optional placeholder="Ex : 12 joueurs" />
      <Field label="Phase d'apprentissage" optional>
        <ChipGroup label="Phase d'apprentissage" options={PHASES} value={meta.phase ?? ''} onChange={(v) => patchMeta({ phase: v || undefined })} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 12 } });
