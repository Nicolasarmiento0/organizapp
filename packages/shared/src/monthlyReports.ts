import type {
  HabitLogRecord,
  HabitRecord,
  MonthlyReportRecord,
  TaskRecord,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
  WorkBlockRecord,
  WorkBlockType,
} from './schema';
import { getChileHolidaysMapForRange } from './chileHolidays';
import {
  getDayOfWeekFromDateKey,
  isHabitLogCompleted,
  isHabitPausedOnDate,
  parseScheduledDays,
} from './habitStreak';
import {
  doesWorkBlockCoverDate,
  isIsoDateKey,
  resolveEffectiveEndDateKey,
} from './shiftInitials';

export const DEFAULT_MONTHLY_REPORT_TIMEZONE = 'America/Santiago';

export const MONTHLY_REPORT_MONTHS_LONG_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const MONTHLY_REPORT_MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export interface WorkedHolidayEntry {
  dateKey: string;
  name: string;
  shortName: string;
  irrenunciable: boolean;
  shiftTitle: string;
}

export interface MonthlyReportEventHighlight {
  title: string;
  dateKey: string;
  endDateKey: string | null;
  blockType: WorkBlockType;
  occurrences: number;
}

export interface MonthlyReportHabitBreakdown {
  habitId: string;
  title: string;
  completed: number;
  scheduled: number;
  percent: number;
}

export interface MonthlyReportEvaluationItem {
  title: string;
  courseName: string;
  status: UniversityEvaluationStatus;
  endDate: string;
}

export interface MonthlyReportDetails {
  workedHolidays: WorkedHolidayEntry[];
  totalHolidaysInMonth: number;
  workShiftsCount: number;
  restDaysCount: number;
  eventHighlights: MonthlyReportEventHighlight[];
  habitsPerfectDays: number;
  habitsEvaluatedDays: number;
  habitsActiveCount: number;
  habitBreakdown: MonthlyReportHabitBreakdown[];
  evaluations: MonthlyReportEvaluationItem[];
  remindersPending: number;
  evaluatedThroughDateKey: string;
}

export interface MonthlyReportInputData {
  userId: string;
  monthKey: string; // YYYY-MM
  asOfDateKey?: string; // YYYY-MM-DD (default: cutoffDateKey)
  timeZone?: string;
  workBlocks: WorkBlockRecord[];
  habits: HabitRecord[];
  habitLogs: HabitLogRecord[];
  tasks: TaskRecord[];
  universityCourses: UniversityCourseRecord[];
  universityEvaluations: UniversityEvaluationRecord[];
}

export interface ComputedMonthlyReport {
  id: string;
  userId: string;
  monthKey: string;
  cutoffDateKey: string;
  workedHolidaysCount: number;
  eventsCount: number;
  habitsCompletionPercent: number;
  habitsCompletedCount: number;
  habitsScheduledCount: number;
  evaluationsCompleted: number;
  evaluationsTotal: number;
  remindersCompleted: number;
  remindersTotal: number;
  summaryText: string;
  details: MonthlyReportDetails;
  detailsJson: string;
}

export interface MonthlyReportDueCheck {
  due: boolean;
  monthKey: string;
  cutoffDateKey: string;
  cutoffDay: number;
}

export interface NextMonthlyReportInfo {
  monthKey: string;
  cutoffDateKey: string;
  cutoffDay: number;
  shortDateLabel: string; // ej. '30 dic' o '28 feb'
  monthLongLabel: string; // ej. 'Diciembre 2026'
}

const EVENT_BLOCK_TYPES: ReadonlySet<WorkBlockType> = new Set([
  'personal',
  'meeting',
  'deep_work',
]);

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

export function buildMonthlyReportId(userId: string, monthKey: string): string {
  return `${userId}_${monthKey}`;
}

/**
 * Día de corte mensual según regla de negocio:
 * - Febrero -> día 28
 * - Todos los demás meses -> día 30
 */
export function getMonthlyReportCutoffDay(month1Based: number): number {
  return month1Based === 2 ? 28 : 30;
}

