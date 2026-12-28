/**
 * Bloc « Formation du club » de l'onglet Équipe — miroir de
 * mobile/components/analytics/ClubTrainingSection.tsx.
 * Affiché pour les équipes Senior uniquement (condition portée par le parent).
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import type { Match, MatchEvent } from '@/types';
import { CLUB_TRAINED_HINT, summarizeClubTraining } from '@/lib/clubTraining';
import {
  getClubTrainingRoster,
  saveClubTrained,
  type ClubTrainingRosterRow,
} from '@/lib/services/clubTrainingService';
import { useTheme } from '../../contexts/ThemeContext';
import { useClubTraining } from '../../hooks/useClubTraining';
import { parseMatchPlayers } from './aggregate';
import { Button, Card, EmptyState, Sheet, Stat, Text } from './ui';

const TARGET_CHOICES = Array.from({ length: 14 }, (_, i) => i + 1);
const BAR_AREA = 120;

export function ClubTrainingSection({
  teamId, canEdit, matches, eventsByMatch, sheetPlayerIds,
}: {
  teamId: string;
  canEdit: boolean;
  /** Matchs retenus par les filtres. */
  matches: Match[];
  eventsByMatch: Record<string, MatchEvent[]>;
  /** Joueurs passés par une feuille de la saison, filtres ignorés. */
  sheetPlayerIds: string[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { trainedIds, target, status, reload, saveTarget } = useClubTraining(teamId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(
    () => summarizeClubTraining({ matches, eventsByMatch, trainedIds, target }),
    [matches, eventsByMatch, trainedIds, target]
  );

  if (status === 'idle' || status === 'loading') return null;
  if (status === 'error') {
    return (
      <EmptyState icon={GraduationCap} title="Suivi de la formation indisponible" compact
        action={{ label: 'Réessayer', onPress: reload }} />
    );
  }

  const changeTarget = async (value: string) => {
    setSaving(true);
    setError(null);
    try {
      await saveTarget(value ? Number(value) : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d'enregistrer l'objectif.");
    } finally {
      setSaving(false);
    }
  };

  const { points } = summary;
  const played = points.length;
  const max = Math.max(1, target ?? 0, ...points.map((p) => p.trained));

  return (
    <div style={{ paddingLeft: theme.space.lg, paddingRight: theme.space.lg }}>
      <Card style={{ display: 'flex', flexDirection: 'column', gap: theme.space.lg }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.md }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: theme.space.sm }}>
            <Text variant="callout" tone="secondary">Objectif par match</Text>
            <select
              className="fm-select"
              style={{ width: 'auto' }}
              value={target ?? ''}
              disabled={!canEdit || saving}
              onChange={(e) => void changeTarget(e.target.value)}
            >
              <option value="">Aucun</option>
              {TARGET_CHOICES.map((n) => <option key={n} value={n}>au moins {n}</option>)}
            </select>
          </label>
          {canEdit && (
            <Button label="Choisir les joueurs formés au club" icon={GraduationCap} variant="secondary" size="sm"
              onPress={() => setPickerOpen(true)} style={{ alignSelf: 'center' }} />
          )}
        </div>
        {error && <Text variant="callout" tone="negative">{error}</Text>}

        {trainedIds.size === 0 ? (
          <EmptyState icon={GraduationCap} title="Aucun joueur coché"
            description="Cochez les joueurs formés au club, y compris ceux qui sont partis, pour lire les matchs déjà joués." compact />
        ) : played === 0 ? (
          <EmptyState icon={GraduationCap} title="Aucune feuille de match"
            description="Les chiffres apparaîtront dès qu'un match joué aura ses joueurs convoqués." compact />
        ) : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: theme.space.xl }}>
              <Stat size="compact" value={summary.average!.toFixed(1).replace('.', ',')} label="Formés au club par match, en moyenne" />
              {summary.matchesAtTarget !== null && (
                <Stat size="compact" value={`${summary.matchesAtTarget} / ${played}`} label={`Matchs avec au moins ${target}`} />
              )}
              {summary.timeShare !== null && (
                <Stat size="compact" value={`${Math.round(summary.timeShare * 100)} %`}
                  label={`Du temps de jeu (${summary.timedMatches} match${summary.timedMatches > 1 ? 's' : ''} suivi${summary.timedMatches > 1 ? 's' : ''} en direct)`} />
              )}
            </div>

            <div style={{ overflowX: 'auto' }}>
              <div role="list" aria-label="Joueurs formés au club, match par match"
                style={{ position: 'relative', display: 'flex', gap: theme.space.xs, minWidth: 'min-content' }}>
                {points.map((p) => (
                  <div key={p.matchId} role="listitem" title={`${p.title} : ${p.trained} sur ${p.total}`}
                    aria-label={`${p.title}, ${p.label} : ${p.trained} formés au club sur ${p.total}`}
                    style={{ flex: 1, minWidth: 34, maxWidth: 56, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ height: BAR_AREA + 20, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                      <Text variant="caption" numeric weight={700}>{p.trained}</Text>
                      <div style={{
                        width: '70%', height: (p.trained / max) * BAR_AREA, borderRadius: '4px 4px 0 0',
                        backgroundColor: !target || p.trained >= target ? c.accent.default : c.neutralData,
                      }} />
                    </div>
                    <Text variant="caption" tone="tertiary" numeric>{p.label}</Text>
                  </div>
                ))}
                {target && (
                  <div aria-hidden style={{
                    position: 'absolute', left: 0, right: 0, top: 20 + BAR_AREA - (target / max) * BAR_AREA,
                    borderTop: `2px dashed ${c.text.secondary}`, pointerEvents: 'none',
                  }} />
                )}
              </div>
            </div>
            {target && <Text variant="caption" tone="tertiary">Ligne pointillée : objectif de {target}. En gris, les matchs sous l&apos;objectif.</Text>}
          </>
        )}
      </Card>

      {pickerOpen && (
        <ClubTrainedPicker
          teamId={teamId}
          sheetPlayerIds={sheetPlayerIds}
          onClose={() => setPickerOpen(false)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

function ClubTrainedPicker({ teamId, sheetPlayerIds, onClose, onSaved }: {
  teamId: string; sheetPlayerIds: string[]; onClose: () => void; onSaved: () => void;
}) {
  const { theme } = useTheme();
  const [rows, setRows] = useState<ClubTrainingRosterRow[] | null>(null);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getClubTrainingRoster(teamId, sheetPlayerIds)
      .then((r) => active && setRows(r))
      .catch(() => active && setError("Impossible de charger l'effectif."));
    return () => { active = false; };
    // Liste figée à l'ouverture : un rafraîchissement ne doit pas effacer la saisie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isChecked = (r: ClubTrainingRosterRow) => changes[r.id] ?? r.club_trained;
  const toggle = (r: ClubTrainingRosterRow) =>
    setChanges((prev) => {
      const next = { ...prev };
      if (r.id in next) delete next[r.id];
      else next[r.id] = !r.club_trained;
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const refused = await saveClubTrained(changes);
      onSaved();
      if (refused === 0) return onClose();
      setChanges({});
      setRows(await getClubTrainingRoster(teamId, sheetPlayerIds));
      setError(`${refused} joueur(s) non modifié(s) : ils dépendent d'une autre équipe.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d'enregistrer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title="Formés au club" subtitle={CLUB_TRAINED_HINT}>
      {error && <Text variant="callout" tone="negative">{error}</Text>}
      {!rows && !error && <Text variant="callout" tone="tertiary">Chargement…</Text>}
      {rows && (
        <>
          <Text variant="callout" tone="secondary">
            {rows.filter(isChecked).length} coché(s) sur {rows.length}
          </Text>
          <div style={{ maxHeight: '50vh', overflowY: 'auto', paddingRight: theme.space.sm, display: 'flex', flexDirection: 'column' }}>
            {rows.map((r) => (
              <label key={r.id} style={{
                display: 'flex', alignItems: 'center', gap: theme.space.md, minHeight: 44, flexShrink: 0, cursor: 'pointer',
                borderBottom: `1px solid ${theme.colors.border.subtle}`,
              }}>
                <input type="checkbox" checked={isChecked(r)} onChange={() => toggle(r)} style={{ width: 18, height: 18 }} />
                <Text variant="body" style={{ flex: 1 }}>{r.first_name} {r.last_name}</Text>
                {r.status === 'left' && <Text variant="caption" tone="tertiary">Parti</Text>}
              </label>
            ))}
          </div>
          <Button label={saving ? 'Enregistrement…' : 'Enregistrer'} onPress={() => void save()}
            disabled={saving || Object.keys(changes).length === 0} block />
        </>
      )}
    </Sheet>
  );
}
