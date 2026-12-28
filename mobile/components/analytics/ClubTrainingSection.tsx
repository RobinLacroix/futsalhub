/**
 * Bloc « Formation du club » de l'onglet Équipe — miroir de
 * app/webapp/manager/analytics/ClubTrainingSection.tsx (web).
 * Affiché pour les équipes Senior uniquement (condition portée par le parent).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { useClubTraining } from '../../hooks/useClubTraining';
import { haptics } from '../../lib/design/haptics';
import { CLUB_TRAINED_HINT, summarizeClubTraining } from '../../lib/clubTraining';
import {
  getClubTrainingRoster,
  saveClubTrained,
  type ClubTrainingRosterRow,
} from '../../lib/services/clubTraining';
import type { Match, MatchEvent } from '../../types';
import { Stepper } from '../match/Stepper';
import { Button, Card, EmptyState, Sheet, Stat, Text } from '../ui';

const TARGET_MAX = 14;
const BAR_AREA = 110;
const VALUE_HEIGHT = 20;

export interface ClubTrainingSectionProps {
  teamId: string;
  canEdit: boolean;
  /** Matchs retenus par les filtres. */
  matches: Match[];
  eventsByMatch: Record<string, MatchEvent[]>;
  /** Joueurs passés par une feuille de la saison, filtres ignorés. */
  sheetPlayerIds: string[];
}

export function ClubTrainingSection({
  teamId,
  canEdit,
  matches,
  eventsByMatch,
  sheetPlayerIds,
}: ClubTrainingSectionProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { trainedIds, target, status, reload, saveTarget } = useClubTraining(teamId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);

  const summary = useMemo(
    () => summarizeClubTraining({ matches, eventsByMatch, trainedIds, target }),
    [matches, eventsByMatch, trainedIds, target]
  );

  if (status === 'idle' || status === 'loading') return null;
  if (status === 'error') {
    return (
      <EmptyState
        icon="school-outline"
        title="Suivi de la formation indisponible"
        action={{ label: 'Réessayer', onPress: reload }}
        compact
      />
    );
  }

  const changeTarget = async (delta: number) => {
    if (savingTarget) return;
    const next = Math.min(TARGET_MAX, Math.max(0, (target ?? 0) + delta));
    setSavingTarget(true);
    try {
      await saveTarget(next === 0 ? null : next);
    } catch (e) {
      haptics.error();
      Alert.alert('Erreur', e instanceof Error ? e.message : "Impossible d'enregistrer l'objectif.");
    } finally {
      setSavingTarget(false);
    }
  };

  const { points } = summary;
  const played = points.length;
  const max = Math.max(1, target ?? 0, ...points.map((p) => p.trained));

  return (
    <View style={{ paddingHorizontal: theme.space.lg }}>
      <Card style={{ gap: theme.space.lg }}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text variant="callout" weight="600">
              Objectif par match
            </Text>
            <Text variant="caption" tone="tertiary">
              {target ? `Au moins ${target} formé${target > 1 ? 's' : ''} au club` : 'Aucun objectif'}
            </Text>
          </View>
          {canEdit && (
            <Stepper
              value={target ?? 0}
              onChange={(d) => void changeTarget(d)}
              label="objectif de joueurs formés au club"
              max={TARGET_MAX}
            />
          )}
        </View>

        {trainedIds.size === 0 ? (
          <EmptyState
            icon="school-outline"
            title="Aucun joueur coché"
            description="Cochez les joueurs formés au club, y compris ceux qui sont partis, pour lire les matchs déjà joués."
            compact
          />
        ) : played === 0 ? (
          <EmptyState
            icon="school-outline"
            title="Aucune feuille de match"
            description="Les chiffres apparaîtront dès qu'un match joué aura ses joueurs convoqués."
            compact
          />
        ) : (
          <>
            <View style={[styles.stats, { gap: theme.space.lg }]}>
              <Stat
                size="compact"
                value={summary.average!.toFixed(1).replace('.', ',')}
                label="Par match, en moyenne"
                style={styles.stat}
              />
              {summary.matchesAtTarget !== null && (
                <Stat
                  size="compact"
                  value={`${summary.matchesAtTarget} / ${played}`}
                  label={`Matchs avec au moins ${target}`}
                  style={styles.stat}
                />
              )}
              {summary.timeShare !== null && (
                <Stat
                  size="compact"
                  value={`${Math.round(summary.timeShare * 100)} %`}
                  label={`Du temps de jeu (${summary.timedMatches} match${summary.timedMatches > 1 ? 's' : ''} suivi${summary.timedMatches > 1 ? 's' : ''})`}
                  style={styles.stat}
                />
              )}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={[styles.chart, { gap: theme.space.xs }]}>
                {points.map((p) => (
                  <View
                    key={p.matchId}
                    accessible
                    accessibilityLabel={`${p.title}, ${p.label} : ${p.trained} formés au club sur ${p.total}`}
                    style={styles.column}
                  >
                    <View style={styles.barZone}>
                      <Text variant="caption" weight="700" numeric style={styles.value}>
                        {p.trained}
                      </Text>
                      <View
                        style={[
                          styles.bar,
                          {
                            height: (p.trained / max) * BAR_AREA,
                            backgroundColor:
                              !target || p.trained >= target ? c.accent.default : c.neutralData,
                          },
                        ]}
                      />
                    </View>
                    <Text variant="caption" tone="tertiary" numeric numberOfLines={1}>
                      {p.label}
                    </Text>
                  </View>
                ))}
                {target ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.targetLine,
                      {
                        top: VALUE_HEIGHT + BAR_AREA - (target / max) * BAR_AREA,
                        backgroundColor: c.text.secondary,
                      },
                    ]}
                  />
                ) : null}
              </View>
            </ScrollView>
            {target ? (
              <Text variant="caption" tone="tertiary">
                Trait horizontal : objectif de {target}. En gris, les matchs sous l&apos;objectif.
              </Text>
            ) : null}
          </>
        )}

        {canEdit && (
          <Button
            label="Choisir les joueurs"
            icon="school-outline"
            variant="secondary"
            size="sm"
            onPress={() => setPickerOpen(true)}
          />
        )}
      </Card>

      <Sheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Formés au club"
        subtitle={CLUB_TRAINED_HINT}
        maxHeight="88%"
      >
        {pickerOpen && (
          <ClubTrainedPicker
            teamId={teamId}
            sheetPlayerIds={sheetPlayerIds}
            onClose={() => setPickerOpen(false)}
            onSaved={reload}
          />
        )}
      </Sheet>
    </View>
  );
}

