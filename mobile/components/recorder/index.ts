/**
 * Noyau partagé des match recorders (P1-3)
 *
 * `PhoneMatchRecorder` et `TabletMatchRecorder` importent d'ici, jamais un
 * fichier directement : les deux écrans doivent rester deux mises en forme
 * d'un même modèle, pas deux applications qui se ressemblent.
 */

export { useMatchRecorder } from './useMatchRecorder';
export type { MatchRecorder, GoalTypeTally, RecordedAction } from './useMatchRecorder';

export {
  HALF_DURATION_SEC,
  DEFAULT_SEQUENCE_LIMIT,
  FIELD_SIZE,
  FOUL_LIMIT,
  GOAL_TYPES,
  PLAYER_ACTIONS,
  OPPONENT_ACTIONS,
  POWER_PLAY_ACTIONS,
  STAT_COLUMNS,
  ALL_STAT_COLUMNS,
  RATING_DELTA_COLUMN,
  TABLET_STAT_KEYS,
  RATING_MIN_EVENTS,
  EVENT_TO_STAT,
  PAIRED_EVENT,
  COLLECTIVE_STAT,
  emptyPlayerState,
  individualEventCount,
  ratingDelta,
  isGoalkeeper,
  playerDisplayName,
  playerShortName,
  CARD_ACTION_ORDER,
} from './recorderModel';
export type {
  RecorderAction,
  StatColumn,
  PlayerState,
  StatRow,
  IoniconName,
} from './recorderModel';

export {
  ClockBar,
  ClockAlert,
  FoulRow,
  OpponentBar,
  SyncBadge,
  VoiceOverlay,
} from './RecorderChrome';
export { PlayerFieldCard } from './PlayerFieldCard';
export { PlayerActionCard, BenchCard, RatingDeltaChip } from './PlayerActionCard';
export { TabletControlBar } from './TabletControlBar';
export { ActionPad } from './ActionPad';
export { SubstitutionSheet, ScoreSheet, PlayerPicker } from './RecorderSheets';
export { ShotSheet } from './ShotSheet';
export { ShotPitch, ShotMap } from './ShotPitch';
export { useShotFlow } from './useShotFlow';
export { useAdvancedMode } from './useAdvancedMode';
export { ModeSwitch } from './ModeSwitch';
export { ExpulsionBanner } from './ExpulsionBanner';
export { PowerPlayBanner, askPowerPlay } from './PowerPlay';
export { StatsTable, ScrollableStatsTable } from './StatsTable';
export { LiveRotations } from './LiveRotations';
export { MatchStatsPanel } from './MatchStatsPanel';
export type { MatchStatsPanelProps, TeamStatsShape } from './MatchStatsPanel';
export { MatchPicker } from './MatchPicker';
