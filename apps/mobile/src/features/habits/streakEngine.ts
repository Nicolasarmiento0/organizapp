import type { HabitLogRecord, HabitRecord } from '@organiza/shared/schema';
import {
  computeHabitStreakStats,
  diffDaysBetweenKeys,
  getDayOfWeekFromDateKey,
  isHabitLogBridge,
  isHabitLogCompleted,
  isHabitPausedOnDate,
  isHabitScheduledOnDate,
  parseScheduledDays,
  shiftDateKey,
  type HabitStreakStats,
} from '@organiza/shared/habitStreak';

export {
  computeHabitStreakStats,
  getDayOfWeekFromDateKey,
  isHabitPausedOnDate,
  isHabitScheduledOnDate,
  parseScheduledDays,
  shiftDateKey,
  type HabitStreakStats,
};

export type HeatmapRangeDays = 30 | 90 | 180 | 365;

export interface RestShieldStats {
  available: number;
  max: number;
  usedLast30: number;
  nextShieldInCompletions: number;
}

export interface HeatmapCellData {
  dateKey: string;
  completedCount: number;
  scheduledCount: number;
  shieldCount: number;
  pausedCount: number;
  ratio: number;
  level: 0 | 1 | 2 | 3 | 4;
  hasShield: boolean;
  isAllPaused: boolean;
}

export interface HabitConsoleAnalytics {
  consistency30dPercent: number;
  weeklyDeltaPercent: number;
  perfectDays30d: number;
  bestHistoricalStreak: number;
  bestStreakHabitTitle: string;
  totalPoints: number;
}

export interface HabitWeeklyProgress {
  weekStartKey: string;
  weekEndKey: string;
  weekDateKeys: string[];
  completedThisWeek: number;
  completedDateKeys: string[];
  weeklyGoal: number | null;
  weekPoints: number;
  maxWeekPoints: number;
  goalMet: boolean;
  progressPercent: number;
}

export interface WeeklyScoreTotals {
  currentWeekScore: number;
  currentWeekMaxScore: number;
  totalAchievementScore: number;
  weeklyGoalsMetTotal: number;
}

export interface DayCompletionSnapshot {
  dateKey: string;
  completedCount: number;
  totalScheduled: number;
  percent: number;
  isDayComplete: boolean;
  perfectDayStreak: number;
}

const isCompletedLog = isHabitLogCompleted;
const isBridgeLog = isHabitLogBridge;

/**
 * Calcula los Escudos de Descanso disponibles (máx 3):
 * - Base de 2 escudos iniciales
 * - +1 escudo ganado cada 7 registros completados
 * - Menos los escudos usados en los últimos 30 días
 */
export function computeAvailableRestShields(
  allLogs: HabitLogRecord[],
  todayKey: string
): RestShieldStats {
  const activeLogs = allLogs.filter((l) => !l.deletedAt);
  const completedTotal = activeLogs.filter((l) => isCompletedLog(l)).length;
  const thirtyDaysAgo = shiftDateKey(todayKey, -30);

  const usedLast30 = activeLogs.filter(
    (l) =>
      l.status === 'rest_shield' &&
      l.dateKey >= thirtyDaysAgo &&
      l.dateKey <= todayKey
  ).length;

  const max = 3;
  const earned = 2 + Math.floor(completedTotal / 7);
  const available = Math.max(0, Math.min(max, earned - usedLast30));
  const nextShieldInCompletions = 7 - (completedTotal % 7);

  return {
    available,
    max,
    usedLast30,
    nextShieldInCompletions,
  };
}

/**
 * Construye las celdas de Heatmap de Consistencia para 30, 90, 180 o 365 días.
 */