export function getDaysInCalendarMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function getMonthlyReportCutoffDateKey(
  year: number,
  month1Based: number
): string {
  const cutoffDay = getMonthlyReportCutoffDay(month1Based);
  return `${year}-${pad2(month1Based)}-${pad2(cutoffDay)}`;
}

export function parseMonthKey(
  monthKey: string
): { year: number; month1Based: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month1Based = Number(m[2]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month1Based) ||
    month1Based < 1 ||
    month1Based > 12
  ) {
    return null;
  }
  return { year, month1Based };
}

export function formatMonthKeyLongEs(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;
  const monthName =
    MONTHLY_REPORT_MONTHS_LONG_ES[parsed.month1Based - 1] ?? 'Mes';
  return `${monthName} ${parsed.year}`;
}

export function formatMonthKeyShortEs(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;
  const shortName =
    MONTHLY_REPORT_MONTHS_SHORT_ES[parsed.month1Based - 1] ?? '';
  const capitalized = shortName.charAt(0).toUpperCase() + shortName.slice(1);
  return `${capitalized} ${parsed.year}`;
}

export function formatShortDateKeyEs(dateKey: string): string {
  if (!isIsoDateKey(dateKey)) return dateKey;
  const [, mStr, dStr] = dateKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const dayNum = Number(dStr) || 1;
  return `${dayNum} ${MONTHLY_REPORT_MONTHS_SHORT_ES[mIdx] ?? ''}`.trim();
}

/**
 * Determina si una fecha local (`YYYY-MM-DD`) ya alcanzó o superó el día de corte
 * del mes en curso (30 de cada mes, 28 en febrero).
 */
export function isMonthlyReportDueForDate(
  localDateKey: string
): MonthlyReportDueCheck {
  if (!isIsoDateKey(localDateKey)) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const cutoffDay = getMonthlyReportCutoffDay(m);
    const monthKey = `${y}-${pad2(m)}`;
    return {
      due: now.getDate() >= cutoffDay,
      monthKey,
      cutoffDateKey: `${monthKey}-${pad2(cutoffDay)}`,
      cutoffDay,
    };
  }

  const [yStr, mStr, dStr] = localDateKey.split('-');
  const year = Number(yStr);
  const month1Based = Number(mStr);
  const day = Number(dStr);
  const cutoffDay = getMonthlyReportCutoffDay(month1Based);
  const monthKey = `${year}-${pad2(month1Based)}`;
  const cutoffDateKey = `${monthKey}-${pad2(cutoffDay)}`;

  return {
    due: day >= cutoffDay,
    monthKey,
    cutoffDateKey,
    cutoffDay,
  };
}

/**
 * Devuelve la información de la próxima fecha de generación de reporte mensual
 * a partir de `localDateKey` (`YYYY-MM-DD`).
 */
export function getNextMonthlyReportInfo(
  localDateKey: string
): NextMonthlyReportInfo {
  const check = isMonthlyReportDueForDate(localDateKey);
  const parsed = parseMonthKey(check.monthKey);
  let targetYear = parsed?.year ?? new Date().getFullYear();
  let targetMonth = parsed?.month1Based ?? new Date().getMonth() + 1;

  if (check.due) {
    if (targetMonth === 12) {
      targetYear += 1;
      targetMonth = 1;
    } else {
      targetMonth += 1;
    }
  }

  const cutoffDay = getMonthlyReportCutoffDay(targetMonth);
  const monthKey = `${targetYear}-${pad2(targetMonth)}`;
  const cutoffDateKey = `${monthKey}-${pad2(cutoffDay)}`;
  return {
    monthKey,
    cutoffDateKey,
    cutoffDay,
    shortDateLabel: formatShortDateKeyEs(cutoffDateKey),
    monthLongLabel: formatMonthKeyLongEs(monthKey),
  };
}

/**
 * Convierte una marca de tiempo epoch ms a `YYYY-MM-DD` en la zona horaria indicada
 * (compatible con Cloudflare Workers UTC y dispositivos cliente).
 */
