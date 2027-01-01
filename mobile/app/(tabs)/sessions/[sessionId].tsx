/**
 * Création d'une séance sur un écran. Tablette en paysage : procédés, déroulé, bloc choisi.
 * Tablette en portrait : déroulé et bloc choisi. Téléphone : le déroulé, chaque bloc s'ouvre dans un panneau.
 * Jumeau web : `app/webapp/library/sessions/[sessionId]/page.tsx`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../../contexts/ThemeContext';
import { useActiveTeam } from '../../../contexts/ActiveTeamContext';
import { useIsTablet } from '../../../hooks/useIsTablet';
import { useSessionEditor, type EditorParams, type SessionEditor } from '../../../hooks/useSessionEditor';
import { haptics } from '../../../lib/design/haptics';
import { DEFAULT_SLOT, isBlockEmpty, isTrainingOver, plannedLoad, recordableDuration, sessionMinutes } from '../../../lib/sessionPlan';
import { exportSessionPdf } from '../../../lib/sessionSheet/exportSessionPdf';
import type { ModeleFiche } from '../../../lib/sessionSheet/sessionSheetHtml';
import type { SessionBlock, TrainingSessionRecord } from '../../../lib/services/sessionsService';
import type { TrainingProcedureRecord } from '../../../lib/services/trainingProceduresService';
import { blockMeta, newBlock } from '../../../lib/tactics/sessionBlocks';
import { BAND_MUTED, Block, Muted, useBandColors, useLayoutSize, type LayoutSize } from '../../../components/dashboard/bricks';
import { BlockLane } from '../../../components/sessions/BlockLane';
import { BlockPanel } from '../../../components/sessions/BlockPanel';
import { InfoSheet } from '../../../components/sessions/InfoSheet';
import { PlanSheet } from '../../../components/sessions/PlanSheet';
import { ProcedureShelf } from '../../../components/sessions/ProcedureShelf';
import { Notice, TextLink, plural, thousands } from '../../../components/sessions/sessionUi';
import { AddBlockSheet } from '../../../components/tactics/AddBlockSheet';
import { ExportPdfSheet } from '../../../components/tactics/ExportPdfSheet';
import { Button, EmptyState, HeaderBackButton, IconButton, Screen, Sheet, Text } from '../../../components/ui';

/** L'écran reste monté dans les onglets : une nouvelle ouverture repart de zéro. */
export default function SessionEditorRoute() {
  const params = useLocalSearchParams<EditorParams & { ouverture?: string } & Record<string, string>>();
  return <SessionEditorScreen key={`${params.sessionId}|${params.entrainement ?? ''}|${params.ouverture ?? ''}`} params={params} />;
}

type OpenSheet = 'plan' | 'infos' | 'add' | 'export' | 'models' | 'block' | 'shelf' | null;