function ClubTrainedPicker({
  teamId,
  sheetPlayerIds,
  onClose,
  onSaved,
}: {
  teamId: string;
  sheetPlayerIds: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [rows, setRows] = useState<ClubTrainingRosterRow[] | null>(null);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getClubTrainingRoster(teamId, sheetPlayerIds)
      .then((r) => active && setRows(r))
      .catch(() => active && setError("Impossible de charger l'effectif."));
    return () => {
      active = false;
    };
    // Liste figée à l'ouverture : un rafraîchissement ne doit pas effacer la saisie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isChecked = (r: ClubTrainingRosterRow) => changes[r.id] ?? r.club_trained;
  const toggle = (r: ClubTrainingRosterRow) => {
    haptics.select();
    setChanges((prev) => {
      const next = { ...prev };
      if (r.id in next) delete next[r.id];
      else next[r.id] = !r.club_trained;
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const refused = await saveClubTrained(changes);
      onSaved();
      if (refused === 0) {
        haptics.success();
        onClose();
        return;
      }
      setChanges({});
      setRows(await getClubTrainingRoster(teamId, sheetPlayerIds));
      setError(`${refused} joueur(s) non modifié(s) : ils dépendent d'une autre équipe.`);
    } catch (e) {
      haptics.error();
      setError(e instanceof Error ? e.message : "Impossible d'enregistrer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: theme.space.md }}>
      {error && (
        <Text variant="callout" tone="negative">
          {error}
        </Text>
      )}
      {!rows && !error && (
        <Text variant="callout" tone="tertiary">
          Chargement…
        </Text>
      )}
      {rows && (
        <>
          <Text variant="callout" tone="secondary">
            {rows.filter(isChecked).length} coché(s) sur {rows.length}
          </Text>
          <View>
            {rows.map((r) => {
              const checked = isChecked(r);
              return (
                <Pressable
                  key={r.id}
                  onPress={() => toggle(r)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`${r.first_name} ${r.last_name}${r.status === 'left' ? ', parti' : ''}`}
                  style={[styles.pickRow, { gap: theme.space.md, borderBottomColor: c.border.subtle }]}
                >
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={checked ? c.accent.default : c.text.tertiary}
                  />
                  <Text variant="body" numberOfLines={1} style={styles.flex}>
                    {r.first_name} {r.last_name}
                  </Text>
                  {r.status === 'left' && (
                    <Text variant="caption" tone="tertiary">
                      Parti
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          <Button
            label={saving ? 'Enregistrement…' : 'Enregistrer'}
            onPress={() => void save()}
            loading={saving}
            disabled={saving || Object.keys(changes).length === 0}
            block
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stats: { flexDirection: 'row' },
  stat: { flex: 1 },
  chart: { flexDirection: 'row' },
  column: { width: 36, alignItems: 'center' },
  barZone: { height: BAR_AREA + VALUE_HEIGHT, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  value: { height: VALUE_HEIGHT },
  bar: { width: '70%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  targetLine: { position: 'absolute', left: 0, right: 0, height: 2, opacity: 0.7 },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