export function buildHeatmapCells(
  habits: HabitRecord[],
  logs: HabitLogRecord[],
  days: HeatmapRangeDays,
  todayKey: string,
  filterHabitId?: string | null
): HeatmapCellData[] {
  const targetHabits = filterHabitId
    ? habits.filter((h) => h.id === filterHabitId && !h.deletedAt)
    : habits.filter((h) => !h.deletedAt && !h.isArchived);

  const scheduledSetByHabit = new Map<string, Set<number>>();
  for (const h of targetHabits) {
    scheduledSetByHabit.set(h.id, new Set(parseScheduledDays(h.scheduledDays)));
  }

  const logLookup = new Map<string, HabitLogRecord>();
  for (const log of logs) {
    if (!log.deletedAt) {
      logLookup.set(`${log.habitId}_${log.dateKey}`, log);
    }
  }

  const cells: HeatmapCellData[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dateKey = shiftDateKey(todayKey, -i);
    const dow = getDayOfWeekFromDateKey(dateKey);
    let scheduledCount = 0;
    let completedCount = 0;
    let shieldCount = 0;
    let pausedCount = 0;

    for (const habit of targetHabits) {
      const log = logLookup.get(`${habit.id}_${dateKey}`);
      const paused = isHabitPausedOnDate(habit, dateKey) || log?.status === 'paused';
      const scheduled = scheduledSetByHabit.get(habit.id)?.has(dow) ?? true;

      if (paused) {
        pausedCount += 1;
        continue;
      }

      if (log?.status === 'rest_shield') {
        shieldCount += 1;
        continue;
      }

      if (scheduled || isCompletedLog(log)) {
        scheduledCount += 1;
        if (isCompletedLog(log)) {
          completedCount += 1;
        }
      }
    }

    const ratio = scheduledCount > 0 ? completedCount / scheduledCount : 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (completedCount > 0) {
      if (ratio >= 1) level = 4;
      else if (ratio >= 0.67) level = 3;
      else if (ratio >= 0.34) level = 2;
      else level = 1;
    }

    cells.push({
      dateKey,
      completedCount,
      scheduledCount,
      shieldCount,
      pausedCount,
      ratio,
      level,
      hasShield: shieldCount > 0,
      isAllPaused:
        targetHabits.length > 0 &&
        pausedCount === targetHabits.length &&
        completedCount === 0,
    });
  }

  return cells;
}

function computeSliceConsistencyPercent(slice: HeatmapCellData[]): number {
  const scheduled = slice.reduce((sum, cell) => sum + cell.scheduledCount, 0);
  const completed = slice.reduce((sum, cell) => sum + cell.completedCount, 0);
  return scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
}

/**
 * Calcula las métricas de la Consola Tesla de Hábitos (consistencia 30D,
 * variación semanal, días perfectos, mejor racha histórica y puntos totales).
 */
export function computeConsoleAnalytics(
  habits: HabitRecord[],
  allLogs: HabitLogRecord[],
  todayKey: string
): HabitConsoleAnalytics {
  const activeHabits = habits.filter((h) => !h.deletedAt && !h.isArchived);
  const cells30 = buildHeatmapCells(activeHabits, allLogs, 30, todayKey);

  const consistency30dPercent = computeSliceConsistencyPercent(cells30);
  const last7Percent = computeSliceConsistencyPercent(cells30.slice(23, 30));
  const prev7Percent = computeSliceConsistencyPercent(cells30.slice(16, 23));
  const weeklyDeltaPercent = last7Percent - prev7Percent;

  const perfectDays30d = cells30.filter(
    (c) => c.scheduledCount > 0 && c.completedCount >= c.scheduledCount
  ).length;

  let bestHistoricalStreak = 0;
  let bestStreakHabitTitle = activeHabits[0]?.title ?? 'Sin hábitos';
  let totalStreakDays = 0;

  for (const habit of activeHabits) {
    const habitLogs = allLogs.filter(
      (l) => !l.deletedAt && l.habitId === habit.id
    );
    const stats = computeHabitStreakStats(habit, habitLogs, todayKey);
    const current = Math.max(habit.streak ?? 0, stats.currentStreak);
    const best = Math.max(habit.bestStreak ?? 0, stats.bestStreak, current);
    totalStreakDays += current;
    if (best > bestHistoricalStreak) {
      bestHistoricalStreak = best;
      bestStreakHabitTitle = habit.title;
    }
  }

  const todayCompleted = cells30[cells30.length - 1]?.completedCount ?? 0;
  const totalPoints = totalStreakDays * 10 + todayCompleted * 25;

  return {
    consistency30dPercent,
    weeklyDeltaPercent,
    perfectDays30d,
    bestHistoricalStreak,
    bestStreakHabitTitle,
    totalPoints,
  };
}

/**
 * Devuelve los 7 `dateKey` (`YYYY-MM-DD`) de Lunes a Domingo de la semana
 * a la que pertenece `referenceDateKey`.
 */
