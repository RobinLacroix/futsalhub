/**
 * Match recorder — téléphone (P1-3)
 *
 * 1 283 lignes et 176 couleurs en dur ramenées à un assemblage du noyau
 * `components/recorder/`. Toute la logique (chrono, événements, substitution,
 * sauvegarde) vit dans `useMatchRecorder`, partagé avec la tablette.
 *
 * ## Les arbitrages d'écran, spécifiques au téléphone
 *
 * **Le bandeau ne contient plus que ce qui est vrai en permanence** : chrono,
 * score, fautes. Les actions adverses et le micro étaient collés dessus, ce qui
 * portait le bandeau à plus de la moitié de l'écran — il ne restait qu'un tiers
 * pour la saisie. Ils descendent dans l'onglet où on s'en sert.
 *
 * **Trois onglets deviennent trois onglets utilisables.** Les libellés étaient
 * `Temps | Stats | Bilan` pour des états nommés `changements | actions | bilan`
 * dans le code : deux vocabulaires pour trois écrans, dont un (`Stats`) qui
 * n'affichait aucune statistique mais la grille de saisie. Ce sont maintenant
 * `Terrain | Saisie | Bilan`, et le code utilise les mêmes mots.
 *
 * **La grille de saisie passe de 4 à 2 colonnes.** Quatre boutons carrés sur
 * 390 pt donnent des cibles de 88 pt avec un libellé de 10 px. Deux colonnes
 * donnent des cibles pleine largeur, un libellé lisible, et la place pour le
 * compteur et le bouton d'annulation.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Alert, SafeAreaView, useWindowDimensions } from 'react-native';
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
import { Text, Card, Button, Stat, EmptyState } from './ui';
import { formatSeconds } from '../utils/matchUtils';
import {
  useMatchRecorder,
  MatchPicker,
  ClockBar,
  ClockAlert,
  FoulRow,
  OpponentBar,
  SyncBadge,
  VoiceOverlay,
  PlayerFieldCard,
  PlayerPicker,
  ActionPad,
  SubstitutionSheet,
  ShotSheet,
  ShotMap,
  useShotFlow,
  useAdvancedMode,
  ModeSwitch,
  ExpulsionBanner,
  PowerPlayBanner,
  askPowerPlay,
  ScoreSheet,
  ScrollableStatsTable,
  PLAYER_ACTIONS,
  OPPONENT_ACTIONS,
  type RecorderAction,
  LiveRotations,
} from './recorder';
import type { MatchEventType, Player } from '../types';
import { MomentumChart } from './charts/MomentumChart';
import { isShot } from '../lib/shotLocation';
import { currentAbsoluteMinute, lastEventAbsoluteMinute } from '../lib/matchMomentum';

type Tab = 'terrain' | 'saisie' | 'bilan';

const TABS: { key: Tab; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'terrain', label: 'Terrain', icon: 'grid-outline' },
  { key: 'saisie', label: 'Saisie', icon: 'add-circle-outline' },
  { key: 'bilan', label: 'Bilan', icon: 'stats-chart-outline' },
];

export interface PhoneMatchRecorderProps {
  initialMatchId?: string | null;
  onMatchFinished?: () => void;
  onBack?: () => void;
}

export default function PhoneMatchRecorder({
  initialMatchId,
  onMatchFinished,
  onBack,
}: PhoneMatchRecorderProps) {
  const s = useStyles();
  const { theme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const navigation = useNavigation();
  const { setIsRecordingActive, suppressExitGuard, setSuppressExitGuard } =
    useMatchRecorderExitGuard();

  const r = useMatchRecorder({ initialMatchId, onMatchFinished });
  const [advanced, toggleAdvanced] = useAdvancedMode();

  const [tab, setTab] = useState<Tab>('terrain');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [substituting, setSubstituting] = useState<Player | null>(null);
  const [scoreSheet, setScoreSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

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
              setSelectedPlayerId(null);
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

  // ── Saisie d'une action ───────────────────────────────────────────────────

  const selectedPlayer = useMemo(
    () => r.fieldPlayers.find((p) => p.id === selectedPlayerId) ?? null,
    [r.fieldPlayers, selectedPlayerId]
  );

  const shot = useShotFlow(
    r,
    advanced,
    useCallback(
      (eventType: MatchEventType, playerId: string | null) => {
        const label = [...PLAYER_ACTIONS, ...OPPONENT_ACTIONS].find(
          (a) => a.eventType === eventType
        )?.label;
        const name = r.convoquedPlayers.find((p) => p.id === playerId)?.last_name;
        showToast(`${label}${name ? ` · ${name}` : ''}`);
      },
      [r.convoquedPlayers, showToast]
    )
  );

  const handleAction = useCallback(
    (a: RecorderAction) => {
      if (isShot(a.eventType)) {
        shot.start(a.eventType, selectedPlayerId, a.statKey);
        return;
      }
      if (a.eventType === 'red_card') {
        if (selectedPlayerId) confirmRedCard(selectedPlayerId);
        return;
      }
      r.recordEvent(a.eventType, selectedPlayerId, a.statKey || undefined);
      showToast(`${a.label}${selectedPlayer ? ` · ${selectedPlayer.last_name}` : ''}`);
    },
    [r, shot, confirmRedCard, selectedPlayerId, selectedPlayer, showToast]
  );

  const handleUndo = useCallback(
    (a: RecorderAction) => {
      r.undoEvent(a.eventType, a.statKey, selectedPlayerId);
      showToast(`${a.label} annulé`);
    },
    [r, selectedPlayerId, showToast]
  );

  const handleOpponentAction = useCallback(
    (eventType: MatchEventType) => shot.start(eventType, null),
    [shot]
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
    onSubstitution: (outId, inId) => {
      r.substitute(outId, inId);
      const out = r.convoquedPlayers.find((p) => p.id === outId);
      const inn = r.convoquedPlayers.find((p) => p.id === inId);
      showToast(`Changement · ${out?.last_name ?? '?'} → ${inn?.last_name ?? '?'}`);
    },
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

  // Un tap accidentel sur « Enregistrer » finalisait immédiatement le score en
  // cours — pas de rattrapage possible, contrairement à un but ou un carton
  // (« Appui long pour annuler »). Même garde-fou que `handleQuit` juste
  // en dessous.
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

  const handleQuit = useCallback(() => {
    Alert.alert(
      'Quitter sans enregistrer',
      'Le score et les temps de jeu de cette session seront perdus. Les actions déjà saisies restent enregistrées.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Quitter',
          style: 'destructive',
          onPress: () => {
            setSuppressExitGuard(true);
            onMatchFinished?.();
          },
        },
      ]
    );
  }, [onMatchFinished, setSuppressExitGuard]);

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

  const minSequence =
    r.fieldPlayers.length > 0
      ? Math.min(...r.fieldPlayers.map((p) => r.playerStates[p.id]?.currentSequenceTime ?? 0))
      : 0;

  return (
    <SafeAreaView style={s.root}>
      {/* Bandeau permanent. Il porte aussi la navigation : le header natif de la
          route est masqué, il faisait doublon avec le titre du match. */}
      <View style={s.header}>
        <View style={s.headerTop}>
          <Pressable
            onPress={handleQuit}
            hitSlop={8}
            style={({ pressed }) => [s.backBtn, pressed && s.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Quitter le suivi de match"
          >
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
          </Pressable>

          <Text variant="caption" weight="600" style={s.headerTitle} numberOfLines={1}>
            {r.match.title || r.match.opponent_team || 'Match'}
          </Text>

          <ModeSwitch advanced={advanced} onToggle={toggleAdvanced} onBrand />

          <Pressable
            onPress={confirmEndMatch}
            disabled={r.saving}
            style={({ pressed }) => [s.savePill, r.saving && s.pressed, pressed && s.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Enregistrer le match"
          >
            <Ionicons
              name={r.saving ? 'hourglass-outline' : 'checkmark-circle'}
              size={17}
              color="#FFFFFF"
            />
            <Text variant="caption" weight="700" style={s.onBrand}>
              Enregistrer
            </Text>
          </Pressable>
        </View>

        <SyncBadge pending={r.outboxLength} />

        <ClockBar
          seconds={r.seconds}
          half={r.half}
          isRunning={r.isRunning}
          onToggle={r.toggleClock}
          scoreUs={r.scoreUs}
          scoreOpponent={r.scoreOpponent}
          onEditScore={() => setScoreSheet(true)}
          compact
          voice={{
            isListening,
            available: voiceAvailable,
            onPress: isListening ? stopListening : startListening,
          }}
        />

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

        {/* Fautes et actions adverses partagent la place que les seules fautes
            occupaient : deux blocs empilés de 60 pt pour deux chiffres qui
            bougent cinq fois par mi-temps. */}
        <FoulRow
          foulsUs={r.foulsUs}
          foulsOpponent={r.foulsOpponent}
          onChangeUs={r.setFoulsUs}
          onChangeOpponent={r.setFoulsOpponent}
        />
        <OpponentBar
          onRecord={handleOpponentAction}
          onUndo={(e) => r.undoEvent(e, '', null)}
          counts={{
            goals: r.scoreOpponent,
            onTarget: r.opponentShotsOnTarget,
            total: r.opponentShotsTotal,
          }}
        />
      </View>

      {/* Onglets */}
      <View style={s.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                haptics.select();
                setTab(t.key);
              }}
              style={({ pressed }) => [s.tab, active && s.tabActive, pressed && s.pressed]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t.label}
            >
              <Ionicons
                name={t.icon}
                size={16}
                color={active ? c.accent.default : c.text.secondary}
              />
              <Text variant="caption" weight={active ? '700' : '600'} tone={active ? 'accent' : 'secondary'}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {/* ── Terrain ── */}
        {tab === 'terrain' && (
          <View style={s.block}>
            <Card variant="flat" padding="md" style={s.seqCard}>
              <Stat label="Séquence depuis le dernier changement" value={formatSeconds(minSequence)} />
            </Card>

            <Text variant="caption" tone="secondary">
              {r.fieldPlayers.length} sur le terrain · touchez une carte pour remplacer
            </Text>
            <View style={s.fieldRow}>
              {r.fieldPlayers.map((p) => (
                <PlayerFieldCard
                  key={p.id}
                  player={p}
                  state={r.playerStates[p.id]}
                  onPress={() => setSubstituting(p)}
                />
              ))}
            </View>

            {r.expelledPlayers.length > 0 && (
              <Text variant="caption" weight="700" color={c.negative.default}>
                Exclu : {r.expelledPlayers.map((p) => p.last_name).join(', ')}
              </Text>
            )}

            <Text variant="caption" tone="secondary" style={s.blockLabel}>
              Temps morts — un par équipe et par mi-temps
            </Text>
            <View style={s.timeoutRow}>
              <TimeoutToggle
                label="Notre équipe"
                used={r.timeoutUs}
                onToggle={() => r.setTimeoutUs((v) => !v)}
              />
              <TimeoutToggle
                label="Adversaire"
                used={r.timeoutOpponent}
                onToggle={() => r.setTimeoutOpponent((v) => !v)}
              />
            </View>

            {!r.powerPlay && (
              <Button
                label="Jeu à 5 (gardien volant)"
                onPress={() => askPowerPlay(r)}
                variant="secondary"
                icon="people-outline"
                block
              />
            )}
            {r.half === 1 && (
              <Button
                label="Passer en 2e mi-temps"
                onPress={() =>
                  Alert.alert(
                    'Passer en seconde période',
                    'Le chrono repart de zéro, les fautes cumulées et les temps morts sont remis à zéro. Les temps de jeu sont conservés.',
                    [
                      { text: 'Annuler', style: 'cancel' },
                      { text: 'Confirmer', onPress: r.nextHalf },
                    ]
                  )
                }
                variant="secondary"
                icon="play-forward-outline"
                block
              />
            )}
            <Button
              label="Réinitialiser les séquences"
              onPress={r.resetSequences}
              variant="ghost"
              icon="refresh"
              block
            />
          </View>
        )}

        {/* ── Saisie ── */}
        {tab === 'saisie' && (
          <View style={s.block}>
            <Text variant="caption" tone="secondary">
              {selectedPlayer
                ? `${selectedPlayer.first_name} ${selectedPlayer.last_name} — la sélection reste active pour enchaîner`
                : 'Choisissez un joueur, puis une action'}
            </Text>
            <PlayerPicker
              players={r.fieldPlayers}
              squad={r.convoquedPlayers}
              selectedId={selectedPlayerId}
              onSelect={setSelectedPlayerId}
              playerStates={r.playerStates}
            />

            <ActionPad
              selectedPlayerId={selectedPlayerId}
              selectedPlayerName={selectedPlayer?.last_name}
              state={selectedPlayerId ? r.playerStates[selectedPlayerId] : undefined}
              onRecord={handleAction}
              onUndo={handleUndo}
            />

            <Text variant="caption" tone="tertiary" style={s.hint}>
              Appui long sur une action pour annuler la dernière
            </Text>
          </View>
        )}

        {/* ── Bilan ── */}
        {tab === 'bilan' && (
          <View style={s.block}>
            <Text variant="caption" tone="secondary" weight="700">
              Momentum du match
            </Text>
            <Card variant="flat" padding="md">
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

            <Text variant="caption" tone="secondary" weight="700" style={s.blockLabel}>
              Rotations
            </Text>
            <Card variant="flat" padding="md">
              <LiveRotations recorder={r} />
            </Card>

            <Text variant="caption" tone="secondary" weight="700" style={s.blockLabel}>
              Notre équipe
            </Text>
            <View style={s.statGrid}>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat label="Tirs" value={String(r.teamStats.total)} />
              </Card>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat label="Tirs cadrés" value={String(r.teamStats.onTarget)} valueColor={c.positive.default} />
              </Card>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat label="Récupérations" value={String(r.teamStats.recoveries)} valueColor={c.positive.default} />
              </Card>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat label="Pertes de balle" value={String(r.teamStats.ballLoss)} valueColor={c.negative.default} />
              </Card>
            </View>

            <Text variant="caption" tone="secondary" weight="700" style={s.blockLabel}>
              Adversaire
            </Text>
            <View style={s.statGrid}>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat label="Tirs concédés" value={String(r.opponentShotsTotal)} />
              </Card>
              <Card variant="flat" padding="md" style={s.statCard}>
                <Stat
                  label="Tirs cadrés concédés"
                  value={String(r.opponentShotsOnTarget)}
                  valueColor={c.warning.default}
                />
              </Card>
            </View>

            <ShotMap
              events={r.momentumEvents}
              ourTotal={r.teamStats.total}
              opponentTotal={r.opponentShotsTotal}
              width={windowWidth - 24}
              filterable
            />

            <Text variant="caption" tone="secondary" weight="700" style={s.blockLabel}>
              Joueurs convoqués
            </Text>
            <Card variant="flat" padding="sm">
              <ScrollableStatsTable rows={r.statRows} />
            </Card>
          </View>
        )}
      </ScrollView>

      <SubstitutionSheet
        outgoing={substituting}
        bench={r.benchPlayers}
        playerStates={r.playerStates}
        onSubstitute={(outId, inId) => {
          r.substitute(outId, inId);
          setSubstituting(null);
          if (selectedPlayerId === outId) setSelectedPlayerId(inId);
        }}
        onClose={() => setSubstituting(null)}
      />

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
    </SafeAreaView>
  );
}

/**
 * Le temps mort est un état binaire, pas une action : le bouton porte donc
 * `accessibilityRole="switch"`. L'ancienne version affichait « TM Éq. UTILISÉ »
 * en capitales de 10 px, seul indice de l'état.
 */
function TimeoutToggle({
  label,
  used,
  onToggle,
}: {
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
      accessibilityLabel={`Temps mort ${label}`}
    >
      <Ionicons
        name={used ? 'checkmark-circle' : 'time-outline'}
        size={17}
        color={used ? theme.colors.accent.default : theme.colors.text.secondary}
      />
      <View style={s.flex}>
        <Text variant="caption" weight="600" numberOfLines={1}>
          {label}
        </Text>
        <Text variant="caption" tone={used ? 'accent' : 'tertiary'}>
          {used ? 'Utilisé' : 'Disponible'}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((t) => ({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: t.colors.bg.canvas },
  canvas: { flex: 1, backgroundColor: t.colors.bg.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.bg.canvas },
  pressed: { opacity: 0.7 },

  selectContent: { padding: t.space.lg, paddingBottom: t.space.huge, gap: t.space.sm },
  selectSub: { marginBottom: t.space.sm },

  header: {
    backgroundColor: t.colors.accent.fill,
    paddingHorizontal: t.space.md,
    paddingTop: t.space.xs,
    paddingBottom: t.space.sm,
    gap: t.space.xs,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: t.space.sm },
  headerTitle: { color: 'rgba(255,255,255,0.88)', flex: 1 },
  onBrand: { color: '#FFFFFF' },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  savePill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.xs,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },

  tabBar: {
    flexDirection: 'row',
    gap: t.space.xs,
    margin: t.space.sm,
    padding: 3,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.bg.sunken,
  },
  tab: {
    flex: 1,
    minHeight: HIT_SLOP_MIN - 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: t.space.xs,
    borderRadius: t.radius.sm,
  },
  tabActive: { backgroundColor: t.colors.bg.surface, ...t.elevation.raised },

  content: { paddingHorizontal: t.space.md, paddingBottom: t.space.xxl },
  block: { gap: t.space.sm },
  blockLabel: { marginTop: t.space.md },

  seqCard: { alignItems: 'flex-start' },
  fieldRow: { flexDirection: 'row', gap: t.space.xs },

  timeoutRow: { flexDirection: 'row', gap: t.space.sm },
  timeout: {
    flex: 1,
    minHeight: HIT_SLOP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space.sm,
    paddingHorizontal: t.space.md,
    paddingVertical: t.space.sm,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.bg.surface,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
  },
  timeoutUsed: { borderColor: t.colors.accent.default, backgroundColor: t.colors.accent.subtle },

  hint: { textAlign: 'center', marginTop: t.space.xs },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm },
  statCard: { flexGrow: 1, flexBasis: '45%' },
}));
