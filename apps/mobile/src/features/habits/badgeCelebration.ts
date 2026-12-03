import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { localStore } from '../../db/client';
import {
  BADGE_TIER_META,
  computeHabitBadges,
  type HabitBadgeProgress,
} from './badgesEngine';
import { computeDayCompletionSnapshot } from './streakEngine';

export type BadgeCelebrationKind =
  | 'habit_step'
  | 'habit_complete'
  | 'day_perfect'
  | 'unlock';

export type HabitHapticLevel =
  | 'step'
  | 'habit_complete'
  | 'day_perfect'
  | 'unlock';

export interface BadgeCelebrationEvent {
  id: number;
  kind: BadgeCelebrationKind;
  newlyUnlocked: HabitBadgeProgress[];
  confettiColors: readonly string[];
  habitId?: string;
  previousDayStreak?: number;
  nextDayStreak?: number;
  isReplay?: boolean;
}

export interface HabitSaveBeforeSnapshot {
  unlockedBadgeIds: Set<string>;
  wasDayComplete: boolean;
  previousPerfectDayStreak: number;
}

type CelebrationListener = (event: BadgeCelebrationEvent) => void;

/** Paleta de chispas para Nivel 2 (100% del día): Dorado + Esmeralda + Coral */
export const DAY_PERFECT_SPARK_COLORS: readonly string[] = [
  '#D4A054',
  '#3FB984',
  '#059669',
  '#FA6B6B',
];

const DEFAULT_UNLOCK_CONFETTI_COLORS: readonly string[] = [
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
        const candidate =
          (mod as unknown as { default?: ConfettiFn }).default ??
          (mod as unknown as ConfettiFn);
        return typeof candidate === 'function' ? candidate : null;
      })
      .catch(() => null);
  }
  return confettiLoader;
}

/**
 * Respuesta háptica escalada por importancia del evento (iOS/Android via expo-haptics, Web via navigator.vibrate).
 */
export function triggerHabitHaptic(level: HabitHapticLevel): void {
  if (Platform.OS === 'web') {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        if (level === 'unlock') navigator.vibrate([24, 48, 36]);
        else if (level === 'day_perfect') navigator.vibrate([18, 36, 24]);
        else if (level === 'habit_complete') navigator.vibrate([12, 26, 14]);
        else navigator.vibrate(10);
      } catch {
        // Ignorar en navegadores que restringen vibración sin gesto
      }
    }
    return;
  }

  try {
    if (level === 'unlock') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }, 110);
      return;
    }

    if (level === 'day_perfect') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }, 95);
      return;
    }

    if (level === 'habit_complete') {
      // Doble toque táctil satisfactorio al llegar al 100% de un hábito
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }

    // Progreso parcial (cuantitativo +1 / toggle reverso)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Ignorar en dispositivos sin motor háptico
  }
}

/** Alias de compatibilidad para llamadas previas */
export function triggerStreakHaptic(kind: 'save' | 'unlock'): void {
  triggerHabitHaptic(kind === 'unlock' ? 'unlock' : 'habit_complete');
}

/**
 * Dispara `canvas-confetti` en Web reservado para Nivel 3 (desbloqueo de insignia o replay).
 */
