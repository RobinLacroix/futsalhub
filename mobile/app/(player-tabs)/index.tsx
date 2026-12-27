/**
 * Calendrier du joueur — convocations et matchs à venir (P1-7)
 *
 * ## Ce qui change
 *
 * **Le bouton « Voir le diagnostic » disparaît.** Il s'affichait aux joueurs
 * quand la liste était vide et ouvrait une alerte technique : `Joueur: oui`,
 * `Équipes: 0`, `Séances à venir: 0`. C'est un outil de mise au point, pas une
 * information pour un joueur — et il expose la structure interne du compte à
 * quelqu'un qui n'a rien à en faire. Les trois cas de vide ont déjà un message
 * qui dit quoi faire (« demande à ton coach de… »), ce qui est la seule chose
 * utile.
 *
 * **Les boutons de présence passent de 30 à 44 pt** et réutilisent
 * `AttendancePicker`, le catalogue déjà employé côté staff. C'était la
 * cinquième table de statuts du dépôt, avec ses propres couleurs.
 *
 * **La réponse tardive est expliquée avant, pas après.** Le refus « il est
 * trop tard pour répondre » n'arrivait qu'après avoir touché un bouton. La
 * carte le dit d'emblée et grise les boutons.
 *
 * **Le vouvoiement est corrigé.** Deux messages d'état vouvoyaient
 * (« Vous n'êtes dans aucune équipe ») alors que tout le reste de l'espace
 * joueur tutoie. C'est le même joueur dans les deux phrases.
 */

import { useCallback, useState, useEffect, useMemo } from 'react';
import { useRouter } from 'expo-router';
import { View, FlatList, RefreshControl, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme, makeStyles } from '../../contexts/ThemeContext';
import { Text, EmptyState, Button, Sheet, Input } from '../../components/ui';
import { SkeletonList } from '../../components/ui/Skeleton';
import { AttendancePicker } from '../../components/training/AttendancePicker';
import { PlayerEventCard } from '../../components/player/PlayerEventCard';
import {
  getMyCalendarEvents,
  getMyConvocationsStatus,
  setMyTrainingAttendance,
  type MyConvolutionRow,
  type MyUpcomingMatchRow,
} from '../../lib/services/playerConvocations';
import { LATE_DELAY_OPTIONS, type PlayerStatus, type LateDelay } from '../../types';

/**
 * Délai avant la séance au-delà duquel la réponse est refusée côté RPC — différencié par
 * statut ET réglable par équipe (`teams.absence_notice_minutes` / `late_notice_minutes`,
 * coach de l'équipe). Chaque ligne de convocation porte ses propres minutes (équipe de la
 * séance, pas forcément celle du joueur s'il est invité). Le gate d'affichage (`closed`,
 * ci-dessous) utilise le plus court des deux pour garder le picker visible tant qu'AU
 * MOINS un statut reste possible ; la RPC tranche ensuite au cas par cas.
 */

type CalendarItem =
  | { type: 'training'; data: MyConvolutionRow }
  | { type: 'match'; data: MyUpcomingMatchRow };

const itemDate = (i: CalendarItem) =>
  i.type === 'training' ? i.data.training_date : i.data.match_date;

