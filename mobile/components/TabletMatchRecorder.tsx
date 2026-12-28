/**
 * Match recorder — tablette (P1-3)
 *
 * 1 984 lignes et 163 couleurs en dur ramenées à un assemblage du noyau
 * `components/recorder/`, partagé avec le téléphone.
 *
 * ## Ce que la tablette garde, et pourquoi
 *
 * **La saisie directe sur la carte du joueur.** Pas de sélection préalable, pas
 * de mode : le coach touche la bonne case du bon joueur. C'est le bon geste sur
 * cette surface, il est conservé tel quel.
 *
 * **Le changement par glisser-déposer** (appui long puis glissé vers un
 * remplaçant) et par double touche. Les deux existaient, les deux restent.
 *
 * ## Ce que la tablette gagne
 *
 * - **La persistance d'état.** Elle n'en avait aucune : un plantage en plein
 *   match perdait tout, sur l'appareil de bord de terrain. Elle vient du noyau.
 * - **L'événement de changement en base.** `handleSubstitution` ne l'écrivait
 *   pas côté tablette alors que le téléphone le faisait : l'historique des
 *   changements d'un match enregistré sur iPad était vide dans le rapport.
 * - **Une annulation globale.** Il fallait retrouver le bouton exact de
 *   l'action et faire un appui long dessus. Or l'erreur en direct est toujours
 *   la dernière saisie, et le coach ne sait déjà plus laquelle c'était.
 * - **Le chrono qui ne dérive plus** et survit à la mise en veille.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Alert } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, useNavigation, useIsFocused } from 'expo-router';
import { useTheme, makeStyles } from '../contexts/ThemeContext';
import {
  useMatchRecorderExitGuard,
  confirmLeaveMatchRecorder,
} from '../contexts/MatchRecorderExitGuardContext';
import { useVoiceCommand } from '../hooks/useVoiceCommand';
import { haptics } from '../lib/design/haptics';
import { HIT_SLOP_MIN } from '../lib/design/tokens';
import { Text, Card, Button, EmptyState } from './ui';
import {
  useMatchRecorder,
  MatchPicker,
  ClockAlert,
  TabletControlBar,
  SyncBadge,
  VoiceOverlay,
  PlayerActionCard,
  BenchCard,
  ShotSheet,
  ShotMap,
  useShotFlow,
  useAdvancedMode,
  ModeSwitch,
  ExpulsionBanner,
  PowerPlayBanner,
  askPowerPlay,
  SubstitutionSheet,
  ScoreSheet,
  StatsTable,
  MatchStatsPanel,
  LiveRotations,
  TABLET_STAT_KEYS,
  isGoalkeeper,
  playerShortName,
  PLAYER_ACTIONS,
  type RecorderAction,
} from './recorder';
import type { MatchEventType, Player } from '../types';
import { MomentumChart } from './charts/MomentumChart';
import { isShot } from '../lib/shotLocation';
import { currentAbsoluteMinute, lastEventAbsoluteMinute } from '../lib/matchMomentum';

type View2 = 'saisie' | 'bilan';

export interface TabletMatchRecorderProps {
  initialMatchId?: string | null;
  onMatchFinished?: () => void;
  onBack?: () => void;
}

export default function TabletMatchRecorder({
  initialMatchId,
  onMatchFinished,
  onBack,
}: TabletMatchRecorderProps) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const navigation = useNavigation();
  const { setIsRecordingActive, suppressExitGuard, setSuppressExitGuard } =
    useMatchRecorderExitGuard();

  const r = useMatchRecorder({ initialMatchId, onMatchFinished });
  const [advanced, toggleAdvanced] = useAdvancedMode();

  const [view, setView] = useState<View2>('saisie');
  const [selectedForChange, setSelectedForChange] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [scoreSheet, setScoreSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const layoutsRef = useRef<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const dropRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // ── Garde de sortie ───────────────────────────────────────────────────────

  /**
   * Le garde n'est armé que tant que le recorder est RÉELLEMENT à l'écran.
   *
   * Il l'était sur la seule condition « un match est chargé », relâchée au
   * démontage. Or la barre latérale iPad et le menu du téléphone naviguent par
   * `router.push` : l'écran de suivi reste monté derrière, donc le garde
   * restait armé pour toujours. Résultat, après avoir quitté un match une
   * fois, CHAQUE changement de page redemandait la confirmation.
   *
   * `useIsFocused` règle le cas : la barre latérale interroge le garde avant de
   * naviguer, donc pendant que le recorder a encore le focus, et le garde
   * retombe dès qu'il l'a perdu. Revenir sur l'onglet le réarme.
   */
  const isFocused = useIsFocused();

  useEffect(() => {
    const active = isFocused && r.step === 'record' && !!r.match;
    setIsRecordingActive(active);
    if (active) setSuppressExitGuard(false);
    return () => setIsRecordingActive(false);
  }, [isFocused, r.step, r.match, setIsRecordingActive, setSuppressExitGuard]);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (r.step !== 'record' || !r.match || suppressExitGuard) return;
        e.preventDefault();
        confirmLeaveMatchRecorder(() => navigation.dispatch(e.data.action), setSuppressExitGuard);
      }),
    [navigation, r.step, r.match, suppressExitGuard, setSuppressExitGuard]
  );

  // ── Expulsion ─────────────────────────────────────────────────────────────

  const [completingFor, setCompletingFor] = useState<Player | null>(null);

  // Le carton rouge sort le joueur pour tout le match : seule action qui
  // demande confirmation, une touche à côté coûterait un joueur.
  const confirmRedCard = useCallback(
    (playerId: string) => {
      const p = r.convoquedPlayers.find((x) => x.id === playerId);
      Alert.alert(
        `Carton rouge pour ${p ? `${p.first_name} ${p.last_name}` : 'ce joueur'} ?`,
        "Il est exclu pour le reste du match. L'équipe joue à un de moins pendant 2 min de chrono, ou jusqu'au prochain but encaissé.",
        [
          { text: 'Annuler', style: 'cancel' },
          {
            text: 'Exclure',
            style: 'destructive',
            onPress: () => {
              r.recordEvent('red_card', playerId);
              setSelectedForChange(null);
            },
          },
        ]
      );
    },
    [r]
  );

  const confirmCancelRed = useCallback(
    (p: Player) =>
      Alert.alert(`Annuler le carton rouge de ${p.last_name} ?`, 'Il revient sur le terrain.', [
        { text: 'Non', style: 'cancel' },
        { text: 'Annuler le carton', onPress: () => r.undoEvent('red_card', '', p.id) },
      ]),
    [r]
  );

  // ── Saisie ────────────────────────────────────────────────────────────────

  const shot = useShotFlow(r, advanced);

  const handleAction = useCallback(
    (playerId: string, a: RecorderAction) => {
      if (isShot(a.eventType)) {
        shot.start(a.eventType, playerId, a.statKey);
        return;
      }
      if (a.eventType === 'red_card') {
        confirmRedCard(playerId);
        return;
      }
      r.recordEvent(a.eventType, playerId, a.statKey || undefined);
    },
    [r, shot, confirmRedCard]
  );

  const handleCardUndo = useCallback(
    (playerId: string, a: RecorderAction) => {
      r.undoEvent(a.eventType, a.statKey, playerId);
      showToast(`${a.label} annulé`);
    },
    [r, showToast]
  );

  const handleOpponent = useCallback(
    (eventType: MatchEventType) => shot.start(eventType, null),
    [shot]
  );

  const confirmNextHalf = useCallback(() => {
    Alert.alert(
      'Passer en seconde période',
      'Le chrono repart de zéro, les fautes cumulées et les temps morts sont remis à zéro. Les temps de jeu sont conservés.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Confirmer', onPress: r.nextHalf },
      ]
    );
  }, [r]);

  const handleUndoLast = useCallback(async () => {
    const undone = await r.undoLast();
    showToast(undone ? `${undone.label} annulé` : 'Rien à annuler');
  }, [r, showToast]);

  // ── Changement : double touche ou glisser-déposer ─────────────────────────

  const substitute = useCallback(
    (outId: string, inId: string) => {
      r.substitute(outId, inId);
      setSelectedForChange(null);
      const out = r.convoquedPlayers.find((p) => p.id === outId);
      const inn = r.convoquedPlayers.find((p) => p.id === inId);
      showToast(
        `${out ? playerShortName(out) : '?'} → ${inn ? playerShortName(inn) : '?'}`
      );
    },
    [r, showToast]
  );

  const handleSelect = useCallback(
    (playerId: string, onField: boolean) => {
      haptics.select();
      if (!selectedForChange) {
        setSelectedForChange(playerId);
        return;
      }
      if (selectedForChange === playerId) {
        setSelectedForChange(null);
        return;
      }
      const selectedOnField = r.playersOnField.includes(selectedForChange);
      if (selectedOnField && !onField) substitute(selectedForChange, playerId);
      else if (!selectedOnField && onField) substitute(playerId, selectedForChange);
      else setSelectedForChange(playerId);
    },
    [selectedForChange, r.playersOnField, substitute]
  );

  const nodesRef = useRef<Record<string, View | null>>({});

  /**
   * La géométrie n'est connue qu'après le layout, pas au montage du ref : la
   * mesure est déclenchée par `onLayout`. `measureInWindow` donne des
   * coordonnées écran, les mêmes que `absoluteX`/`absoluteY` du geste.
   */
  const measureCard = useCallback((id: string) => {
    nodesRef.current[id]?.measureInWindow((x, y, w, h) => {
      layoutsRef.current[id] = { x, y, w, h };
    });
  }, []);

  const findDropTarget = useCallback(
    (sourceId: string, sourceOnField: boolean, x: number, y: number): string | null => {
      for (const [id, l] of Object.entries(layoutsRef.current)) {
        if (id === sourceId) continue;
        if (x < l.x || x > l.x + l.w || y < l.y || y > l.y + l.h) continue;
        const targetOnField = r.playersOnField.includes(id);
        if (sourceOnField !== targetOnField) return id;
      }
      return null;
    },
    [r.playersOnField]
  );

  const makeDragGesture = useCallback(
    (playerId: string, onField: boolean) =>
      Gesture.Pan()
        .activateAfterLongPress(onField ? 700 : 400)
        .runOnJS(true)
        .onStart(() => {
          haptics.tapMedium();
          setDragging(playerId);
          dropRef.current = null;
          setDropTarget(null);
        })
        .onUpdate((e) => {
          const found = findDropTarget(playerId, onField, e.absoluteX, e.absoluteY);
          if (found !== dropRef.current) {
            dropRef.current = found;
            setDropTarget(found);
          }
        })
        .onEnd((e) => {
          const found = findDropTarget(playerId, onField, e.absoluteX, e.absoluteY);
          if (found) {
            if (onField) substitute(playerId, found);
            else substitute(found, playerId);
          }
        })
        .onFinalize(() => {
          setDragging(null);
          setDropTarget(null);
          dropRef.current = null;
        }),
    [findDropTarget, substitute]
  );

  // ── Commandes vocales ─────────────────────────────────────────────────────

  const { isListening, startListening, stopListening, isAvailable: voiceAvailable } = useVoiceCommand({
    // Un exclu ne peut plus ni agir ni rentrer : la dictée ne le propose pas.
    players: r.convoquedPlayers.filter((p) => !r.expelledPlayers.includes(p)),
    playersOnField: r.playersOnField,
    onEvent: (eventType, player, statKey) => {
      if (eventType === 'red_card' && player) {
        confirmRedCard(player.id);
        return;
      }
      if (isShot(eventType)) {
        shot.start(eventType, player?.id ?? null, statKey || undefined);
        if (advanced || eventType === 'goal' || eventType === 'opponent_goal') return;
      } else {
        r.recordEvent(eventType, player?.id ?? null, statKey || undefined);
      }
      const label = PLAYER_ACTIONS.find((a) => a.eventType === eventType)?.label ?? eventType;
      showToast(`${player ? `${player.first_name} ${player.last_name}` : 'Adversaire'} · ${label}`);
    },
    onSubstitution: substitute,
    onUnknown: (transcript) => showToast(`Non reconnu : « ${transcript} »`),
  });

  // ── Sortie ────────────────────────────────────────────────────────────────

  const handleSave = useCallback(async () => {
    const ok = await r.saveMatch();
    if (!ok) return;
    setSuppressExitGuard(true);
    Alert.alert('Match enregistré', 'Score, temps de jeu et événements sont sauvegardés.', [
      {
        text: 'Voir le rapport',
        onPress: () => {
          onMatchFinished?.();
          router.push(`/(tabs)/tracker/match-report/${r.matchId}`);
        },
      },
      { text: 'Terminer', onPress: () => onMatchFinished?.() },
    ]);
  }, [r, router, onMatchFinished, setSuppressExitGuard]);

  // Un tap accidentel sur « Fin du match » enregistrait immédiatement le
  // score en cours et quittait le recorder — pas de rattrapage possible côté
  // UI, contrairement à un but ou un carton (qui passent par « Annuler
  // dernière action »). Même garde-fou que `confirmNextHalf` juste au-dessus.
  const confirmEndMatch = useCallback(() => {
    Alert.alert(
      'Terminer le match ?',
      'Le score et les statistiques actuels seront enregistrés tels quels. Vérifie que le match est bien terminé.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Terminer le match', style: 'destructive', onPress: handleSave },
      ]
    );
  }, [handleSave]);

  // ── Sélection du match ────────────────────────────────────────────────────

  if (r.step === 'select') {
    return (
      <ScrollView style={s.canvas} contentContainerStyle={s.selectContent}>
        <Text variant="title">Suivre un match</Text>
        <Text variant="callout" tone="secondary" style={s.selectSub}>
          Choisissez la rencontre à enregistrer en direct
        </Text>
        <MatchPicker matches={r.matches} loading={r.loading} onSelect={r.selectMatch} />
        {onBack && <Button label="Retour" onPress={onBack} variant="ghost" icon="arrow-back" />}
      </ScrollView>
    );
  }

  if (!r.match) {
    return (
      <View style={s.centered}>
        <EmptyState icon="hourglass-outline" title="Chargement du match…" compact />
      </View>
    );
  }

  const bench = r.benchPlayers;
  const dragged = dragging ? r.convoquedPlayers.find((p) => p.id === dragging) : null;
  const draggedName = dragged ? playerShortName(dragged) : null;

  // Le gardien passe en tête : c'est la lecture naturelle d'un cinq de futsal.
  const field = [...r.fieldPlayers].sort((a, b) => {
    const ga = isGoalkeeper(a.position) ? 0 : 1;
    const gb = isGoalkeeper(b.position) ? 0 : 1;
    return ga - gb;
  });

  return (
    <View style={s.root}>
      {/* Bandeau de contrôle */}
      <View style={s.header}>
        <View style={s.headerTop}>
          <Text variant="headline" style={s.headerTitle} numberOfLines={1}>
            {r.match.title || r.match.opponent_team || 'Match'}
            {r.match.competition ? ` · ${r.match.competition}` : ''}
          </Text>
          <SyncBadge pending={r.outboxLength} />
          <View style={s.headerActions}>
            {/* Largeur figée : le libellé change à chaque saisie, et un bouton
                qui grandit décale les trois suivants — donc « Bilan » se
                dérobe sous le doigt entre le moment où on le vise et celui où
                on le touche. */}
            <HeaderButton
              icon="arrow-undo"
              label={r.lastAction ? `Annuler ${r.lastAction.label.toLowerCase()}` : 'Annuler'}
              onPress={handleUndoLast}
              disabled={!r.lastAction}
              width={168}
            />
            <HeaderButton
              icon="pencil"
              label="Saisie"
              onPress={() => setView('saisie')}
              active={view === 'saisie'}
            />
            <HeaderButton
              icon="stats-chart"
              label="Bilan"
              onPress={() => setView('bilan')}
              active={view === 'bilan'}
            />
            <HeaderButton icon="flag" label="Fin du match" onPress={confirmEndMatch} loading={r.saving} />
          </View>
        </View>

        <TabletControlBar
          seconds={r.seconds}
          half={r.half}
          isRunning={r.isRunning}
          onToggleClock={r.toggleClock}
          scoreUs={r.scoreUs}
          scoreOpponent={r.scoreOpponent}
          onEditScore={() => setScoreSheet(true)}
          foulsUs={r.foulsUs}
          foulsOpponent={r.foulsOpponent}
          onChangeFoulsUs={r.setFoulsUs}
          onChangeFoulsOpponent={r.setFoulsOpponent}
          onOpponentAction={handleOpponent}
          onOpponentUndo={(e: MatchEventType) => r.undoEvent(e, '', null)}
          opponentCounts={{
            goals: r.scoreOpponent,
            onTarget: r.opponentShotsOnTarget,
            total: r.opponentShotsTotal,
          }}
          voice={{
            isListening,
            available: voiceAvailable,
            onPress: isListening ? stopListening : startListening,
          }}
        />

        {/* Le rappel prend toute la largeur sous la barre : posé dans une
            cellule de la rangée, il en débordait. */}
        <ClockAlert
          visible={r.clockForgotten}
          neverStarted={r.clockNeverStarted}
          onStart={r.startClock}
        />
        <ExpulsionBanner
          penalties={r.activePenalties}
          players={r.convoquedPlayers}
          onComplete={setCompletingFor}
          onCancelCard={confirmCancelRed}
        />
        <PowerPlayBanner recorder={r} />
      </View>

      {view === 'saisie' ? (
        <ScrollView style={s.flex} contentContainerStyle={s.body}>
          {/* La ligne d'intitulé était vide à droite : les commandes de déroulé
              de match s'y installent, à coût vertical nul. Elles ne tenaient
              plus dans le bandeau sidebar déployée. */}
          <View style={s.sectionRow}>
            <Text variant="caption" tone="secondary" weight="700" style={s.sectionHint}>
              Sur le terrain — touchez une action, appui long pour l'annuler
            </Text>
            <ModeSwitch advanced={advanced} onToggle={toggleAdvanced} />
            <TimeoutChip
              label="équipe"
              short="TM Éq"
              used={r.timeoutUs}
              onToggle={() => r.setTimeoutUs((v) => !v)}
            />
            <TimeoutChip
              label="adverse"
              short="TM Adv"
              used={r.timeoutOpponent}
              onToggle={() => r.setTimeoutOpponent((v) => !v)}
            />
            {!r.powerPlay && (
              <Pressable
                onPress={() => askPowerPlay(r)}
                style={({ pressed }) => [s.timeout, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Lancer un jeu à 5, gardien volant"
              >
                <Ionicons name="people-outline" size={14} color={c.text.secondary} />
                <Text variant="caption" weight="600" tone="secondary">
                  Jeu à 5
                </Text>
              </Pressable>
            )}
            {r.half === 1 && (
              <Pressable
                onPress={confirmNextHalf}
                style={({ pressed }) => [s.halfBtn, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Passer en seconde mi-temps"
              >
                <Ionicons name="play-forward" size={15} color={c.accent.default} />
                <Text variant="caption" weight="700" tone="accent">
                  2e mi-temps
                </Text>
              </Pressable>
            )}
          </View>
          <View style={s.fieldRow}>
            {field.map((p) => (
              <GestureDetector key={p.id} gesture={makeDragGesture(p.id, true)}>
                <View
                  ref={(node) => {
                    nodesRef.current[p.id] = node;
                  }}
                  onLayout={() => measureCard(p.id)}
                  style={s.fieldCell}
                  collapsable={false}
                >
                  <PlayerActionCard
                    player={p}
                    name={playerShortName(p)}
                    state={r.playerStates[p.id]}
                    onAction={(a) => handleAction(p.id, a)}
                    onUndo={(a) => handleCardUndo(p.id, a)}
                    onToggleSelect={() => handleSelect(p.id, true)}
                    selected={selectedForChange === p.id}
                    isDragging={dragging === p.id}
                    isDropTarget={dropTarget === p.id}
                    incomingName={draggedName}
                    ratingDelta={r.ratingDeltaByPlayer[p.id] ?? null}
                  />
                </View>
              </GestureDetector>
            ))}
          </View>

          <Text variant="caption" tone="secondary" weight="700" style={s.benchLabel}>
            Remplaçants — touchez pour sélectionner, ou glissez sur un joueur du terrain
          </Text>
          {r.expelledPlayers.length > 0 && (
            <Text variant="caption" weight="700" color={c.negative.default}>
              Exclu : {r.expelledPlayers.map(playerShortName).join(', ')}
            </Text>
          )}
          {bench.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="Banc vide"
              description="Aucun joueur disponible pour entrer."
              compact
            />
          ) : (
            <View style={s.benchRow}>
              {bench.map((p) => (
                <GestureDetector key={p.id} gesture={makeDragGesture(p.id, false)}>
                  <View
                    ref={(node) => {
                      nodesRef.current[p.id] = node;
                    }}
                    onLayout={() => measureCard(p.id)}
                    collapsable={false}
                    style={s.benchCell}
                  >
                    <BenchCard
                      player={p}
                      name={playerShortName(p)}
                      state={r.playerStates[p.id]}
                      onPress={() => handleSelect(p.id, false)}
                      selected={selectedForChange === p.id}
                      isDragging={dragging === p.id}
                      isDropTarget={dropTarget === p.id}
                      outgoingName={draggedName}
                      ratingDelta={r.ratingDeltaByPlayer[p.id] ?? null}
                    />
                  </View>
                </GestureDetector>
              ))}
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView style={s.flex} contentContainerStyle={s.body}>
          <Card variant="flat" padding="md">
            <Text variant="headline" style={s.tableTitle}>
              Momentum du match
            </Text>
            <MomentumChart
              events={r.momentumEvents}
              upToMinute={Math.max(
                currentAbsoluteMinute(r.momentumEvents, r.half, r.seconds),
                lastEventAbsoluteMinute(r.momentumEvents)
              )}
              teamName="Nous"
              opponentName={r.match?.opponent_team || 'Adversaire'}
              usColor={c.positive.default}
              opponentColor={c.negative.default}
              gridColor={c.border.subtle}
              textColor={c.text.tertiary}
              live
            />
          </Card>

          <Card variant="flat" padding="md">
            <Text variant="headline" style={s.tableTitle}>
              Rotations
            </Text>
            <LiveRotations recorder={r} />
          </Card>

          <MatchStatsPanel
            teamStats={r.teamStats}
            opponentShotsTotal={r.opponentShotsTotal}
            opponentShotsOnTarget={r.opponentShotsOnTarget}
            opponentName={r.match?.opponent_team}
          />

          <ShotMap
            events={r.momentumEvents}
            ourTotal={r.teamStats.total}
            opponentTotal={r.opponentShotsTotal}
            width={600}
            filterable
          />

          <Card variant="flat" padding="md">
            <Text variant="headline" style={s.tableTitle}>
              Joueurs convoqués
            </Text>
            <StatsTable rows={r.statRows} columns={TABLET_STAT_KEYS} />
          </Card>
        </ScrollView>
      )}

      <ShotSheet
        pending={shot.pending}
        players={r.convoquedPlayers}
        onType={shot.chooseType}
        onPasser={shot.choosePasser}
        onPlace={shot.place}
        onClose={shot.dismiss}
      />

      <SubstitutionSheet
        outgoing={completingFor}
        title="Qui entre ?"
        bench={r.benchPlayers}
        playerStates={r.playerStates}
        onSubstitute={(outId, inId) => {
          r.completeTeam(outId, inId);
          setCompletingFor(null);
        }}
        onClose={() => setCompletingFor(null)}
      />

      <ScoreSheet
        visible={scoreSheet}
        scoreUs={r.scoreUs}
        scoreOpponent={r.scoreOpponent}
        onChangeUs={r.setScoreUs}
        onChangeOpponent={r.setScoreOpponent}
        onClose={() => setScoreSheet(false)}
      />

      <VoiceOverlay message={toast} icon={isListening ? 'mic' : 'checkmark-circle'} />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function HeaderButton({
  icon,
  label,
  onPress,
  active,
  disabled,
  loading,
  width,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  loading?: boolean;
  /** Fige la largeur quand le libellé varie, pour ne pas décaler les voisins. */
  width?: number;
}) {
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.headerBtn,
        width != null && { width },
        active && s.headerBtnActive,
        (disabled || loading) && s.disabled,
        pressed && s.pressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      accessibilityLabel={label}
    >
      <Ionicons name={loading ? 'hourglass-outline' : icon} size={16} color="#FFFFFF" />
      <Text variant="caption" weight="600" style={s.onBrand} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Le temps mort est un état binaire, pas une action : d'où
 * `accessibilityRole="switch"`. Posé sur le fond de l'écran et non sur la
 * teinte de marque, il prend les couleurs du thème.
 */
function TimeoutChip({
  short,
  label,
  used,
  onToggle,
}: {
  short: string;
  label: string;
  used: boolean;
  onToggle: () => void;
}) {
  const s = useStyles();
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onToggle();
      }}
      style={({ pressed }) => [s.timeout, used && s.timeoutUsed, pressed && s.pressed]}
      accessibilityRole="switch"
      accessibilityState={{ checked: used }}
      accessibilityLabel={`Temps mort ${label}, ${used ? 'utilisé' : 'disponible'}`}
    >
      <Ionicons
        name={used ? 'checkmark-circle' : 'time-outline'}
        size={14}
        color={used ? theme.colors.accent.default : theme.colors.text.secondary}
      />
      <Text variant="caption" weight="600" tone={used ? 'accent' : 'secondary'}>
        {short}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: t.colors.bg.canvas },
  canvas: { flex: 1, backgroundColor: t.colors.bg.canvas },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.colors.bg.canvas,
  },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.4 },
  onBrand: { color: '#FFFFFF' },

  selectContent: { padding: t.space.xxl, paddingBottom: t.space.giant, gap: t.space.sm },
  selectSub: { marginBottom: t.space.sm },

  header: {
    backgroundColor: t.colors.accent.fill,
    paddingHorizontal: t.space.md,
    paddingTop: t.space.lg,
    paddingBottom: t.space.md,
    gap: t.space.sm,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: t.space.md },
  headerTitle: { color: '#FFFFFF', flex: 1 },
  headerActions: { flexDirection: 'row', gap: t.space.sm },
  headerBtn: {
    minHeight: HIT_SLOP_MIN - 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.xs,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerBtnActive: { backgroundColor: 'rgba(255,255,255,0.32)', borderColor: '#FFFFFF' },



  body: { paddingHorizontal: t.space.sm, paddingTop: t.space.sm, paddingBottom: t.space.xxl, gap: t.space.sm },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm },
  // Passe sur sa propre ligne quand les commandes ne lui laissent plus 240 pt.
  sectionHint: { flex: 1, minWidth: 240 },
  timeout: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.xs,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
    backgroundColor: t.colors.bg.surface,
  },
  timeoutUsed: { borderColor: t.colors.accent.default, backgroundColor: t.colors.accent.subtle },
  halfBtn: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.xs,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: t.colors.accent.default,
    backgroundColor: t.colors.accent.subtle,
  },

  fieldRow: { flexDirection: 'row', gap: t.space.xs, alignItems: 'stretch' },
  fieldCell: { flex: 1, minWidth: 0 },
  benchLabel: { marginTop: t.space.md },
  benchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.xs },
  benchCell: { flexGrow: 1, flexBasis: 130, maxWidth: 200 },

  tableTitle: { marginBottom: t.space.sm },
}));
