import type { HabitLogRecord, HabitRecord } from './schema';

export interface HabitStreakStats {
  currentStreak: number;
  bestStreak: number;
}

/**
 * Desplaza una fecha `YYYY-MM-DD` en calendario gregoriano usando UTC puro
 * para evitar deriva por zona horaria o cambios de horario (DST) tanto en
 * Cloudflare Workers como en dispositivos móviles/web.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return dateKey;
  }
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Devuelve el día de la semana (`0 = Dom .. 6 = Sáb`) para un `dateKey` (`YYYY-MM-DD`).
 */
export function getDayOfWeekFromDateKey(dateKey: string): number {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date().getUTCDay();
  }
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function parseScheduledDays(raw?: string | null): number[] {
  if (!raw) return [0, 1, 2, 3, 4, 5, 6];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (n): n is number =>
          typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6
      );
      if (valid.length > 0) {
        return Array.from(new Set(valid)).sort((a, b) => a - b);
      }
    }
  } catch {
    // Fallback a todos los días si el JSON está corrupto
  }
  return [0, 1, 2, 3, 4, 5, 6];
}

export function isHabitScheduledOnDate(
  habit: Pick<HabitRecord, 'scheduledDays'>,
  dateKey: string
): boolean {
  const day = getDayOfWeekFromDateKey(dateKey);
  return parseScheduledDays(habit.scheduledDays).includes(day);
}

export function isHabitPausedOnDate(
  habit: Pick<HabitRecord, 'isPaused' | 'pausedUntil'>,
  dateKey: string
): boolean {
  if (!habit.isPaused) return false;
  if (!habit.pausedUntil) return true;
  return dateKey <= habit.pausedUntil;
}

export function isHabitLogCompleted(log?: HabitLogRecord): boolean {
  if (!log || log.deletedAt) return false;
  return log.status === 'completed' || Boolean(log.isCompleted);
}

export function isHabitLogBridge(log?: HabitLogRecord): boolean {
  if (!log || log.deletedAt) return false;
  return log.status === 'rest_shield' || log.status === 'paused';
}

export function diffDaysBetweenKeys(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 365;
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

/**
 * Calcula la racha actual y la mejor racha histórica de un hábito respetando:
 * - Días no programados (turnos rotativos / L-V)
 * - Modo Pausa
 * - Escudo de Descanso (`rest_shield`)
 * - Período de gracia para el día de referencia (`offset === 0`)
 * Soporta historiales multianuales (hasta 10 años / 3650 días).
 */
export function computeHabitStreakStats(
  habit: Pick<HabitRecord, 'id' | 'scheduledDays' | 'isPaused' | 'pausedUntil' | 'bestStreak'>,
  logsForHabit: HabitLogRecord[],
  referenceDateKey: string
): HabitStreakStats {
  const logByDate = new Map<string, HabitLogRecord>();
  let earliestDateKey: string | null = null;
  for (const log of logsForHabit) {
    if (!log.deletedAt && log.habitId === habit.id) {
      logByDate.set(log.dateKey, log);
      if (!earliestDateKey || log.dateKey < earliestDateKey) {
        earliestDateKey = log.dateKey;
      }
    }
  }

  const earliestDiff = earliestDateKey
    ? diffDaysBetweenKeys(earliestDateKey, referenceDateKey)
    : 365;
  const lookbackDays = Math.min(3650, Math.max(365, earliestDiff + 2));
  const scheduledDaysSet = new Set(parseScheduledDays(habit.scheduledDays));

  let currentStreak = 0;
  for (let offset = 0; offset < lookbackDays; offset += 1) {
    const dateKey = shiftDateKey(referenceDateKey, -offset);
    const log = logByDate.get(dateKey);
    const scheduled = scheduledDaysSet.has(getDayOfWeekFromDateKey(dateKey));
    const paused = isHabitPausedOnDate(habit, dateKey);

    if (isHabitLogCompleted(log)) {
      currentStreak += 1;
      continue;
    }

    if (isHabitLogBridge(log) || paused || !scheduled) {
      continue;
    }

    // Día actual en curso (período de gracia hasta que termine el día)
    if (offset === 0) {
      continue;
    }

    break;
  }

  // Cálculo de mejor racha histórica en toda la ventana de historial
  let running = 0;
  let historicalBest = 0;
  for (let offset = lookbackDays - 1; offset >= 0; offset -= 1) {
    const dateKey = shiftDateKey(referenceDateKey, -offset);
    const log = logByDate.get(dateKey);
    const scheduled = scheduledDaysSet.has(getDayOfWeekFromDateKey(dateKey));
    const paused = isHabitPausedOnDate(habit, dateKey);

    if (isHabitLogCompleted(log)) {
      running += 1;
      if (running > historicalBest) {
        historicalBest = running;
      }
      continue;
    }

    if (isHabitLogBridge(log) || paused || !scheduled) {
      continue;
    }

    if (offset === 0) {
      continue;
    }

    running = 0;
  }

  const bestStreak = Math.max(habit.bestStreak ?? 0, historicalBest, currentStreak);
  return { currentStreak, bestStreak };
}