/** "6 h", "1 h 30", "15 min" — pour les libellés de délai, réglés par équipe. */
function formatNotice(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m}`;
}

export default function PlayerConvocationsScreen() {
  const s = useStyles();
  const router = useRouter();
  const { theme } = useTheme();

  const [convocations, setConvocations] = useState<MyConvolutionRow[]>([]);
  const [matches, setMatches] = useState<MyUpcomingMatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emptyHint, setEmptyHint] = useState<'no_player' | 'no_team' | 'no_upcoming' | null>(null);
  const [absenceDraftId, setAbsenceDraftId] = useState<string | null>(null);
  const [absenceReason, setAbsenceReason] = useState('');
  const [lateDraftId, setLateDraftId] = useState<string | null>(null);

  const items = useMemo(
    () =>
      [
        ...convocations.map((c) => ({ type: 'training' as const, data: c })),
        ...matches.map((m) => ({ type: 'match' as const, data: m })),
      ].sort((a, b) => new Date(itemDate(a)).getTime() - new Date(itemDate(b)).getTime()),
    [convocations, matches]
  );

  const load = useCallback(async () => {
    try {
      setError(null);
      setEmptyHint(null);
      const { trainings, matches: matchesData } = await getMyCalendarEvents();
      setConvocations(trainings);
      setMatches(matchesData);
      if (trainings.length === 0 && matchesData.length === 0) {
        try {
          const status = await getMyConvocationsStatus();
          if (status && status.hint !== 'ok') setEmptyHint(status.hint);
        } catch {
          // Diagnostic seulement : son échec ne doit pas masquer la liste vide.
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur au chargement');
      setConvocations([]);
      setMatches([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const handleSetAttendance = useCallback(async (trainingId: string, status: PlayerStatus, reason?: string, lateDelay?: string) => {
    setUpdatingId(trainingId);
    setError(null);
    const result = await setMyTrainingAttendance(trainingId, status, reason, lateDelay);
    setUpdatingId(null);
    if (result.ok) {
      setConvocations((prev) =>
        prev.map((c) => (c.training_id === trainingId ? { ...c, my_status: status } : c))
      );
      return;
    }
    if (result.error === 'too_late') {
      const c = convocations.find((x) => x.training_id === trainingId);
      const minutes = status === 'absent' ? (c?.absence_notice_minutes ?? 360) : (c?.late_notice_minutes ?? 15);
      setError(
        status === 'absent'
          ? `Trop tard pour se déclarer absent : ferme ${formatNotice(minutes)} avant la séance.`
          : `Trop tard pour répondre : ferme ${formatNotice(minutes)} avant la séance.`
      );
    } else if (result.error === 'reason_required') {
      setError('Indique un motif pour te déclarer absent.');
    } else if (result.error === 'late_delay_required') {
      setError('Indique la durée de ton retard pour te déclarer en retard.');
    } else {
      setError(result.error ?? 'Erreur');
    }
  }, [convocations]);

  /** Se déclarer absent exige un motif : on ouvre la feuille au lieu d'appeler direct. */
  const requestAbsence = useCallback((trainingId: string) => {
    setAbsenceReason('');
    setAbsenceDraftId(trainingId);
  }, []);

  /** Se déclarer en retard exige une tranche de durée : on ouvre la feuille au lieu d'appeler direct. */
  const requestLate = useCallback((trainingId: string) => {
    setLateDraftId(trainingId);
  }, []);

  const confirmLate = useCallback((lateDelay: LateDelay) => {
    if (!lateDraftId) return;
    const trainingId = lateDraftId;
    setLateDraftId(null);
    handleSetAttendance(trainingId, 'late', undefined, lateDelay);
  }, [lateDraftId, handleSetAttendance]);

  const confirmAbsence = useCallback(() => {
    const trimmed = absenceReason.trim();
    if (!trimmed || !absenceDraftId) return;
    const trainingId = absenceDraftId;
    setAbsenceDraftId(null);
    handleSetAttendance(trainingId, 'absent', trimmed);
  }, [absenceReason, absenceDraftId, handleSetAttendance]);

  /**
   * Le questionnaire se remplit DANS l'application, onglet « Questionnaires ».
   *
   * Ce bouton ouvrait `feedback_url` dans le navigateur — l'ancien parcours web,
   * antérieur au formulaire natif. Deux conséquences : le joueur sortait de
   * l'app pour une action qu'elle sait faire, et **il perdait la déclaration de
   * douleur**, qui n'existe que dans le formulaire natif (`BodyMap` +
   * `report_pain_by_token`). Le suivi santé dépend de ce geste.
   */
  const openQuestionnaire = useCallback(
    (token: string) => {
      router.push({ pathname: '/(player-tabs)/questionnaires', params: { token } });
    },
    [router]
  );

  if (loading && items.length === 0) {
    return (
      <View style={s.loadingWrap}>
        <SkeletonList rows={3} />
      </View>
    );
  }

  return (
    <View style={s.root}>
      {error && (
        <View style={s.errorBanner} accessibilityRole="alert">
          <Ionicons name="alert-circle" size={16} color={theme.colors.negative.default} />
          <Text variant="caption" color={theme.colors.negative.default} style={s.flex}>
            {error}
          </Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              load();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Réessayer le chargement"
          >
            <Text variant="caption" weight="700" color={theme.colors.negative.default}>
              Réessayer
            </Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={items}
        keyExtractor={(i) =>
          i.type === 'training' ? `t-${i.data.training_id}` : `m-${i.data.match_id}`
        }
        contentContainerStyle={s.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.positive.default}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon={emptyHint === 'no_player' || emptyHint === 'no_team' ? 'link-outline' : 'calendar-outline'}
            title={
              emptyHint === 'no_player'
                ? 'Ton compte n’est pas relié à ta fiche'
                : emptyHint === 'no_team'
                  ? 'Tu n’es dans aucune équipe'
                  : 'Aucune convocation à venir'
            }
            description={
              emptyHint === 'no_player'
                ? 'Demande à ton coach de relier ton compte à ta fiche joueur.'
                : emptyHint === 'no_team'
                  ? 'Demande à ton coach de t’ajouter à une équipe.'
                  : 'Tes séances et tes matchs apparaîtront ici dès que le staff les publie.'
            }
          />
        }
        renderItem={({ item }) =>
          item.type === 'match' ? (
            <PlayerEventCard
              kind="match"
              title={item.data.title || 'Match'}
              date={item.data.match_date}
              competition={item.data.competition}
              opponent={item.data.opponent_team}
              teamName={item.data.team_name}
              location={item.data.location}
              otherTeam={!!item.data.is_other_team}
              convoked={item.data.is_convoked}
            />
          ) : (
            <TrainingItem
              c={item.data}
              updating={updatingId === item.data.training_id}
              onSetAttendance={handleSetAttendance}
              onRequestAbsence={requestAbsence}
              onRequestLate={requestLate}
              onOpenQuestionnaire={openQuestionnaire}
            />
          )
        }
        ItemSeparatorComponent={() => <View style={s.separator} />}
      />

      <Sheet
        visible={!!lateDraftId}
        onClose={() => setLateDraftId(null)}
        title="Durée du retard"
        subtitle="Obligatoire pour te déclarer en retard."
      >
        {LATE_DELAY_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            label={opt.label}
            variant="secondary"
            onPress={() => confirmLate(opt.value)}
            block
          />
        ))}
      </Sheet>

      <Sheet
        visible={!!absenceDraftId}
        onClose={() => setAbsenceDraftId(null)}
        title="Motif de l'absence"
        subtitle="Obligatoire pour te déclarer absent."
      >
        <Input
          label="Motif"
          value={absenceReason}
          onChangeText={setAbsenceReason}
          placeholder="Ex : blessure, contrainte pro, indisponibilité personnelle..."
          multiline
          numberOfLines={3}
          maxLength={300}
          autoFocus
          inputStyle={{ minHeight: 88, textAlignVertical: 'top', paddingTop: theme.space.sm }}
        />
        <Button
          label="Confirmer l'absence"
          onPress={confirmAbsence}
          disabled={!absenceReason.trim()}
          block
        />
      </Sheet>
    </View>
  );
}

function TrainingItem({
  c,
  updating,
  onSetAttendance,
  onRequestAbsence,
  onRequestLate,
  onOpenQuestionnaire,
}: {
  c: MyConvolutionRow;
  updating: boolean;
  onSetAttendance: (id: string, s: PlayerStatus) => void;
  onRequestAbsence: (trainingId: string) => void;
  onRequestLate: (trainingId: string) => void;
  onOpenQuestionnaire: (token: string) => void;
}) {
  const s = useStyles();
  const { theme } = useTheme();

  const other = !!c.is_other_team;
  const answerCutoffMs = Math.min(c.absence_notice_minutes, c.late_notice_minutes) * 60 * 1000;
  const absentCutoffMs = c.absence_notice_minutes * 60 * 1000;
  // Le picker reste ouvert tant qu'AU MOINS un statut reste possible (le plus court des
  // deux délais de CETTE équipe). La RPC tranche ensuite au cas par cas — se déclarer
  // absent ferme au délai absence, le reste (présent/retard/blessé) au délai retard.
  const closed = c.training_date
    ? new Date(c.training_date).getTime() - Date.now() < answerCutoffMs
    : false;
  const absentClosed = c.training_date
    ? new Date(c.training_date).getTime() - Date.now() < absentCutoffMs
    : false;

  return (
    <PlayerEventCard
      kind="training"
      date={c.training_date}
      teamName={c.team_name}
      location={c.location}
      otherTeam={other}
    >
      <View style={s.divider} />

      <View style={s.attendHead}>
        <Text variant="caption" tone="secondary" weight="700">
          Ma présence
        </Text>
        {closed && (
          <Text variant="caption" tone="tertiary">
            Réponses closes
          </Text>
        )}
      </View>

      {closed ? (
        <Text variant="callout" tone="tertiary">
          {c.my_status
            ? `Tu avais répondu : ${statusLabel(c.my_status as PlayerStatus)}.`
            : `Les réponses ferment ${formatNotice(c.late_notice_minutes)} avant la séance (${formatNotice(c.absence_notice_minutes)} pour une absence).`}
        </Text>
      ) : (
        <>
          <AttendancePicker
            value={(c.my_status as PlayerStatus) ?? null}
            onChange={(status) =>
              status === 'absent'
                ? onRequestAbsence(c.training_id)
                : status === 'late'
                  ? onRequestLate(c.training_id)
                  : onSetAttendance(c.training_id, status)
            }
            playerName="Ma présence"
            loading={updating}
            fullLabels
            disabledValues={absentClosed ? ['absent'] : undefined}
          />
          {absentClosed && (
            <Text variant="caption" tone="tertiary">
              Se déclarer absent ferme {formatNotice(c.absence_notice_minutes)} avant la séance.
            </Text>
          )}
        </>
      )}

      {c.feedback_token && !other && (
        <>
          <View style={s.divider} />
          <Button
            label="Remplir le questionnaire"
            onPress={() => onOpenQuestionnaire(c.feedback_token!)}
            variant="secondary"
            icon="document-text-outline"
            block
          />
        </>
      )}
      <View style={{ height: theme.space.xs }} />
    </PlayerEventCard>
  );
}

const statusLabel = (s: PlayerStatus) =>
  s === 'present' ? 'présent' : s === 'absent' ? 'absent' : s === 'late' ? 'en retard' : 'blessé';

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: t.colors.bg.canvas },
  loadingWrap: { flex: 1, padding: t.space.lg, backgroundColor: t.colors.bg.canvas },
  list: { padding: t.space.lg, paddingBottom: t.space.huge },
  separator: { height: t.space.md },
  divider: { height: 1, backgroundColor: t.colors.border.subtle },
  attendHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    paddingHorizontal: t.space.lg,
    paddingVertical: t.space.md,
    backgroundColor: t.colors.negative.subtle,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.negative.default,
  },
}));