export function getWeekDateKeys(referenceDateKey: string): string[] {
  const dow = getDayOfWeekFromDateKey(referenceDateKey);
  const mondayOffset = (dow + 6) % 7;
  const mondayKey = shiftDateKey(referenceDateKey, -mondayOffset);
  return Array.from({ length: 7 }, (_, idx) => shiftDateKey(mondayKey, idx));
}

/**
 * Puntaje escalonado semanal para objetivos opcionales:
 * - 0 logros -> 0 pts
 * - Meta completa (>= weeklyGoal) -> 100 pts
 * - Parcial -> curva sub-lineal (ej. para meta 3: 1/3 -> 20 pts, 2/3 -> 48 pts, 3/3 -> 100 pts)
 */
export function computeWeeklyGoalPoints(
  completedCount: number,
  weeklyGoal: number
): number {
  if (weeklyGoal <= 0 || completedCount <= 0) return 0;
  if (completedCount >= weeklyGoal) return 100;
  return Math.round(Math.pow(completedCount / weeklyGoal, 1.25) * 80);
}

/**
 * Calcula el avance y puntaje de la semana para un hábito dado.
 */
export function computeHabitWeeklyProgress(
  habit: HabitRecord,
  logsForHabit: HabitLogRecord[],
  referenceDateKey: string
): HabitWeeklyProgress {
  const weekDateKeys = getWeekDateKeys(referenceDateKey);
  const weekStartKey = weekDateKeys[0]!;
  const weekEndKey = weekDateKeys[6]!;
  const weekSet = new Set(weekDateKeys);

  const completedDateKeys = logsForHabit
    .filter(
      (log) =>
        !log.deletedAt &&
        log.habitId === habit.id &&
        weekSet.has(log.dateKey) &&
        isCompletedLog(log)
    )
    .map((log) => log.dateKey)
    .sort();

  const uniqueCompleted = Array.from(new Set(completedDateKeys));
  const completedThisWeek = uniqueCompleted.length;
  const weeklyGoal =
    habit.weeklyGoal && habit.weeklyGoal > 0 ? habit.weeklyGoal : null;
  const weekPoints = weeklyGoal
    ? computeWeeklyGoalPoints(completedThisWeek, weeklyGoal)
    : 0;
  const maxWeekPoints = weeklyGoal ? 100 : 0;
  const goalMet = weeklyGoal ? completedThisWeek >= weeklyGoal : false;
  const progressPercent = weeklyGoal
    ? Math.min(100, Math.round((completedThisWeek / weeklyGoal) * 100))
    : 0;

  return {
    weekStartKey,
    weekEndKey,
    weekDateKeys,
    completedThisWeek,
    completedDateKeys: uniqueCompleted,
    weeklyGoal,
    weekPoints,
    maxWeekPoints,
    goalMet,
    progressPercent,
  };
}

/**
 * Agrega el puntaje semanal actual y el acumulado histórico real
 * (sin tope de 12 semanas) para alimentar las insignias de cumplimiento (hasta 3.000+ pts).
 */
export function computeWeeklyScoreTotals(
  habits: HabitRecord[],
  allLogs: HabitLogRecord[],
  todayKey: string
): WeeklyScoreTotals {
  const activeHabits = habits.filter((h) => !h.deletedAt && !h.isArchived);
  const activeLogs = allLogs.filter((l) => !l.deletedAt);

  let currentWeekScore = 0;
  let currentWeekMaxScore = 0;
  let totalAchievementScore = 0;
  let weeklyGoalsMetTotal = 0;

  for (const habit of activeHabits) {
    const habitLogs = activeLogs.filter((l) => l.habitId === habit.id);

    if (habit.weeklyGoal && habit.weeklyGoal > 0) {
      const current = computeHabitWeeklyProgress(habit, habitLogs, todayKey);
      currentWeekScore += current.weekPoints;
      currentWeekMaxScore += current.maxWeekPoints;

      // Agrupar todos los logs completados históricos por inicio de semana (Lunes)
      const completedByWeek = new Map<string, Set<string>>();
      for (const log of habitLogs) {
        if (!isCompletedLog(log) || log.dateKey > todayKey) continue;
        const weekStartKey = getWeekDateKeys(log.dateKey)[0]!;
        let daysSet = completedByWeek.get(weekStartKey);
        if (!daysSet) {
          daysSet = new Set<string>();
          completedByWeek.set(weekStartKey, daysSet);
        }
        daysSet.add(log.dateKey);
      }

      for (const daysSet of completedByWeek.values()) {
        const completedInWeek = daysSet.size;
        totalAchievementScore += computeWeeklyGoalPoints(
          completedInWeek,
          habit.weeklyGoal
        );
        if (completedInWeek >= habit.weeklyGoal) {
          weeklyGoalsMetTotal += 1;
        }
      }
    } else {
      const uniqueCompletedDates = new Set<string>();
      for (const log of habitLogs) {
        if (isCompletedLog(log) && log.dateKey <= todayKey) {
          uniqueCompletedDates.add(log.dateKey);
        }
      }
      totalAchievementScore += uniqueCompletedDates.size * 15;
    }
  }

  return {
    currentWeekScore,
    currentWeekMaxScore,
    totalAchievementScore,
    weeklyGoalsMetTotal,
  };
}

