export {
  shiftDateKey,
  getDayOfWeekFromDateKey,
  getWeekDateKeys,
  parseScheduledDays,
  isHabitScheduledOnDate,
  isHabitPausedOnDate,
  computeHabitStreakStats,
  computeAvailableRestShields,
  computeWeeklyGoalPoints,
  computeHabitWeeklyProgress,
  computeWeeklyScoreTotals,
  computeDayCompletionSnapshot,
  buildHeatmapCells,
  computeConsoleAnalytics,
  type HabitStreakStats,
  type RestShieldStats,
  type HeatmapCellData,
  type HeatmapRangeDays,
  type HabitConsoleAnalytics,
  type HabitWeeklyProgress,
  type WeeklyScoreTotals,
  type DayCompletionSnapshot,
} from './streakEngine';
export {
  HABIT_ICON_OPTIONS,
  resolveHabitIcon,
  resolveHabitIconPair,
  type HabitIconOption,
  type HabitIconPair,
} from './habitIcons';
export {
  useHabitsManager,
  type EnrichedHabitItem,
  type UpsertHabitInput,
} from './useHabitsManager';
export { HabitEditorSheet, type HabitEditorSheetProps } from './HabitEditorSheet';
export {
  BinaryHabitDayPickerModal,
  type BinaryHabitDayPickerModalProps,
} from './BinaryHabitDayPickerModal';
export { TeslaBatteryMeter, type TeslaBatteryMeterProps } from './TeslaBatteryMeter';
export { HabitCard, type HabitCardProps } from './HabitCard';
export {
  DashboardHabitMiniRow,
  type DashboardHabitMiniRowProps,
} from './DashboardHabitMiniRow';
export {
  HabitHeatmapConsole,
  type HabitHeatmapConsoleProps,
} from './HabitHeatmapConsole';
export { HabitKpiGrid, type HabitKpiGridProps } from './HabitKpiGrid';
export {
  BADGE_TIER_META,
  computeHabitBadges,
  formatSpanishInt,
  type HabitBadgeIconName,
  type HabitBadgeCategory,
  type HabitBadgeTier,
  type HabitBadgeTierMeta,
  type HabitBadgeProgress,
  type BadgesSummary,
} from './badgesEngine';
export { BADGE_3D_ASSETS, resolveBadgeAsset } from './badgeAssets';
export {
  AnimatedBadgeMedallion,
  type AnimatedBadgeMedallionProps,
} from './AnimatedBadgeMedallion';
export {
  DAY_PERFECT_SPARK_COLORS,
  captureHabitSaveSnapshot,
  captureUnlockedBadgeIds,
  celebrateAfterHabitLogSave,
  fireWebConfetti,
  previewDayPerfectCelebration,
  replayBadgeCelebration,
  subscribeBadgeCelebrations,
  triggerHabitHaptic,
  triggerStreakHaptic,
  type BadgeCelebrationEvent,
  type BadgeCelebrationKind,
  type HabitHapticLevel,
  type HabitSaveBeforeSnapshot,
} from './badgeCelebration';
export { BadgeCelebrationHost } from './BadgeUnlockModal';
export {
  HabitBadgesPanel,
  resolveBadgeIcon,
  type HabitBadgesPanelProps,
} from './HabitBadgesPanel';
export {
  LiquidShimmerOverlay,
  type LiquidShimmerOverlayProps,
} from './animations/LiquidShimmerOverlay';
export {
  AnimatedStrikethroughText,
  type AnimatedStrikethroughTextProps,
} from './animations/AnimatedStrikethroughText';
export {
  TeslaChargeRing,
  type TeslaChargeRingProps,
} from './animations/TeslaChargeRing';
export {
  SpringMorphIcon,
  type SpringMorphIconProps,
} from './animations/SpringMorphIcon';
export {
  LiquidFillButton,
  type LiquidFillButtonProps,
} from './animations/LiquidFillButton';
export {
  MicroSparksBurst,
  type MicroSparksBurstProps,
} from './animations/MicroSparksBurst';
export {
  StreakOdometer,
  type StreakOdometerProps,
} from './animations/StreakOdometer';