export function epochMsToDateKeyInTimezone(
  epochMs: number,
  timeZone = DEFAULT_MONTHLY_REPORT_TIMEZONE
): string {
  if (!Number.isFinite(epochMs)) {
    return new Date().toISOString().slice(0, 10);
  }
  const date = new Date(epochMs);
  const requestedTz = timeZone?.trim() || DEFAULT_MONTHLY_REPORT_TIMEZONE;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: requestedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback a zona por defecto o UTC
  }

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: DEFAULT_MONTHLY_REPORT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback final UTC
  }

  return date.toISOString().slice(0, 10);
}

function parseRecurrenceDaysList(raw?: string | null): number[] {
  if (!raw) return [1, 2, 3, 4, 5];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (n): n is number =>
          typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fallback
  }
  return [1, 2, 3, 4, 5];
}

function doesWorkBlockApplyToDate(
  block: WorkBlockRecord,
  dateKey: string,
  dow: number
): boolean {
  if (doesWorkBlockCoverDate(block, dateKey)) {
    return true;
  }
  if (block.isRecurring && block.dateKey <= dateKey) {
    return parseRecurrenceDaysList(block.recurrenceDays).includes(dow);
  }
  return false;
}

/**
 * Construye el texto narrativo natural del reporte mensual en español,
 * reflejando feriados trabajados, eventos, hábitos, evaluaciones y recordatorios.
 */
export function buildMonthlyReportSummaryText(metrics: {
  workedHolidaysCount: number;
  eventsCount: number;
  habitsCompletionPercent: number;
  habitsScheduledCount: number;
  evaluationsCompleted: number;
  evaluationsTotal: number;
  remindersCompleted: number;
  remindersTotal: number;
}): string {
  const parts: string[] = [];

  // 1. Feriados trabajados
  if (metrics.workedHolidaysCount === 1) {
    parts.push('Este mes trabajaste 1 feriado (recuérdalo)');
  } else if (metrics.workedHolidaysCount > 1) {
    parts.push(
      `Este mes trabajaste ${metrics.workedHolidaysCount} feriados (recuérdalo)`
    );
  } else {
    parts.push('Este mes no trabajaste feriados');
  }

  // 2. Eventos en calendario
  if (metrics.eventsCount === 0) {
    parts.push('no registraste eventos');
  } else if (metrics.eventsCount === 1) {
    parts.push('tuviste 1 evento');
  } else {
    parts.push(`tuviste ${metrics.eventsCount} eventos`);
  }

  // 3. Hábitos
  if (metrics.habitsScheduledCount > 0) {
    parts.push(
      `completaste tus hábitos en un ${metrics.habitsCompletionPercent}%`
    );
  } else {
    parts.push('no tuviste hábitos programados');
  }

  // 4. Evaluaciones y recordatorios
  const hasEvals = metrics.evaluationsTotal > 0;
  const hasReminders = metrics.remindersTotal > 0;
  const evalsAllDone =
    hasEvals && metrics.evaluationsCompleted >= metrics.evaluationsTotal;
  const remindersAllDone =
    hasReminders && metrics.remindersCompleted >= metrics.remindersTotal;

  let closingClause = '';
  if (hasEvals && hasReminders) {
    if (evalsAllDone && remindersAllDone) {
      closingClause = `cumpliste con todas tus evaluaciones (${metrics.evaluationsCompleted}/${metrics.evaluationsTotal}) y recordatorios (${metrics.remindersCompleted}/${metrics.remindersTotal})`;
    } else if (evalsAllDone) {
      parts.push(
        `cumpliste con tus evaluaciones (${metrics.evaluationsCompleted}/${metrics.evaluationsTotal})`
      );
      closingClause = `completaste ${metrics.remindersCompleted} de ${metrics.remindersTotal} recordatorios`;
    } else if (remindersAllDone) {
      parts.push(
        `completaste ${metrics.evaluationsCompleted} de ${metrics.evaluationsTotal} evaluaciones`
      );
      closingClause = `cumpliste con tus recordatorios (${metrics.remindersCompleted}/${metrics.remindersTotal})`;
    } else {
      parts.push(
        `cerraste ${metrics.evaluationsCompleted}/${metrics.evaluationsTotal} evaluaciones`
      );
      closingClause = `${metrics.remindersCompleted}/${metrics.remindersTotal} recordatorios`;
    }
  } else if (hasEvals) {
    closingClause = evalsAllDone
      ? `cumpliste con todas tus evaluaciones (${metrics.evaluationsCompleted}/${metrics.evaluationsTotal})`
      : `completaste ${metrics.evaluationsCompleted} de ${metrics.evaluationsTotal} evaluaciones`;
  } else if (hasReminders) {
    closingClause = remindersAllDone
      ? `cumpliste con todos tus recordatorios (${metrics.remindersCompleted}/${metrics.remindersTotal})`
      : `completaste ${metrics.remindersCompleted} de ${metrics.remindersTotal} recordatorios`;
  } else {
    closingClause = 'cerraste el mes sin evaluaciones ni recordatorios pendientes';
  }

  return `${parts.join(', ')} y ${closingClause}.`;
}