function SessionEditorScreen({ params }: { params: EditorParams }) {
  const navigation = useNavigation();
  const router = useRouter();
  const { theme } = useTheme();
  const c = theme.colors;
  const isTablet = useIsTablet();
  const { activeTeam, teams, writableTeamIds } = useActiveTeam();
  const { size, onLayout } = useLayoutSize();
  const editor = useSessionEditor(params);
  const { draft, setBlocks, procedureById, training, newTraining } = editor;
  const { blocks, meta } = draft;
  const [chosen, setChosen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [exporting, setExporting] = useState(false);
  // L'écran reste monté : une feuille ouverte recouvrirait la page suivante.
  useFocusEffect(useCallback(() => () => setSheet(null), []));

  useEffect(() => {
    navigation.setOptions({ title: 'Séance', headerLeft: () => <HeaderBackButton onPress={() => router.back()} /> });
  }, [navigation, router]);

  const block = blocks.find((b) => b.id === chosen) ?? blocks.find(isBlockEmpty) ?? blocks[0] ?? null;
  const index = block ? blocks.indexOf(block) : -1;
  const procedure = block?.procedureId ? procedureById.get(block.procedureId) ?? null : null;
  const patchBlock = (patch: Partial<SessionBlock>) => {
    if (!block) return;
    setChosen(block.id);
    setBlocks((list) => list.map((b) => (b.id === block.id ? { ...b, ...patch } : b)));
  };
  const move = (dir: -1 | 1) => {
    if (!block) return;
    setChosen(block.id);
    setBlocks((list) => {
      const i = list.findIndex((b) => b.id === block.id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const remove = () => {
    if (!block) return;
    setBlocks((list) => list.filter((b) => b.id !== block.id));
    setChosen(null);
    setSheet(null);
  };
  const openProcedure = useCallback((p: TrainingProcedureRecord) => { setSheet(null); router.push(`/(tabs)/library/procedure/${p.id}` as never); }, [router]);

  const writableTeams = useMemo(() => teams.filter((t) => writableTeamIds.includes(t.id)), [teams, writableTeamIds]);
  const teamId = training?.team_id ?? newTraining?.teamId;
  const pastUses = editor.attached.filter((t) => t.id !== training?.id && isTrainingOver(t)).length;
  const templates = useMemo(
    () => editor.sessions.filter((s) => !s.meta.figee && s.blocks.length > 0).sort((a, b) => Number(!!b.meta.modele) - Number(!!a.meta.modele)),
    [editor.sessions],
  );
  const pickTemplate = (s: TrainingSessionRecord) => {
    const apply = () => { editor.applyTemplate(s); setChosen(null); setSheet(null); };
    if (!blocks.some((b) => b.procedureId)) { apply(); return; }
    Alert.alert('Remplacer le déroulé ?', `Le déroulé actuel laisse la place à celui de « ${s.name || 'Sans titre'} ».`, [{ text: 'Annuler', style: 'cancel' }, { text: 'Remplacer', onPress: apply }]);
  };

  const save = async () => { if (await editor.save()) haptics.success(); else haptics.error(); };
  // Exporte ce qui est à l'écran, même non enregistré.
  const exportPdf = async (modele: ModeleFiche) => {
    if (!editor.clubId) return;
    setExporting(true);
    try {
      // iOS n'ouvre pas le partage tant que la feuille du choix n'est pas refermée.
      await new Promise((r) => setTimeout(r, 450));
      await exportSessionPdf({
        clubId: editor.clubId, name: draft.name, meta: { ...meta, dureeTotaleMin: sessionMinutes(blocks) }, blocks, procedureById,
        team: teamId ? editor.teamNameById.get(teamId) ?? null : null,
        date: training?.date ?? newTraining?.date.toISOString() ?? null,
      }, modele);
    } catch (e) {
      Alert.alert('Export impossible', e instanceof Error ? e.message : 'Échec de l’export PDF');
    } finally {
      setExporting(false);
    }
  };

  if (editor.loading || editor.loadError) {
    return (
      <Screen scroll={false}>
        {editor.loadError
          ? <EmptyState icon="cloud-offline-outline" title="Séance indisponible" description={editor.loadError} action={{ label: 'Retour', onPress: () => router.back() }} tone="negative" />
          : <View style={styles.center}><ActivityIndicator color={c.accent.default} /></View>}
      </Screen>
    );
  }

  const shelf = (inPage: boolean) => (
    <ProcedureShelf
      procedures={editor.procedures} blockType={block?.type ?? null} selectedId={block?.procedureId ?? null} theme={draft.theme} lastUse={editor.lastUse}
      renderList={inPage ? (list) => <ScrollView style={styles.fill} keyboardShouldPersistTaps="handled">{list}</ScrollView> : undefined}
      onPick={(id) => { patchBlock({ procedureId: id }); if (size === 'phone') setSheet('block'); }}
      onDetails={openProcedure}
    />
  );
  const panel = block && (
    <BlockPanel
      block={block} index={index} total={blocks.length} procedure={procedure} showTitle={size !== 'phone'}
      onPatch={patchBlock} onMove={move} onRemove={remove} onDetails={openProcedure} onChoose={size === 'phone' ? () => setSheet('shelf') : undefined}
    />
  );
  const lane = (
    <Block style={[styles.pane, size !== 'phone' && styles.lanePane]}>
      <View style={styles.head}>
        <Text variant="callout" weight="700" accessibilityRole="header">Déroulé</Text>
        {!editor.recordId && templates.length > 0 && <TextLink label="Partir d'un modèle" onPress={() => setSheet('models')} />}
      </View>
      <BlockLane
        blocks={blocks} procedureById={procedureById} selectedId={size === 'phone' ? null : block?.id ?? null}
        onSelect={(id) => { haptics.select(); setChosen(id); if (size === 'phone') setSheet('block'); }} onAdd={() => setSheet('add')}
      />
    </Block>
  );
  const date = training?.date ?? newTraining?.date;
  const canSave = writableTeams.length > 0 && (editor.changed || editor.unlinked || !editor.recordId);
  const status = editor.saving ? 'Enregistrement…' : writableTeams.length === 0 ? 'Lecture seule' : editor.changed ? 'Brouillon gardé sur cet appareil' : editor.unlinked ? 'Date à enregistrer' : editor.recordId ? 'Enregistré' : 'Nouvelle séance';

  return (
    <View style={[styles.root, { backgroundColor: c.bg.canvas }]} onLayout={onLayout}>
      {size && (
        <View style={[styles.page, { paddingHorizontal: size === 'phone' ? 12 : theme.space.lg }]}>
          <EditorBand
            editor={editor} size={size} onBack={isTablet ? () => router.back() : undefined}
            when={date ? `${new Date(date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}${size === 'phone' ? '' : `, ${editor.teamNameById.get(teamId ?? '') ?? ''}`}` : 'Choisir la date'}
            onPlan={() => setSheet('plan')} onInfos={() => setSheet('infos')}
          />
          {editor.error && <Notice tone="negative"><Text variant="callout" tone="negative" accessibilityRole="alert">{editor.error}</Text></Notice>}
          {editor.recovered && (
            <Notice tone="warning">
              <Text variant="callout">Un brouillon non enregistré existe sur cet appareil.</Text>
              <TextLink label="Reprendre" onPress={() => { editor.resume(); setChosen(null); }} />
              <TextLink label="Supprimer" onPress={editor.discard} />
            </Notice>
          )}
          {editor.changed && pastUses > 0 && <Notice tone="accent"><Text variant="caption">Déjà utilisée {pastUses} fois : les entraînements passés gardent leur version.</Text></Notice>}

          {size === 'phone' ? lane : (
            <View style={styles.columns}>
              {size === 'wide' && (
                <Block style={[styles.pane, styles.shelfPane]}>
                  <Text variant="callout" weight="700" accessibilityRole="header">Procédés</Text>
                  {shelf(true)}
                </Block>
              )}
              {lane}
              <Block style={[styles.pane, styles.blockPane]}>
                <ScrollView style={styles.fill} contentContainerStyle={styles.blockContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
                  {panel || <Muted>Ajoute un bloc pour le régler.</Muted>}
                  {size === 'medium' && block && <Text variant="callout" weight="700" accessibilityRole="header">Procédés</Text>}
                  {size === 'medium' && block && shelf(false)}
                </ScrollView>
              </Block>
            </View>
          )}

          <Block style={size === 'wide' ? styles.footerWide : undefined}>
            <View style={size === 'wide' && styles.flex}><Checks editor={editor} /></View>
            <View style={[styles.actions, size === 'wide' && styles.flex]}>
              <Muted style={styles.status} numberOfLines={2}>{status}</Muted>
              <IconButton icon="document-text-outline" label="Exporter en PDF" variant="surface" size="lg" disabled={exporting || blocks.length === 0} onPress={() => setSheet('export')} />
              <Button label="Enregistrer" onPress={() => void save()} loading={editor.saving} disabled={!canSave} />
            </View>
          </Block>
        </View>
      )}

      {/* Une seule feuille pour le bloc et ses procédés : iOS n'enchaîne pas bien deux modales. */}
      <Sheet
        visible={!!block && (sheet === 'block' || sheet === 'shelf')} maxHeight="90%"
        onClose={() => setSheet(null)}
        title={block ? blockMeta(block.type).label : undefined} subtitle={sheet === 'shelf' ? 'Choisir un procédé' : undefined}
      >
        {sheet === 'shelf' ? shelf(false) : panel}
      </Sheet>
      <Sheet visible={sheet === 'models'} onClose={() => setSheet(null)} title="Partir d'un modèle">
        {templates.map((s) => (
          <Pressable key={s.id} onPress={() => pickTemplate(s)} accessibilityRole="button" style={({ pressed }) => [styles.template, { borderColor: c.border.subtle, backgroundColor: pressed ? c.bg.sunken : c.bg.surface }]}>
            {s.meta.modele && <Ionicons name="star" size={14} color={c.accent.default} />}
            <Text variant="callout" weight="600" numberOfLines={1} style={styles.flex}>{s.name || 'Sans titre'}</Text>
            <Muted>{sessionMinutes(s.blocks)} min</Muted>
          </Pressable>
        ))}
      </Sheet>
      <PlanSheet visible={sheet === 'plan'} editor={editor} teams={writableTeams} defaultTeamId={activeTeam?.id ?? ''} onClose={() => setSheet(null)} />
      <InfoSheet visible={sheet === 'infos'} editor={editor} onClose={() => setSheet(null)} />
      <AddBlockSheet visible={sheet === 'add'} onClose={() => setSheet(null)} onAdd={(type) => { const added = newBlock(type); setBlocks((list) => [...list, added]); setChosen(added.id); }} />
      <ExportPdfSheet visible={sheet === 'export'} onClose={() => setSheet(null)} onExport={exportPdf} />
    </View>
  );
}

/** Nom, objectif, puis date, thème et intensité : chacun s'ouvre pour être changé. */
function EditorBand({ editor, size, when, onBack, onPlan, onInfos }: { editor: SessionEditor; size: LayoutSize; when: string; onBack?: () => void; onPlan: () => void; onInfos: () => void }) {
  const bp = useBandColors();
  const { draft: { name, meta, theme }, setName } = editor;
  const rpe = meta.rpeMin || meta.rpeMax ? `Intensité ${[...new Set([meta.rpeMin, meta.rpeMax].filter(Boolean))].join(' à ')}` : 'Intensité';
  const pill = (label: string, icon: keyof typeof Ionicons.glyphMap | null, onPress: () => void, hint: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${hint} : ${label}`} hitSlop={{ top: 5, bottom: 5 }} style={({ pressed }) => [styles.pill, { backgroundColor: bp.onBrandFill, borderColor: bp.onBrandBorder, opacity: pressed ? 0.6 : 1 }]}>
      {icon && <Ionicons name={icon} size={13} color={bp.onBrand} />}
      <Text variant="callout" weight="600" color={bp.onBrand} numberOfLines={1} style={styles.shrink}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.band, size === 'wide' && styles.bandWide, { backgroundColor: bp.brand }]}>
      <View style={[styles.bandTitle, size === 'wide' && styles.flex]}>
        {onBack && (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Retour" hitSlop={8} style={styles.back}><Ionicons name="chevron-back" size={22} color={bp.onBrand} /></Pressable>
        )}
        <View style={styles.flex}>
          <TextInput value={name} onChangeText={setName} placeholder="Nom de la séance" placeholderTextColor={BAND_MUTED} accessibilityLabel="Nom de la séance" returnKeyType="done" style={[styles.name, { color: bp.onBrand }]} />
          <Pressable onPress={onInfos} accessibilityRole="button" accessibilityLabel={`Objectif : ${meta.objectif || 'à préciser'}`} hitSlop={6}>
            <Text variant="callout" color={BAND_MUTED} numberOfLines={1}>{meta.objectif || 'Ajouter un objectif'}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.pills}>
        {pill(when, 'calendar-outline', onPlan, 'Date et équipe')}
        {pill(theme ?? 'Thème', null, onInfos, 'Thème')}
        {pill(rpe, null, onInfos, 'Intensité visée')}
      </View>
    </View>
  );
}

/** Ce qui cloche avant d'aller au gymnase : temps, charge, effectif, blocs à remplir. */
function Checks({ editor }: { editor: SessionEditor }) {
  const { draft: { blocks, meta }, procedureById, group } = editor;
  const minutes = sessionMinutes(blocks);
  const slot = meta.creneauMin ?? DEFAULT_SLOT;
  const load = plannedLoad(minutes, meta.rpeMin, meta.rpeMax);
  const needed = Math.max(0, ...blocks.map((b) => procedureById.get(b.procedureId ?? '')?.min_players ?? 0));
  const empty = blocks.filter(isBlockEmpty).length;
  const outside = recordableDuration(minutes) === null;
  const checks: { value: string; label: string; note?: string; warn?: boolean }[] = [
    { value: `${minutes} / ${slot}`, label: minutes > slot ? `${minutes - slot} min de trop` : outside ? 'hors 45 à 150' : minutes < slot ? `${slot - minutes} min libres` : 'minutes', warn: minutes > slot || outside },
    { value: load === null ? '–' : thousands(load), label: 'charge prévue' },
    { value: group ? String(group.count) : '–', label: group && needed > group.count ? `${needed} requis` : 'joueurs aptes', warn: !!group && needed > group.count },
    { value: empty > 0 ? String(empty) : 'Complet', label: empty > 0 ? `${empty > 1 ? 'blocs' : 'bloc'} à remplir` : plural(blocks.length, 'bloc'), warn: empty > 0 },
  ];
  return (
    <View style={styles.checks}>
      {checks.map((k) => (
        <View key={k.label} accessible accessibilityLabel={`${k.value}, ${k.label}`}>
          <Text variant="headline" numeric tone={k.warn ? 'warning' : 'primary'}>{k.value}</Text>
          <Muted>{k.label}</Muted>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { flex: 1, gap: 8, paddingTop: 4, paddingBottom: 10 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 8 },
  pane: { flex: 1, minHeight: 0, gap: 8 },
  shelfPane: { flex: 1 },
  lanePane: { flex: 1.15 },
  blockPane: { flex: 1.15 },
  blockContent: { gap: 12 },
  head: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },

  band: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  bandWide: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  bandTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 30, height: 44, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 19, fontWeight: '800', paddingVertical: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { minHeight: 34, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 8, paddingHorizontal: 9 },

  checks: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  footerWide: { flexDirection: 'row', alignItems: 'center', gap: 28 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { flex: 1 },
  template: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
});