/**
 * Calcula el estado de cumplimiento del día (`dateKey`) y la racha consecutiva
 * de días al 100% ("Días Perfectos seguidos") para activar el Nivel 2 (Streak Ignition + Odómetro).
 */
export function computeDayCompletionSnapshot(
  habits: HabitRecord[],
  allLogs: HabitLogRecord[],
  dateKey: string
): DayCompletionSnapshot {
  const activeHabits = habits.filter((h) => !h.deletedAt && !h.isArchived);
  const activeLogs = allLogs.filter((l) => !l.deletedAt);

  const scheduledSetByHabit = new Map<string, Set<number>>();
  for (const h of activeHabits) {
    scheduledSetByHabit.set(h.id, new Set(parseScheduledDays(h.scheduledDays)));
  }

  const logLookup = new Map<string, HabitLogRecord>();
  let earliestDateKey: string | null = null;
  for (const log of activeLogs) {
    logLookup.set(`${log.habitId}_${log.dateKey}`, log);
    if (!earliestDateKey || log.dateKey < earliestDateKey) {
      earliestDateKey = log.dateKey;
    }
  }

  const evaluateDate = (targetKey: string) => {
    const dow = getDayOfWeekFromDateKey(targetKey);
    let scheduledCount = 0;
    let completedCount = 0;

    for (const habit of activeHabits) {
      const log = logLookup.get(`${habit.id}_${targetKey}`);
      const paused =
        isHabitPausedOnDate(habit, targetKey) || log?.status === 'paused';
      if (paused) continue;

      if (log?.status === 'rest_shield') continue;

      const scheduled = scheduledSetByHabit.get(habit.id)?.has(dow) ?? true;
      if (scheduled) {
        scheduledCount += 1;
        if (isCompletedLog(log)) {
          completedCount += 1;
        }
      }
    }

    return { scheduledCount, completedCount };
  };

  const todayEval = evaluateDate(dateKey);
  const percent =
    todayEval.scheduledCount > 0
      ? Math.round((todayEval.completedCount / todayEval.scheduledCount) * 100)
      : 0;
  const isDayComplete =
    todayEval.scheduledCount > 0 &&
    todayEval.completedCount >= todayEval.scheduledCount;

  const earliestDiff = earliestDateKey
    ? diffDaysBetweenKeys(earliestDateKey, dateKey)
    : 60;
  const lookbackDays = Math.min(3650, Math.max(60, earliestDiff + 2));

  let perfectDayStreak = 0;
  for (let offset = 0; offset < lookbackDays; offset++) {
    const cursorKey = shiftDateKey(dateKey, -offset);
    const { scheduledCount, completedCount } = evaluateDate(cursorKey);

    if (scheduledCount === 0) {
      continue;
    }

    if (completedCount >= scheduledCount) {
      perfectDayStreak += 1;
      continue;
    }

    // Período de gracia para el día de referencia mientras está en curso
    if (offset === 0) {
      continue;
    }

    break;
  }

  return {
    dateKey,
    completedCount: todayEval.completedCount,
    totalScheduled: todayEval.scheduledCount,
    percent,
    isDayComplete,
    perfectDayStreak,
  };
}