export async function fireWebConfetti(
  kind: 'unlock' | 'streak' = 'unlock',
  colors: readonly string[] = DEFAULT_UNLOCK_CONFETTI_COLORS
): Promise<void> {
  if (Platform.OS !== 'web') return;
  const confetti = await getWebConfetti();
  if (!confetti) return;

  const palette = [...colors];
  if (kind === 'streak') {
    void confetti({
      particleCount: 32,
      spread: 58,
      startVelocity: 34,
      gravity: 1.05,
      ticks: 145,
      origin: { x: 0.5, y: 0.68 },
      colors: palette,
      zIndex: 9999,
      disableForReducedMotion: true,
    });
    return;
  }

  // Ráfaga principal + cañones laterales al desbloquear una insignia (Nivel 3)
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

export function captureHabitSaveSnapshot(
  todayKey: string
): HabitSaveBeforeSnapshot {
  const habits = localStore.getHabits();
  const logs = localStore.getAllHabitLogs();
  const summary = computeHabitBadges(habits, logs, todayKey);
  const daySnap = computeDayCompletionSnapshot(habits, logs, todayKey);

  return {
    unlockedBadgeIds: new Set(
      summary.badges.filter((b) => b.unlocked).map((b) => b.id)
    ),
    wasDayComplete: daySnap.isDayComplete,
    previousPerfectDayStreak: daySnap.perfectDayStreak,
  };
}

export function celebrateAfterHabitLogSave(
  todayKey: string,
  before: HabitSaveBeforeSnapshot | Set<string>,
  didCompleteHabit: boolean,
  options?: { habitId?: string; isStepIncrement?: boolean }
): HabitBadgeProgress[] {
  const beforeUnlockedIds =
    before instanceof Set ? before : before.unlockedBadgeIds;
  const wasDayComplete = before instanceof Set ? false : before.wasDayComplete;
  const previousDayStreak =
    before instanceof Set ? 0 : before.previousPerfectDayStreak;

  const habits = localStore.getHabits();
  const logs = localStore.getAllHabitLogs();
  const afterSummary = computeHabitBadges(habits, logs, todayKey);
  const afterDaySnap = computeDayCompletionSnapshot(habits, logs, todayKey);

  const newlyUnlocked = afterSummary.badges.filter(
    (b) => b.unlocked && !beforeUnlockedIds.has(b.id)
  );
  const didReachPerfectDay = !wasDayComplete && afterDaySnap.isDayComplete;

  // Nivel 2: Alcanzar 100% de los hábitos programados del día -> Micro-Chispas + Streak Ignition + Odómetro
  if (didReachPerfectDay) {
    triggerHabitHaptic('day_perfect');
    emitCelebration({
      kind: 'day_perfect',
      newlyUnlocked: [],
      confettiColors: DAY_PERFECT_SPARK_COLORS,
      habitId: options?.habitId,
      previousDayStreak,
      nextDayStreak: afterDaySnap.perfectDayStreak,
    });
  } else if (didCompleteHabit) {
    // Nivel 1B: Hábito individual completado (sin confeti global; animación vive en la tarjeta)
    triggerHabitHaptic('habit_complete');
    emitCelebration({
      kind: 'habit_complete',
      newlyUnlocked: [],
      confettiColors: DAY_PERFECT_SPARK_COLORS,
      habitId: options?.habitId,
    });
  } else if (options?.isStepIncrement) {
    // Nivel 1A: Incremento parcial en hábito cuantitativo
    triggerHabitHaptic('step');
    emitCelebration({
      kind: 'habit_step',
      newlyUnlocked: [],
      confettiColors: DAY_PERFECT_SPARK_COLORS,
      habitId: options?.habitId,
    });
  }

  // Nivel 3: Desbloqueo de insignia -> Modal 3D + Confeti + Háptica máxima
  if (newlyUnlocked.length > 0) {
    const primaryTier = newlyUnlocked[0]!.tier;
    const colors = BADGE_TIER_META[primaryTier].confettiColors;
    const dispatchUnlock = () => {
      triggerHabitHaptic('unlock');
      void fireWebConfetti('unlock', colors);
      emitCelebration({
        kind: 'unlock',
        newlyUnlocked,
        confettiColors: colors,
        habitId: options?.habitId,
      });
    };

    // Si también acaba de cerrar el 100% del día, dar 380ms para apreciar las chispas y el odómetro antes del modal
    if (didReachPerfectDay) {
      setTimeout(dispatchUnlock, 380);
    } else {
      dispatchUnlock();
    }
    return newlyUnlocked;
  }

  return [];
}

export function replayBadgeCelebration(badge: HabitBadgeProgress): void {
  if (!badge.unlocked) return;
  const colors = BADGE_TIER_META[badge.tier].confettiColors;
  triggerHabitHaptic('unlock');
  void fireWebConfetti('unlock', colors);
  emitCelebration({
    kind: 'unlock',
    newlyUnlocked: [badge],
    confettiColors: colors,
    isReplay: true,
  });
}

export function previewDayPerfectCelebration(currentDayStreak: number): void {
  triggerHabitHaptic('day_perfect');
  emitCelebration({
    kind: 'day_perfect',
    newlyUnlocked: [],
    confettiColors: DAY_PERFECT_SPARK_COLORS,
    previousDayStreak: Math.max(0, currentDayStreak - 1),
    nextDayStreak: currentDayStreak,
    isReplay: true,
  });
}
