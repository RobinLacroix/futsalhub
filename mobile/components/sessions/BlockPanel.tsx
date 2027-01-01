/** Le bloc choisi : son schéma, sa durée, sa place et ce qu'on en attend. */

import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import type { SessionBlock } from '../../lib/services/sessionsService';
import { getSchematicById, type SchematicRecord } from '../../lib/services/schematicsService';
import type { TrainingProcedureRecord } from '../../lib/services/trainingProceduresService';
import { blockMeta } from '../../lib/tactics/sessionBlocks';
import { Muted } from '../dashboard/bricks';
import { DrillPlayer } from '../tactics/DrillPlayer';
import { Button, IconButton, Input, Text } from '../ui';
import { Stepper, TextLink } from './sessionUi';

const STEP = 5;
const MAX = 150;

export function BlockPanel({ block, index, total, procedure, showTitle = true, onPatch, onMove, onRemove, onDetails, onChoose }: {
  block: SessionBlock;
  index: number;
  total: number;
  procedure: TrainingProcedureRecord | null;
  /** Faux quand le panneau qui le contient porte déjà le nom du bloc. */
  showTitle?: boolean;
  onPatch: (patch: Partial<SessionBlock>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onDetails: (p: TrainingProcedureRecord) => void;
  /** Absent quand la liste des procédés est à côté. */
  onChoose?: () => void;
}) {
  const c = useTheme().theme.colors;
  const rule = procedure?.mecanismes?.[0]?.regle || procedure?.scoring?.[0] || procedure?.objectives;
  const facts = procedure && [procedure.type, procedure.min_players ? `${procedure.min_players} joueurs min.` : null, procedure.field_dimensions, procedure.intensite ? `intensité ${procedure.intensite.toLowerCase()}` : null].filter(Boolean).join(', ');
  return (
    <View style={styles.root}>
      {showTitle && (
        <View style={styles.title}>
          <View style={[styles.stripe, { backgroundColor: blockMeta(block.type).color }]} />
          <Text variant="callout" weight="700" style={styles.flex} numberOfLines={1} accessibilityRole="header">{blockMeta(block.type).label}</Text>
        </View>
      )}
      <View style={styles.tools}>
        <Stepper
          label="Durée du bloc" value={String(block.duration)} unit="min" lessDisabled={block.duration <= 0} moreDisabled={block.duration >= MAX}
          onLess={() => onPatch({ duration: Math.max(0, block.duration - STEP) })} onMore={() => onPatch({ duration: Math.min(MAX, block.duration + STEP) })}
        />
        <View style={styles.order}>
          <IconButton icon="chevron-up" label="Monter le bloc" disabled={index === 0} onPress={() => onMove(-1)} />
          <IconButton icon="chevron-down" label="Descendre le bloc" disabled={index === total - 1} onPress={() => onMove(1)} />
          <IconButton icon="trash-outline" label="Retirer le bloc" onPress={onRemove} />
        </View>
      </View>
      {procedure ? (
        <>
          {procedure.schematic_id && <Schematic key={procedure.schematic_id} id={procedure.schematic_id} />}
          <View>
            <Text variant="callout" weight="700">{procedure.title}</Text>
            <Muted>{facts}</Muted>
          </View>
          {rule ? <Text variant="callout" numberOfLines={3}><Text variant="callout" tone="secondary">Règle clé : </Text>{rule}</Text> : null}
          <View style={styles.links}>
            {onChoose && <TextLink label="Changer" onPress={onChoose} />}
            <TextLink label="Voir la fiche" onPress={() => onDetails(procedure)} />
            <TextLink label="Retirer" onPress={() => onPatch({ procedureId: null })} />
          </View>
        </>
      ) : onChoose ? <Button label="Choisir un procédé" icon="albums-outline" variant="secondary" onPress={onChoose} block /> : (
        <View style={[styles.empty, { borderColor: c.border.strong }]}><Muted style={styles.center}>Choisis un procédé dans la liste.</Muted></View>
      )}
      <Input
        label="Intention" value={block.intentionPedagogique} onChangeText={(v) => onPatch({ intentionPedagogique: v })} placeholder="Ce que ce bloc doit produire"
        multiline inputStyle={styles.intention}
      />
    </View>
  );
}

function Schematic({ id }: { id: string }) {
  const c = useTheme().theme.colors;
  const [record, setRecord] = useState<SchematicRecord | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getSchematicById(id).then((r) => { if (!cancelled) { setRecord(r); setFailed(!r); } }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [id]);
  if (record) return <DrillPlayer drill={record.data} />;
  return <View style={[styles.loading, { backgroundColor: c.bg.sunken }]}><Muted>{failed ? 'Schéma introuvable' : 'Chargement du schéma…'}</Muted></View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { gap: 10 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stripe: { width: 4, height: 14, borderRadius: 2 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  order: { flexDirection: 'row', gap: 4 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 10 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 8, padding: 16 },
  center: { textAlign: 'center' },
  loading: { aspectRatio: 16 / 9, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  intention: { minHeight: 64, paddingTop: 10, paddingHorizontal: 10, textAlignVertical: 'top' },
});
