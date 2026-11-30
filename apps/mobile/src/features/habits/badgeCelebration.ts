import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { localStore } from '../../db/client';
import {
  BADGE_TIER_META,
  computeHabitBadges,
  type HabitBadgeProgress,
} from './badgesEngine';

export type BadgeCelebrationKind = 'streak' | 'unlock';

export interface BadgeCelebrationEvent {
  id: number;
  kind: BadgeCelebrationKind;
  newlyUnlocked: HabitBadgeProgress[];
  confettiColors: readonly string[];
  isReplay?: boolean;
}

type CelebrationListener = (event: BadgeCelebrationEvent) => void;

const DEFAULT_STREAK_CONFETTI_COLORS: readonly string[] = [
  '#FA6B6B',
  '#3FB984',
  '#D4A054',
  '#F5F7FA',
];

const listeners = new Set<CelebrationListener>();
let nextEventId = 1;

type ConfettiFn = (options?: {
  particleCount?: number;
  angle?: number;
  spread?: number;
  startVelocity?: number;
  decay?: number;
  gravity?: number;
  ticks?: number;
  origin?: { x?: number; y?: number };
  colors?: string[];
  zIndex?: number;
  disableForReducedMotion?: boolean;
}) => Promise<null> | null;

let confettiLoader: Promise<ConfettiFn | null> | null = null;

async function getWebConfetti(): Promise<ConfettiFn | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }
  if (!confettiLoader) {
    confettiLoader = import('canvas-confetti')
      .then((mod) => {
        const candidate = (mod as unknown as { default?: ConfettiFn }).default ?? (mod as unknown as ConfettiFn);
        return typeof candidate === 'function' ? candidate : null;
      })
      .catch(() => null);
  }
  return confettiLoader;
}

export function triggerStreakHaptic(kind: 'save' | 'unlock'): void {
  if (Platform.OS === 'web') {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(kind === 'unlock' ? [24, 48, 36] : 16);
      } catch {
        // Ignorar en navegadores que restringen vibración sin gesto
      }
    }
    return;
  }

  if (kind === 'unlock') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }, 110);
    return;
  }

  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}

export async function fireWebConfetti(
  kind: BadgeCelebrationKind,
  colors: readonly string[] = DEFAULT_STREAK_CONFETTI_COLORS
): Promise<void> {
  if (Platform.OS !== 'web') return;
  const confetti = await getWebConfetti();
  if (!confetti) return;

  const palette = [...colors];
  if (kind === 'streak') {
    void confetti({
      particleCount: 38,
      spread: 64,
      startVelocity: 36,
      gravity: 1.05,
      ticks: 160,
      origin: { x: 0.5, y: 0.72 },
      colors: palette,
      zIndex: 9999,
      disableForReducedMotion: true,
    });
    return;
  }

  // Ráfaga principal + cañones laterales al desbloquear una insignia
  void confetti({
    particleCount: 72,
    spread: 86,
    startVelocity: 46,
    ticks: 210,
    origin: { x: 0.5, y: 0.58 },
    colors: palette,
    zIndex: 9999,
    disableForReducedMotion: true,
  });

  setTimeout(() => {
    void confetti({
      particleCount: 42,
      angle: 60,
      spread: 58,
      startVelocity: 42,
      origin: { x: 0.14, y: 0.68 },
      colors: palette,
      zIndex: 9999,
      disableForReducedMotion: true,
    });
    void confetti({
      particleCount: 42,
      angle: 120,
      spread: 58,
      startVelocity: 42,
      origin: { x: 0.86, y: 0.68 },
      colors: palette,
      zIndex: 9999,
      disableForReducedMotion: true,
    });
  }, 130);
}

export function subscribeBadgeCelebrations(
  listener: CelebrationListener
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitCelebration(event: Omit<BadgeCelebrationEvent, 'id'>): void {
  const payload: BadgeCelebrationEvent = {
    ...event,
    id: nextEventId++,
  };
  for (const listener of listeners) {
    listener(payload);
  }
}

export function captureUnlockedBadgeIds(todayKey: string): Set<string> {
  const summary = computeHabitBadges(
    localStore.getHabits(),
    localStore.getAllHabitLogs(),
    todayKey
  );
  return new Set(summary.badges.filter((b) => b.unlocked).map((b) => b.id));
}

export function celebrateAfterHabitLogSave(
  todayKey: string,
  beforeUnlockedIds: Set<string>,
  didCompleteLog: boolean
): HabitBadgeProgress[] {
  const afterSummary = computeHabitBadges(
    localStore.getHabits(),
    localStore.getAllHabitLogs(),
    todayKey
  );
  const newlyUnlocked = afterSummary.badges.filter(
    (b) => b.unlocked && !beforeUnlockedIds.has(b.id)
  );

  if (newlyUnlocked.length > 0) {
    const primaryTier = newlyUnlocked[0]!.tier;
    const colors = BADGE_TIER_META[primaryTier].confettiColors;
    triggerStreakHaptic('unlock');
    void fireWebConfetti('unlock', colors);
    emitCelebration({
      kind: 'unlock',
      newlyUnlocked,
      confettiColors: colors,
    });
    return newlyUnlocked;
  }

  if (didCompleteLog) {
    triggerStreakHaptic('save');
    void fireWebConfetti('streak', DEFAULT_STREAK_CONFETTI_COLORS);
    emitCelebration({
      kind: 'streak',
      newlyUnlocked: [],
      confettiColors: DEFAULT_STREAK_CONFETTI_COLORS,
    });
  }

  return [];
}

export function replayBadgeCelebration(badge: HabitBadgeProgress): void {
  if (!badge.unlocked) return;
  const colors = BADGE_TIER_META[badge.tier].confettiColors;
  triggerStreakHaptic('unlock');
  void fireWebConfetti('unlock', colors);
  emitCelebration({
    kind: 'unlock',
    newlyUnlocked: [badge],
    confettiColors: colors,
    isReplay: true,
  });
}