/**
 * Calcula de forma determinística el snapshot completo de un Reporte Mensual
 * (compartido entre el Cron de Cloudflare Workers y la app móvil/web).
 */
export function computeMonthlyReportSnapshot(
  input: MonthlyReportInputData
): ComputedMonthlyReport {
  const parsed = parseMonthKey(input.monthKey);
  const now = new Date();
  const year = parsed?.year ?? now.getFullYear();
  const month1Based = parsed?.month1Based ?? now.getMonth() + 1;
  const monthKey = `${year}-${pad2(month1Based)}`;
  const daysInMonth = getDaysInCalendarMonth(year, month1Based);
  const monthStartKey = `${monthKey}-01`;
  const monthEndKey = `${monthKey}-${pad2(daysInMonth)}`;
  const cutoffDateKey = getMonthlyReportCutoffDateKey(year, month1Based);
  const timeZone = input.timeZone?.trim() || DEFAULT_MONTHLY_REPORT_TIMEZONE;

  const rawAsOf =
    input.asOfDateKey && isIsoDateKey(input.asOfDateKey)
      ? input.asOfDateKey
      : cutoffDateKey;
  const habitEndKey =
    rawAsOf < monthStartKey
      ? cutoffDateKey
      : rawAsOf > monthEndKey
        ? monthEndKey
        : rawAsOf;

  const activeWorkBlocks = input.workBlocks.filter((b) => !b.deletedAt);
  const activeShifts = activeWorkBlocks.filter(
    (b) => b.blockType === 'work_shift'
  );
  const activeRestBlocks = activeWorkBlocks.filter(
    (b) => b.blockType === 'break'
  );
  const activeEventBlocks = activeWorkBlocks.filter((b) =>
    EVENT_BLOCK_TYPES.has(b.blockType)
  );

  // 1. Feriados oficiales de Chile trabajados durante el mes
  const holidaysMap = getChileHolidaysMapForRange(monthStartKey, monthEndKey);
  const workedHolidays: WorkedHolidayEntry[] = [];
  const sortedHolidayEntries = Array.from(holidaysMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  for (const [hDateKey, holiday] of sortedHolidayEntries) {
    const dow = getDayOfWeekFromDateKey(hDateKey);
    const matchingShifts = activeShifts.filter((s) =>
      doesWorkBlockApplyToDate(s, hDateKey, dow)
    );
    if (matchingShifts.length > 0) {
      const shiftTitles = Array.from(
        new Set(
          matchingShifts
            .map((s) => s.title.trim())
            .filter((title) => title.length > 0)
        )
      );
      workedHolidays.push({
        dateKey: hDateKey,
        name: holiday.name,
        shortName: holiday.shortName,
        irrenunciable: holiday.irrenunciable,
        shiftTitle: shiftTitles.join(' · ') || 'Turno laboral',
      });
    }
  }

  // Conteo de días trabajados y días libres del mes
  let workShiftsCount = 0;
  let restDaysCount = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${monthKey}-${pad2(day)}`;
    const dow = getDayOfWeekFromDateKey(dateKey);
    if (activeShifts.some((s) => doesWorkBlockApplyToDate(s, dateKey, dow))) {
      workShiftsCount += 1;
    } else if (
      activeRestBlocks.some((r) => doesWorkBlockApplyToDate(r, dateKey, dow))
    ) {
      restDaysCount += 1;
    }
  }

  // 2. Eventos en calendario (personal, meeting, deep_work)
  let eventsCount = 0;
  const eventHighlightsAll: MonthlyReportEventHighlight[] = [];
  for (const block of activeEventBlocks) {
    if (block.isRecurring) {
      let occurrences = 0;
      let firstDateKey: string | null = null;
      for (let day = 1; day <= daysInMonth; day += 1) {
        const dateKey = `${monthKey}-${pad2(day)}`;
        const dow = getDayOfWeekFromDateKey(dateKey);
        if (doesWorkBlockApplyToDate(block, dateKey, dow)) {
          occurrences += 1;
          if (!firstDateKey) firstDateKey = dateKey;
        }
      }
      if (occurrences > 0 && firstDateKey) {
        eventsCount += occurrences;
        eventHighlightsAll.push({
          title: block.title,
          dateKey: firstDateKey,
          endDateKey: null,
          blockType: block.blockType,
          occurrences,
        });
      }
    } else {
      const effectiveEnd = resolveEffectiveEndDateKey(
        block.dateKey,
        block.endDateKey
      );
      if (block.dateKey <= monthEndKey && effectiveEnd >= monthStartKey) {
        eventsCount += 1;
        eventHighlightsAll.push({
          title: block.title,
          dateKey: block.dateKey,
          endDateKey: effectiveEnd > block.dateKey ? effectiveEnd : null,
          blockType: block.blockType,
          occurrences: 1,
        });
      }
    }
  }

  eventHighlightsAll.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const eventHighlights = eventHighlightsAll.slice(0, 15);

  // 3. Hábitos del mes (hasta habitEndKey para no penalizar días futuros del mes)
  const activeHabits = input.habits.filter((h) => !h.deletedAt && !h.isArchived);
  const logLookup = new Map<string, HabitLogRecord>();
  const earliestLogInMonthByHabit = new Map<string, string>();

  for (const log of input.habitLogs) {
    if (log.deletedAt) continue;
    logLookup.set(`${log.habitId}_${log.dateKey}`, log);
    if (log.dateKey >= monthStartKey && log.dateKey <= habitEndKey) {
      const prev = earliestLogInMonthByHabit.get(log.habitId);
      if (!prev || log.dateKey < prev) {
        earliestLogInMonthByHabit.set(log.habitId, log.dateKey);
      }
    }
  }

  const habitEvalMeta = activeHabits.map((habit) => {
    const createdDateKey = habit.createdAt
      ? epochMsToDateKeyInTimezone(habit.createdAt, timeZone)
      : monthStartKey;
    const earliestLog = earliestLogInMonthByHabit.get(habit.id);
    const effectiveStartKey =
      earliestLog && earliestLog < createdDateKey ? earliestLog : createdDateKey;
    return {
      habit,
      scheduledSet: new Set(parseScheduledDays(habit.scheduledDays)),
      effectiveStartKey,
      scheduled: 0,
      completed: 0,
    };
  });

  const habitEndDay = Math.min(
    daysInMonth,
    Number(habitEndKey.slice(8, 10)) || daysInMonth
  );
  let habitsScheduledCount = 0;
  let habitsCompletedCount = 0;
  let habitsPerfectDays = 0;
  let habitsEvaluatedDays = 0;

  for (let day = 1; day <= habitEndDay; day += 1) {
    const dateKey = `${monthKey}-${pad2(day)}`;
    const dow = getDayOfWeekFromDateKey(dateKey);
    let dayScheduled = 0;
    let dayCompleted = 0;

    for (const meta of habitEvalMeta) {
      const log = logLookup.get(`${meta.habit.id}_${dateKey}`);
      if (dateKey < meta.effectiveStartKey && !log) {
        continue;
      }

      const paused =
        isHabitPausedOnDate(meta.habit, dateKey) || log?.status === 'paused';
      if (paused) continue;

      if (log?.status === 'rest_shield') continue;

      const scheduled = meta.scheduledSet.has(dow);
      const completed = isHabitLogCompleted(log);
      if (scheduled || completed) {
        dayScheduled += 1;
        habitsScheduledCount += 1;
        meta.scheduled += 1;
        if (completed) {
          dayCompleted += 1;
          habitsCompletedCount += 1;
          meta.completed += 1;
        }
      }
    }

    if (dayScheduled > 0) {
      habitsEvaluatedDays += 1;
      if (dayCompleted >= dayScheduled) {
        habitsPerfectDays += 1;
      }
    }
  }

  const habitsCompletionPercent =
    habitsScheduledCount > 0
      ? Math.round((habitsCompletedCount / habitsScheduledCount) * 100)
      : 0;

  const habitBreakdown: MonthlyReportHabitBreakdown[] = habitEvalMeta
    .filter((m) => m.scheduled > 0)
    .map((m) => ({
      habitId: m.habit.id,
      title: m.habit.title,
      completed: m.completed,
      scheduled: m.scheduled,
      percent: m.scheduled > 0 ? Math.round((m.completed / m.scheduled) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.percent !== a.percent) return b.percent - a.percent;
      return b.completed - a.completed;
    })
    .slice(0, 12);

  // 4. Evaluaciones universitarias cuyo cierre cae dentro del mes
  const courseMap = new Map<string, UniversityCourseRecord>();
  for (const course of input.universityCourses) {
    if (!course.deletedAt) {
      courseMap.set(course.id, course);
    }
  }

  const monthEvaluations = input.universityEvaluations
    .filter((ev) => {
      if (ev.deletedAt) return false;
      if (input.universityCourses.length > 0 && !courseMap.has(ev.courseId)) {
        return false;
      }
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return effectiveEnd >= monthStartKey && effectiveEnd <= monthEndKey;
    })
    .sort((a, b) => a.endDate.localeCompare(b.endDate));

  const evaluationsTotal = monthEvaluations.length;
  const evaluationsCompleted = monthEvaluations.filter(
    (ev) => ev.status === 'completed'
  ).length;

  const evaluationsItems: MonthlyReportEvaluationItem[] = monthEvaluations
    .slice(0, 15)
    .map((ev) => ({
      title: ev.title,
      courseName: courseMap.get(ev.courseId)?.name ?? 'Universidad',
      status: ev.status,
      endDate: ev.endDate >= ev.startDate ? ev.endDate : ev.startDate,
    }));

  // 5. Recordatorios / Tareas del mes
  const monthPrefix = `${monthKey}-`;
  const monthTasks = input.tasks.filter((task) => {
    if (task.deletedAt) return false;
    let effectiveDateKey: string;
    if (task.reminderAt !== null && task.reminderAt !== undefined) {
      effectiveDateKey = epochMsToDateKeyInTimezone(task.reminderAt, timeZone);
    } else if (isIsoDateKey(task.dueDate)) {
      effectiveDateKey = task.dueDate;
    } else if (task.isCompleted && task.completedAt) {
      effectiveDateKey = epochMsToDateKeyInTimezone(task.completedAt, timeZone);
    } else {
      effectiveDateKey = epochMsToDateKeyInTimezone(task.createdAt, timeZone);
    }
    return effectiveDateKey.startsWith(monthPrefix);
  });

  const remindersTotal = monthTasks.length;
  const remindersCompleted = monthTasks.filter((t) =>
    Boolean(t.isCompleted)
  ).length;
  const remindersPending = Math.max(0, remindersTotal - remindersCompleted);

  const summaryText = buildMonthlyReportSummaryText({
    workedHolidaysCount: workedHolidays.length,
    eventsCount,
    habitsCompletionPercent,
    habitsScheduledCount,
    evaluationsCompleted,
    evaluationsTotal,
    remindersCompleted,
    remindersTotal,
  });

  const details: MonthlyReportDetails = {
    workedHolidays,
    totalHolidaysInMonth: holidaysMap.size,
    workShiftsCount,
    restDaysCount,
    eventHighlights,
    habitsPerfectDays,
    habitsEvaluatedDays,
    habitsActiveCount: activeHabits.length,
    habitBreakdown,
    evaluations: evaluationsItems,
    remindersPending,
    evaluatedThroughDateKey: habitEndKey,
  };

  return {
    id: buildMonthlyReportId(input.userId, monthKey),
    userId: input.userId,
    monthKey,
    cutoffDateKey,
    workedHolidaysCount: workedHolidays.length,
    eventsCount,
    habitsCompletionPercent,
    habitsCompletedCount,
    habitsScheduledCount,
    evaluationsCompleted,
    evaluationsTotal,
    remindersCompleted,
    remindersTotal,
    summaryText,
    details,
    detailsJson: JSON.stringify(details),
  };
}

export function parseMonthlyReportDetails(
  detailsJson?: string | null
): MonthlyReportDetails {
  const fallback: MonthlyReportDetails = {
    workedHolidays: [],
    totalHolidaysInMonth: 0,
    workShiftsCount: 0,
    restDaysCount: 0,
    eventHighlights: [],
    habitsPerfectDays: 0,
    habitsEvaluatedDays: 0,
    habitsActiveCount: 0,
    habitBreakdown: [],
    evaluations: [],
    remindersPending: 0,
    evaluatedThroughDateKey: '',
  };

  if (!detailsJson) return fallback;
  try {
    const parsed = JSON.parse(detailsJson) as Partial<MonthlyReportDetails>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      workedHolidays: Array.isArray(parsed.workedHolidays)
        ? parsed.workedHolidays
        : [],
      totalHolidaysInMonth: Number.isFinite(parsed.totalHolidaysInMonth)
        ? Number(parsed.totalHolidaysInMonth)
        : 0,
      workShiftsCount: Number.isFinite(parsed.workShiftsCount)
        ? Number(parsed.workShiftsCount)
        : 0,
      restDaysCount: Number.isFinite(parsed.restDaysCount)
        ? Number(parsed.restDaysCount)
        : 0,
      eventHighlights: Array.isArray(parsed.eventHighlights)
        ? parsed.eventHighlights
        : [],
      habitsPerfectDays: Number.isFinite(parsed.habitsPerfectDays)
        ? Number(parsed.habitsPerfectDays)
        : 0,
      habitsEvaluatedDays: Number.isFinite(parsed.habitsEvaluatedDays)
        ? Number(parsed.habitsEvaluatedDays)
        : 0,
      habitsActiveCount: Number.isFinite(parsed.habitsActiveCount)
        ? Number(parsed.habitsActiveCount)
        : 0,
      habitBreakdown: Array.isArray(parsed.habitBreakdown)
        ? parsed.habitBreakdown
        : [],
      evaluations: Array.isArray(parsed.evaluations) ? parsed.evaluations : [],
      remindersPending: Number.isFinite(parsed.remindersPending)
        ? Number(parsed.remindersPending)
        : 0,
      evaluatedThroughDateKey:
        typeof parsed.evaluatedThroughDateKey === 'string'
          ? parsed.evaluatedThroughDateKey
          : '',
    };
  } catch {
    return fallback;
  }
}

/**
 * Determina si un reporte mensual recién calculado difiere del registro ya guardado,
 * para evitar escrituras y sincronizaciones redundantes en días de corte.
 */
export function hasMonthlyReportMetricsChanged(
  existing: Pick<
    MonthlyReportRecord,
    | 'workedHolidaysCount'
    | 'eventsCount'
    | 'habitsCompletionPercent'
    | 'habitsCompletedCount'
    | 'habitsScheduledCount'
    | 'evaluationsCompleted'
    | 'evaluationsTotal'
    | 'remindersCompleted'
    | 'remindersTotal'
    | 'summaryText'
    | 'detailsJson'
  >,
  computed: ComputedMonthlyReport
): boolean {
  return (
    existing.workedHolidaysCount !== computed.workedHolidaysCount ||
    existing.eventsCount !== computed.eventsCount ||
    existing.habitsCompletionPercent !== computed.habitsCompletionPercent ||
    existing.habitsCompletedCount !== computed.habitsCompletedCount ||
    existing.habitsScheduledCount !== computed.habitsScheduledCount ||
    existing.evaluationsCompleted !== computed.evaluationsCompleted ||
    existing.evaluationsTotal !== computed.evaluationsTotal ||
    existing.remindersCompleted !== computed.remindersCompleted ||
    existing.remindersTotal !== computed.remindersTotal ||
    existing.summaryText !== computed.summaryText ||
    existing.detailsJson !== computed.detailsJson
  );
}
