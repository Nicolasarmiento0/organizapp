import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import type {
  HabitLogRecord,
  HabitRecord,
  ShiftTemplateRecord,
  TaskRecord,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
  WorkBlockAlertMinutes,
  WorkBlockRecord,
  WorkBlockShiftKind,
  WorkBlockType,
} from '@organiza/shared/schema';
import {
  getChileHolidayForDate,
  type ChileHoliday,
} from '@organiza/shared/chileHolidays';
import {
  doesWorkBlockCoverDate,
  normalizeMultiDayEndDateKey,
  resolveEffectiveEndDateKey,
  resolveShiftInitial,
} from '@organiza/shared/shiftInitials';
import {
  LEGACY_6X4_SHIFT_TIMES,
  STANDARD_SHIFTS_6X4,
  computeExtendedShiftTimes,
  computeShiftDurationMinutes,
  detectStandardShiftSlot,
  isShiftModifiedOrExtra,
} from '@organiza/shared/shiftTime';
import {
  localStore,
  createLocalId,
  getTodayDateKey,
  nextMonotonicTimestamp,
  notifyDatabaseChanged,
  subscribeDatabaseChanges,
} from '../../db/client';
import { triggerBackgroundSync } from '../../db/sync';
import {
  cancelTaskReminderNotification,
  cancelUniversityEvaluationNotifications,
  cancelWorkBlockNotification,
  scheduleTaskReminderNotification,
  scheduleUniversityEvaluationNotifications,
  scheduleWorkBlockNotification,
} from '../../services/notifications';
import {
  formatReminderClock,
  getTaskEffectiveDateKey,
  isTaskOverdue,
  snoozeReminderOfflineFirst,
  sortReminderTasks,
  type SnoozePreset,
} from '../reminders';
import {
  UNIVERSITY_COURSE_COLORS,
  diffDateKeys,
  getEvaluationTemporalInfo,
  type EvaluationTemporalInfo,
} from '../university/universityUtils';
import {
  computeHabitStreakStats,
  getDayOfWeekFromDateKey,
  isHabitPausedOnDate,
  isHabitScheduledOnDate,
  parseScheduledDays,
} from '../habits/streakEngine';
import {
  captureHabitSaveSnapshot,
  celebrateAfterHabitLogSave,
} from '../habits/badgeCelebration';
import {
  CALENDAR_COLORS,
  DEFAULT_ROTATION_6X4_CONFIG,
  DEFAULT_SHIFT_PRESETS,
  computeRestPeriodsFromBlocks,
  countLegacyFutureShifts,
  dateKeyAndTimeToEpochMs,
  dateKeyToLocalDate,
  detectLastRotation6x4State,
  formatDurationShort,
  isLegacyUnmodifiedFutureShift,
  minutesToTime,
  parseTimeToMinutes,
  shiftDateKeyLocal,
  snapMinutes,
  triggerCalendarHaptic,
  type LastRotation6x4State,
  type RestPeriodWindow,
  type Rotation6x4Config,
} from './calendarUtils';

export interface DayActivityDots {
  hasEvent: boolean;
  hasReminder: boolean;
  hasUniversity: boolean;
  hasUniversityDeadline: boolean;
  hasHabit: boolean;
  isRestDay: boolean;
  shiftInitial?: string | null;
  shiftColor?: string | null;
  extraMinutes?: number;
  hasExtraShift?: boolean;
  hasDoubleShift?: boolean;
  isSwappedShift?: boolean;
  isHoliday?: boolean;
  holidayShortName?: string | null;
}

export interface CalendarUniversityEvaluationItem {
  evaluation: UniversityEvaluationRecord;
  course: UniversityCourseRecord;
  accentColor: string;
  isStartDay: boolean;
  isEndDay: boolean;
  isSingleDay: boolean;
  daysRemaining: number;
  temporalInfo: EvaluationTemporalInfo;
}

export interface AnchoredHabitItem {
  habit: HabitRecord;
  anchorTime: string;
  startMinutes: number;
  isExactTime: boolean;
  activeCount: number;
  completedOnDate: boolean;
  computedStreak: number;
}

export interface EnrichedWorkBlock extends WorkBlockRecord {
  startMinutes: number;
  endMinutes: number;
  accentColor: string;
  linkedTask: TaskRecord | null;
  isOvernightStart?: boolean;
  isOvernightContinuation?: boolean;
}

export interface LiveNextUpInfo {
  status: 'in_progress' | 'upcoming' | 'clear';
  title: string;
  label: string;
  accentColor: string;
}

export type CalendarTimelineItem =
  | { kind: 'work_block'; id: string; sortTime: string; block: WorkBlockRecord }
  | { kind: 'reminder'; id: string; sortTime: string; task: TaskRecord };

export interface CreateWorkBlockInput {
  title: string;
  blockType?: WorkBlockType;
  dateKey?: string;
  endDateKey?: string | null;
  startTime: string;
  endTime: string;
  isAllDay?: boolean;
  alertMinutesBefore?: WorkBlockAlertMinutes | null;
  color?: string | null;
  linkedTaskId?: string | null;
  locationOrLink?: string;
  isRecurring?: boolean;
  recurrenceDays?: string | null;
  shiftKind?: WorkBlockShiftKind;
  extraMinutes?: number;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
  plannedTitle?: string | null;
  overtimeNotes?: string | null;
  userId?: string;
}

export interface UpdateWorkBlockInput {
  title?: string;
  blockType?: WorkBlockType;
  dateKey?: string;
  endDateKey?: string | null;
  startTime?: string;
  endTime?: string;
  isAllDay?: boolean;
  alertMinutesBefore?: WorkBlockAlertMinutes | null;
  color?: string | null;
  locationOrLink?: string | null;
  shiftKind?: WorkBlockShiftKind;
  extraMinutes?: number;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
  plannedTitle?: string | null;
  overtimeNotes?: string | null;
}

export interface ExtendShiftInput {
  blockId: string;
  extraMinutes: number;
  direction?: 'after' | 'before';
  customStartTime?: string;
  customEndTime?: string;
  notes?: string | null;
}

export interface SwapShiftInput {
  blockId: string;
  newTitle: string;
  newStartTime: string;
  newEndTime: string;
  newColor: string;
  extraMinutes?: number;
  notes?: string | null;
}

export interface AddExtraShiftInput {
  dateKey: string;
  kind: 'extra_shift' | 'double_shift';
  title: string;
  startTime: string;
  endTime: string;
  color: string;
  extraMinutes?: number;
  notes?: string | null;
}

export interface CreateShiftTemplateInput {
  name: string;
  startTime: string;
  endTime: string;
  color: string;
  alertMinutesBefore?: WorkBlockAlertMinutes | null;
  locationOrLink?: string | null;
}

function resolveBlockAccentColor(block: WorkBlockRecord): string {
  if (block.color) return block.color;
  if (block.blockType === 'work_shift') return CALENDAR_COLORS.shiftPurple;
  if (block.blockType === 'meeting') return '#F59E0B';
  if (block.blockType === 'break') return CALENDAR_COLORS.habitEmerald;
  return CALENDAR_COLORS.coral;
}

function scheduleWorkBlockAlertAsync(record: WorkBlockRecord): void {
  if (
    record.isAllDay ||
    record.alertMinutesBefore === null ||
    record.alertMinutesBefore === undefined
  ) {
    return;
  }
  if (
    record.alertMinutesBefore !== 0 &&
    record.alertMinutesBefore !== 15 &&
    record.alertMinutesBefore !== 60
  ) {
    return;
  }

  void scheduleWorkBlockNotification({
    blockId: record.id,
    title: record.title,
    dateKey: record.dateKey,
    startTime: record.startTime,
    alertMinutesBefore: record.alertMinutesBefore,
    locationOrLink: record.locationOrLink,
  }).then((notificationId) => {
    if (notificationId) {
      const latest = localStore.getWorkBlockById(record.id);
      if (!latest || latest.deletedAt) return;
      localStore.updateWorkBlock(record.id, {
        notificationId,
        isDirty: true,
        updatedAt: nextMonotonicTimestamp(latest.updatedAt),
      });
      notifyDatabaseChanged();
      triggerBackgroundSync();
    }
  });
}

export function insertWorkBlockOfflineFirst(
  input: CreateWorkBlockInput
): WorkBlockRecord {
  const now = nextMonotonicTimestamp();
  const dateKey = input.dateKey ?? getTodayDateKey();
  const endDateKey = normalizeMultiDayEndDateKey(dateKey, input.endDateKey);
  const isAllDay = Boolean(input.isAllDay || endDateKey);
  const record: WorkBlockRecord = {
    id: createLocalId(),
    userId: input.userId || localStore.getActiveUserId(),
    title: input.title.trim(),
    blockType: input.blockType ?? 'deep_work',
    dateKey,
    endDateKey,
    startTime: isAllDay ? '00:00' : input.startTime,
    endTime: isAllDay ? '23:59' : input.endTime,
    isAllDay,
    alertMinutesBefore: isAllDay ? null : (input.alertMinutesBefore ?? null),
    notificationId: null,
    color: input.color ?? null,
    linkedTaskId: input.linkedTaskId ?? null,
    locationOrLink: input.locationOrLink?.trim() || null,
    isRecurring: input.isRecurring ?? false,
    recurrenceDays:
      input.recurrenceDays ?? (input.isRecurring ? '[1,2,3,4,5]' : null),
    shiftKind: input.shiftKind ?? 'regular',
    extraMinutes: Math.max(0, Math.trunc(input.extraMinutes ?? 0)),
    plannedStartTime: input.plannedStartTime ?? null,
    plannedEndTime: input.plannedEndTime ?? null,
    plannedTitle: input.plannedTitle ?? null,
    overtimeNotes: input.overtimeNotes?.trim() || null,
    isDirty: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  localStore.upsertWorkBlock(record);
  notifyDatabaseChanged();
  triggerBackgroundSync();
  scheduleWorkBlockAlertAsync(record);
  return record;
}

function resolveHabitAnchorTime(habit: HabitRecord): {
  anchorTime: string;
  isExactTime: boolean;
} | null {
  const raw = habit.reminderTime?.trim();
  if (raw && /^([01]?\d|2[0-3]):([0-5]\d)$/.test(raw)) {
    const [h, m] = raw.split(':');
    return {
      anchorTime: `${String(Number(h)).padStart(2, '0')}:${m}`,
      isExactTime: true,
    };
  }
  if (habit.timeOfDay === 'morning') {
    return { anchorTime: '08:00', isExactTime: false };
  }
  if (habit.timeOfDay === 'afternoon') {
    return { anchorTime: '14:00', isExactTime: false };
  }
  if (habit.timeOfDay === 'evening') {
    return { anchorTime: '20:00', isExactTime: false };
  }
  return null;
}

/**
 * Hook Offline-First Unificado para Calendario v2:
 * - 3 capas visuales (Eventos/Turnos + Recordatorios + Hábitos anclados)
 * - Gestos táctiles (Mover, Estirar, Toque largo, Drag desde Sin Programar)
 * - Alertas locales escalonadas ($0 USD)
 * - Indicador "Ahora" en vivo
 * - Pintor de Turnos de Trabajo (1-Tap Shift Painter)
 */
export function useCalendarSchedule(
  initialDateKey = getTodayDateKey(),
  userId = ''
) {
  const todayKey = getTodayDateKey();
  const [selectedDateKey, setSelectedDateKey] = useState(initialDateKey);
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const initial = dateKeyToLocalDate(initialDateKey);
    return { year: initial.getFullYear(), month: initial.getMonth() };
  });
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  const [allWorkBlocks, setAllWorkBlocks] = useState<WorkBlockRecord[]>(() =>
    localStore.getAllWorkBlocks()
  );
  const [allTasks, setAllTasks] = useState<TaskRecord[]>(() =>
    localStore.getTasks()
  );
  const [allHabits, setAllHabits] = useState<HabitRecord[]>(() =>
    localStore.getHabits()
  );
  const [allHabitLogs, setAllHabitLogs] = useState<HabitLogRecord[]>(() =>
    localStore.getAllHabitLogs()
  );
  const [shiftTemplates, setShiftTemplates] = useState<ShiftTemplateRecord[]>(() =>
    localStore.getShiftTemplates()
  );
  const [rawUniversityCourses, setRawUniversityCourses] = useState<
    UniversityCourseRecord[]
  >(() => localStore.getUniversityCourses(true));
  const [rawUniversityEvaluations, setRawUniversityEvaluations] = useState<
    UniversityEvaluationRecord[]
  >(() => localStore.getUniversityEvaluations());

  const refreshAll = useCallback(() => {
    setAllWorkBlocks(localStore.getAllWorkBlocks());
    setAllTasks(localStore.getTasks());
    setAllHabits(localStore.getHabits());
    setAllHabitLogs(localStore.getAllHabitLogs());
    setShiftTemplates(localStore.getShiftTemplates());
    setRawUniversityCourses(localStore.getUniversityCourses(true));
    setRawUniversityEvaluations(localStore.getUniversityEvaluations());
  }, []);

  useEffect(() => {
    refreshAll();
    return subscribeDatabaseChanges(refreshAll);
  }, [refreshAll]);

  // Reloj en vivo cada 30 segundos para la línea "Ahora" y el contador de próximo bloque
  useEffect(() => {
    const interval = setInterval(() => {
      setNowDate(new Date());
    }, 30_000);
    return () => clearInterval(interval);
  }, []);

  const nowMs = nowDate.getTime();
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

  // Mapas pre-indexados para puntos de actividad (eventos, recordatorios, hábitos) en O(1)
  const taskById = useMemo(() => {
    const map = new Map<string, TaskRecord>();
    for (const t of allTasks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTasks]);

  const logsByHabitId = useMemo(() => {
    const map = new Map<string, HabitLogRecord[]>();
    for (const log of allHabitLogs) {
      if (log.deletedAt) continue;
      const list = map.get(log.habitId);
      if (list) list.push(log);
      else map.set(log.habitId, [log]);
    }
    return map;
  }, [allHabitLogs]);

  const {
    exactEventDates,
    restDates,
    multiDayRanges,
    shiftMetaByDate,
    recurringBlocks,
    reminderDates,
    scheduledHabitsWithSchedule,
  } = useMemo(() => {
    const evDates = new Set<string>();
    const rDates = new Set<string>();
    const mdRanges: Array<{
      startDate: string;
      endDate: string;
      blockType: WorkBlockType;
      shiftInitial?: string;
      shiftColor?: string;
    }> = [];
    const shiftMap = new Map<
      string,
      {
        initial: string;
        color: string;
        isRest: boolean;
        extraMinutes: number;
        hasExtraShift: boolean;
        hasDoubleShift: boolean;
        isSwappedShift: boolean;
      }
    >();
    const recBlocks: Array<{ block: WorkBlockRecord; days: Set<number> }> = [];

    for (const b of allWorkBlocks) {
      if (b.deletedAt) continue;
      const effectiveEnd = resolveEffectiveEndDateKey(b.dateKey, b.endDateKey);
      const isMulti = effectiveEnd > b.dateKey;

      if (b.blockType === 'break') {
        rDates.add(b.dateKey);
        if (!shiftMap.has(b.dateKey)) {
          shiftMap.set(b.dateKey, {
            initial: resolveShiftInitial(b.title, 'rest'),
            color: b.color || CALENDAR_COLORS.habitEmerald,
            isRest: true,
            extraMinutes: 0,
            hasExtraShift: false,
            hasDoubleShift: false,
            isSwappedShift: false,
          });
        }
      } else {
        evDates.add(b.dateKey);
        if (b.blockType === 'work_shift') {
          const prev = shiftMap.get(b.dateKey);
          const kind = b.shiftKind ?? 'regular';
          const blockExtra = Math.max(0, Math.trunc(b.extraMinutes ?? 0));
          const nextExtra = (prev && !prev.isRest ? prev.extraMinutes : 0) + blockExtra;
          const isExtra = kind === 'extra_shift';
          const isDouble = kind === 'double_shift';
          const isSwapped = kind === 'swapped';
          const nextInitial =
            prev && !prev.isRest && isDouble
              ? prev.initial
              : resolveShiftInitial(b.title, 'shift');
          const nextColor =
            prev && !prev.isRest && isDouble
              ? prev.color
              : b.color || CALENDAR_COLORS.shiftPurple;

          shiftMap.set(b.dateKey, {
            initial: nextInitial,
            color: nextColor,
            isRest: false,
            extraMinutes: nextExtra,
            hasExtraShift: Boolean(prev?.hasExtraShift || isExtra),
            hasDoubleShift: Boolean(prev?.hasDoubleShift || isDouble),
            isSwappedShift: Boolean(prev?.isSwappedShift || isSwapped),
          });
        }
      }

      if (isMulti) {
        mdRanges.push({
          startDate: b.dateKey,
          endDate: effectiveEnd,
          blockType: b.blockType,
          shiftInitial:
            b.blockType === 'work_shift'
              ? resolveShiftInitial(b.title, 'shift')
              : b.blockType === 'break'
                ? resolveShiftInitial(b.title, 'rest')
                : undefined,
          shiftColor:
            b.blockType === 'work_shift'
              ? b.color || CALENDAR_COLORS.shiftPurple
              : b.blockType === 'break'
                ? b.color || CALENDAR_COLORS.habitEmerald
                : undefined,
        });
      }

      if (b.isRecurring) {
        recBlocks.push({
          block: b,
          days: new Set(parseScheduledDays(b.recurrenceDays ?? '[1,2,3,4,5]')),
        });
      }
    }

    const remDates = new Set<string>();
    for (const t of allTasks) {
      if (t.deletedAt || t.isCompleted) continue;
      const effectiveKey = getTaskEffectiveDateKey(t);
      if (effectiveKey) {
        remDates.add(effectiveKey);
      }
    }

    // Hábitos que tienen su día u hora definido
    const habitsWithDef = allHabits.filter((h) => {
      if (h.deletedAt || h.isArchived) return false;
      const hasTime = Boolean(h.reminderTime?.trim()) || h.timeOfDay !== 'any';
      const hasCustomDays = parseScheduledDays(h.scheduledDays).length < 7;
      return hasTime || hasCustomDays;
    });

    return {
      exactEventDates: evDates,
      restDates: rDates,
      multiDayRanges: mdRanges,
      shiftMetaByDate: shiftMap,
      recurringBlocks: recBlocks,
      reminderDates: remDates,
      scheduledHabitsWithSchedule: habitsWithDef,
    };
  }, [allWorkBlocks, allTasks, allHabits]);

  const activeUniversityCourses = useMemo(
    () => rawUniversityCourses.filter((c) => !c.deletedAt && !c.isArchived),
    [rawUniversityCourses]
  );

  const universityCourseById = useMemo(() => {
    const map = new Map<string, UniversityCourseRecord>();
    for (const c of activeUniversityCourses) {
      map.set(c.id, c);
    }
    return map;
  }, [activeUniversityCourses]);

  const activeUniversityEvaluations = useMemo(
    () =>
      rawUniversityEvaluations.filter(
        (ev) => !ev.deletedAt && universityCourseById.has(ev.courseId)
      ),
    [rawUniversityEvaluations, universityCourseById]
  );

  const pendingUniversityEvalRanges = useMemo(
    () =>
      activeUniversityEvaluations
        .filter((ev) => ev.status !== 'completed')
        .map((ev) => ({
          startDate: ev.startDate,
          endDate: ev.endDate >= ev.startDate ? ev.endDate : ev.startDate,
        })),
    [activeUniversityEvaluations]
  );

  const getDayActivityDots = useCallback(
    (dateKey: string): DayActivityDots => {
      const dow = getDayOfWeekFromDateKey(dateKey);
      let hasMultiEvent = false;
      let hasMultiRest = false;
      let shiftMeta = shiftMetaByDate.get(dateKey) ?? null;

      for (const range of multiDayRanges) {
        if (dateKey < range.startDate || dateKey > range.endDate) continue;
        if (range.blockType === 'break') {
          hasMultiRest = true;
          if (!shiftMeta && range.shiftInitial && range.shiftColor) {
            shiftMeta = {
              initial: range.shiftInitial,
              color: range.shiftColor,
              isRest: true,
              extraMinutes: 0,
              hasExtraShift: false,
              hasDoubleShift: false,
              isSwappedShift: false,
            };
          }
        } else {
          hasMultiEvent = true;
          if (range.blockType === 'work_shift' && range.shiftInitial && range.shiftColor) {
            shiftMeta = {
              initial: range.shiftInitial,
              color: range.shiftColor,
              isRest: false,
              extraMinutes: 0,
              hasExtraShift: false,
              hasDoubleShift: false,
              isSwappedShift: false,
            };
          }
        }
      }

      const hasEvent =
        exactEventDates.has(dateKey) ||
        hasMultiEvent ||
        recurringBlocks.some(
          (entry) =>
            entry.block.dateKey <= dateKey && entry.days.has(dow)
        );
      const hasReminder = reminderDates.has(dateKey);
      let hasUniversity = false;
      let hasUniversityDeadline = false;
      for (const range of pendingUniversityEvalRanges) {
        if (dateKey >= range.startDate && dateKey <= range.endDate) {
          hasUniversity = true;
          if (dateKey === range.endDate) {
            hasUniversityDeadline = true;
            break;
          }
        }
      }
      const isRestDay = restDates.has(dateKey) || hasMultiRest;
      const hasHabit =
        isRestDay ||
        scheduledHabitsWithSchedule.some(
          (h) =>
            !isHabitPausedOnDate(h, dateKey) && isHabitScheduledOnDate(h, dateKey)
        );

      if (!shiftMeta) {
        for (const entry of recurringBlocks) {
          if (entry.block.dateKey <= dateKey && entry.days.has(dow)) {
            if (entry.block.blockType === 'work_shift') {
              shiftMeta = {
                initial: resolveShiftInitial(entry.block.title, 'shift'),
                color: entry.block.color || CALENDAR_COLORS.shiftPurple,
                isRest: false,
                extraMinutes: 0,
                hasExtraShift: false,
                hasDoubleShift: false,
                isSwappedShift: false,
              };
              break;
            }
            if (entry.block.blockType === 'break') {
              shiftMeta = {
                initial: resolveShiftInitial(entry.block.title, 'rest'),
                color: entry.block.color || CALENDAR_COLORS.habitEmerald,
                isRest: true,
                extraMinutes: 0,
                hasExtraShift: false,
                hasDoubleShift: false,
                isSwappedShift: false,
              };
            }
          }
        }
      }

      const holiday = getChileHolidayForDate(dateKey);

      return {
        hasEvent,
        hasReminder,
        hasUniversity,
        hasUniversityDeadline,
        hasHabit,
        isRestDay,
        shiftInitial: shiftMeta?.initial ?? null,
        shiftColor: shiftMeta?.color ?? null,
        extraMinutes: shiftMeta?.extraMinutes ?? 0,
        hasExtraShift: shiftMeta?.hasExtraShift ?? false,
        hasDoubleShift: shiftMeta?.hasDoubleShift ?? false,
        isSwappedShift: shiftMeta?.isSwappedShift ?? false,
        isHoliday: Boolean(holiday),
        holidayShortName: holiday?.shortName ?? null,
      };
    },
    [
      exactEventDates,
      restDates,
      multiDayRanges,
      shiftMetaByDate,
      recurringBlocks,
      reminderDates,
      pendingUniversityEvalRanges,
      scheduledHabitsWithSchedule,
    ]
  );

  const selectedHoliday = useMemo<ChileHoliday | null>(
    () => getChileHolidayForDate(selectedDateKey),
    [selectedDateKey]
  );

  const upcomingRestPeriods = useMemo<RestPeriodWindow[]>(
    () => computeRestPeriodsFromBlocks(allWorkBlocks, todayKey),
    [allWorkBlocks, todayKey]
  );

  const lastRotation6x4State = useMemo<LastRotation6x4State | null>(
    () => detectLastRotation6x4State(allWorkBlocks),
    [allWorkBlocks]
  );

  const legacyFutureShiftsCount = useMemo(
    () => countLegacyFutureShifts(allWorkBlocks, todayKey),
    [allWorkBlocks, todayKey]
  );

  // Bloques activos del día seleccionado (incluye bloques multi-día que cubren la fecha)
  const blocks = useMemo<WorkBlockRecord[]>(() => {
    const exact = allWorkBlocks.filter((b) =>
      doesWorkBlockCoverDate(b, selectedDateKey)
    );
    const exactIds = new Set(exact.map((b) => b.id));
    const dow = getDayOfWeekFromDateKey(selectedDateKey);

    const rec = recurringBlocks
      .filter(
        (entry) =>
          !exactIds.has(entry.block.id) &&
          entry.block.dateKey <= selectedDateKey &&
          entry.days.has(dow)
      )
      .map((entry) => entry.block);

    return [...exact, ...rec].sort((a, b) => {
      if (Boolean(a.isAllDay) !== Boolean(b.isAllDay)) {
        return a.isAllDay ? -1 : 1;
      }
      return a.startTime.localeCompare(b.startTime);
    });
  }, [allWorkBlocks, recurringBlocks, selectedDateKey]);

  const allDayBlocks = useMemo<EnrichedWorkBlock[]>(() => {
    return blocks
      .filter((b) => Boolean(b.isAllDay))
      .map((b) => ({
        ...b,
        startMinutes: 0,
        endMinutes: 1440,
        accentColor: resolveBlockAccentColor(b),
        linkedTask: b.linkedTaskId ? taskById.get(b.linkedTaskId) ?? null : null,
      }));
  }, [blocks, taskById]);

  const timedBlocks = useMemo<EnrichedWorkBlock[]>(() => {
    const sameDayTimed: EnrichedWorkBlock[] = blocks
      .filter((b) => !b.isAllDay)
      .map((b) => {
        const startMin = parseTimeToMinutes(b.startTime);
        const rawEndMin = parseTimeToMinutes(b.endTime);
        const crossesMidnight = rawEndMin < startMin;
        const endMin = crossesMidnight
          ? 24 * 60
          : Math.max(startMin + 15, rawEndMin);
        return {
          ...b,
          startMinutes: startMin,
          endMinutes: endMin,
          accentColor: resolveBlockAccentColor(b),
          linkedTask: b.linkedTaskId ? taskById.get(b.linkedTaskId) ?? null : null,
          isOvernightStart: crossesMidnight,
          isOvernightContinuation: false,
        };
      });

    // Continuación de turnos nocturnos iniciados el día anterior (ej. 22:00 – 06:00)
    const prevDateKey = shiftDateKeyLocal(selectedDateKey, -1);
    const prevNightBlocks: EnrichedWorkBlock[] = allWorkBlocks
      .filter((b) => {
        if (b.deletedAt || b.isAllDay || b.dateKey !== prevDateKey) return false;
        const s = parseTimeToMinutes(b.startTime);
        const e = parseTimeToMinutes(b.endTime);
        return e < s && e > 0;
      })
      .map((b) => ({
        ...b,
        startMinutes: 0,
        endMinutes: Math.max(15, parseTimeToMinutes(b.endTime)),
        accentColor: resolveBlockAccentColor(b),
        linkedTask: b.linkedTaskId ? taskById.get(b.linkedTaskId) ?? null : null,
        isOvernightStart: false,
        isOvernightContinuation: true,
      }));

    return [...prevNightBlocks, ...sameDayTimed].sort(
      (a, b) => a.startMinutes - b.startMinutes
    );
  }, [allWorkBlocks, blocks, selectedDateKey, taskById]);

  const linkedTaskIdsOnDate = useMemo(() => {
    const set = new Set<string>();
    for (const b of blocks) {
      if (b.linkedTaskId) set.add(b.linkedTaskId);
    }
    return set;
  }, [blocks]);

  // Capa 2a: TODOS los recordatorios del día (con hora o solo fecha dueDate) como eventos del día
  const allDayReminders = useMemo<TaskRecord[]>(() => {
    const matching = allTasks.filter((t) => {
      if (t.deletedAt) return false;
      if (linkedTaskIdsOnDate.has(t.id)) return false;
      return getTaskEffectiveDateKey(t) === selectedDateKey;
    });
    return sortReminderTasks(matching);
  }, [allTasks, linkedTaskIdsOnDate, selectedDateKey]);

  // Capa 2b: Evaluaciones de Universidad vigentes en selectedDateKey (rango inicio → fin, destacando cierre)
  const allDayUniversityEvaluations = useMemo<
    CalendarUniversityEvaluationItem[]
  >(() => {
    const items: CalendarUniversityEvaluationItem[] = [];
    for (const ev of activeUniversityEvaluations) {
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      if (selectedDateKey < ev.startDate || selectedDateKey > effectiveEnd) {
        continue;
      }
      const course = universityCourseById.get(ev.courseId);
      if (!course) continue;
      const colorToken =
        UNIVERSITY_COURSE_COLORS[course.color] ?? UNIVERSITY_COURSE_COLORS.sand;
      items.push({
        evaluation: ev,
        course,
        accentColor: colorToken.swatch,
        isStartDay: selectedDateKey === ev.startDate,
        isEndDay: selectedDateKey === effectiveEnd,
        isSingleDay: ev.startDate === effectiveEnd,
        daysRemaining: diffDateKeys(effectiveEnd, selectedDateKey),
        temporalInfo: getEvaluationTemporalInfo(ev, todayKey),
      });
    }

    return items.sort((a, b) => {
      const aDone = a.evaluation.status === 'completed';
      const bDone = b.evaluation.status === 'completed';
      if (aDone !== bDone) return aDone ? 1 : -1;
      if (a.isEndDay !== b.isEndDay) return a.isEndDay ? -1 : 1;
      if (a.daysRemaining !== b.daysRemaining) {
        return a.daysRemaining - b.daysRemaining;
      }
      return a.evaluation.title.localeCompare(b.evaluation.title);
    });
  }, [activeUniversityEvaluations, universityCourseById, selectedDateKey, todayKey]);

  // Capa 2c: Recordatorios proyectados en su hora exacta (excluyendo los ya convertidos en bloque hoy)
  const timedReminders = useMemo<TaskRecord[]>(() => {
    return allTasks
      .filter(
        (t) =>
          !t.deletedAt &&
          !linkedTaskIdsOnDate.has(t.id) &&
          typeof t.reminderAt === 'number' &&
          Number.isFinite(t.reminderAt) &&
          getTodayDateKey(new Date(t.reminderAt)) === selectedDateKey
      )
      .sort((a, b) => (a.reminderAt ?? 0) - (b.reminderAt ?? 0));
  }, [allTasks, linkedTaskIdsOnDate, selectedDateKey]);

  // Recordatorios atrasados (solo al mirar Hoy, para que nunca se pierdan)
  const overdueReminders = useMemo<TaskRecord[]>(() => {
    if (selectedDateKey !== todayKey) return [];
    return allTasks
      .filter(
        (t) =>
          !t.deletedAt &&
          !t.isCompleted &&
          isTaskOverdue(t, nowMs, todayKey)
      )
      .sort((a, b) => (a.reminderAt ?? 0) - (b.reminderAt ?? 0));
  }, [allTasks, selectedDateKey, todayKey, nowMs]);

  // Capa 3: Hábitos anclados en su franja horaria recomendada
  const anchoredHabits = useMemo<AnchoredHabitItem[]>(() => {
    const result: AnchoredHabitItem[] = [];
    for (const habit of allHabits) {
      if (habit.deletedAt || habit.isArchived) continue;
      if (isHabitPausedOnDate(habit, selectedDateKey)) continue;
      if (!isHabitScheduledOnDate(habit, selectedDateKey)) continue;

      const anchor = resolveHabitAnchorTime(habit);
      if (!anchor) continue;

      const habitLogsList = logsByHabitId.get(habit.id) ?? [];
      const activeLog = habitLogsList.find((l) => l.dateKey === selectedDateKey);
      const stats = computeHabitStreakStats(habit, habitLogsList, todayKey);
      const computedStreak = Math.max(habit.streak, stats.currentStreak);
      const completedOnDate = Boolean(
        activeLog && (activeLog.status === 'completed' || activeLog.isCompleted)
      );

      result.push({
        habit,
        anchorTime: anchor.anchorTime,
        startMinutes: parseTimeToMinutes(anchor.anchorTime),
        isExactTime: anchor.isExactTime,
        activeCount: activeLog ? activeLog.completedCount : 0,
        completedOnDate,
        computedStreak,
      });
    }
    return result.sort((a, b) => a.startMinutes - b.startMinutes);
  }, [allHabits, logsByHabitId, selectedDateKey, todayKey]);

  // Bandeja "Sin Programar": tareas/recordatorios de hoy (o del día seleccionado) sin hora fija
  const unscheduledTasks = useMemo<TaskRecord[]>(() => {
    const filtered = allTasks.filter((t) => {
      if (t.deletedAt || t.isCompleted) return false;
      if (t.reminderAt !== null && t.reminderAt !== undefined) return false;
      if (linkedTaskIdsOnDate.has(t.id)) return false;

      if (selectedDateKey === todayKey) {
        return !t.dueDate || t.dueDate <= todayKey;
      }
      return t.dueDate === selectedDateKey;
    });
    return sortReminderTasks(filtered);
  }, [allTasks, linkedTaskIdsOnDate, selectedDateKey, todayKey]);

  // Banner "Ahora" en vivo: bloque en curso o cuánto falta para el siguiente
  const liveNextUp = useMemo<LiveNextUpInfo>(() => {
    if (selectedDateKey !== todayKey) {
      const firstBlock = timedBlocks[0];
      if (firstBlock) {
        return {
          status: 'upcoming',
          title: firstBlock.title,
          label: `Inicia a las ${firstBlock.startTime}`,
          accentColor: firstBlock.accentColor,
        };
      }
      return {
        status: 'clear',
        title: 'Día libre de bloques',
        label: 'Mantén presionado un hueco para agendar',
        accentColor: CALENDAR_COLORS.coral,
      };
    }

    const activeBlock = timedBlocks.find(
      (b) => nowMinutes >= b.startMinutes && nowMinutes < b.endMinutes
    );
    if (activeBlock) {
      const remaining = Math.max(1, activeBlock.endMinutes - nowMinutes);
      return {
        status: 'in_progress',
        title: activeBlock.title,
        label: `En curso · restan ${formatDurationShort(remaining)}`,
        accentColor: activeBlock.accentColor,
      };
    }

    type UpcomingCandidate = {
      startMinutes: number;
      title: string;
      accentColor: string;
    };
    const candidates: UpcomingCandidate[] = [];

    for (const b of timedBlocks) {
      if (b.startMinutes > nowMinutes) {
        candidates.push({
          startMinutes: b.startMinutes,
          title: b.title,
          accentColor: b.accentColor,
        });
      }
    }
    for (const r of timedReminders) {
      if (r.isCompleted || !r.reminderAt) continue;
      const d = new Date(r.reminderAt);
      const mins = d.getHours() * 60 + d.getMinutes();
      if (mins > nowMinutes) {
        candidates.push({
          startMinutes: mins,
          title: r.title,
          accentColor: CALENDAR_COLORS.reminderCoral,
        });
      }
    }
    for (const h of anchoredHabits) {
      if (!h.completedOnDate && h.startMinutes > nowMinutes) {
        candidates.push({
          startMinutes: h.startMinutes,
          title: h.habit.title,
          accentColor: CALENDAR_COLORS.habitEmerald,
        });
      }
    }

    candidates.sort((a, b) => a.startMinutes - b.startMinutes);
    const next = candidates[0];
    if (next) {
      const delta = next.startMinutes - nowMinutes;
      return {
        status: 'upcoming',
        title: next.title,
        label: `Próximo en ${formatDurationShort(delta)} · ${minutesToTime(next.startMinutes)}`,
        accentColor: next.accentColor,
      };
    }

    return {
      status: 'clear',
      title: 'Agenda despejada',
      label: 'Sin más bloques programados por hoy',
      accentColor: CALENDAR_COLORS.coral,
    };
  }, [
    selectedDateKey,
    todayKey,
    timedBlocks,
    timedReminders,
    anchoredHabits,
    nowMinutes,
  ]);

  // Compatibilidad con consumidores previos
  const reminderDateKeys = reminderDates;
  const timelineItems = useMemo<CalendarTimelineItem[]>(() => {
    const blockItems: CalendarTimelineItem[] = blocks.map((block) => ({
      kind: 'work_block',
      id: block.id,
      sortTime: block.startTime,
      block,
    }));
    const reminderItems: CalendarTimelineItem[] = timedReminders.map((task) => ({
      kind: 'reminder',
      id: task.id,
      sortTime: formatReminderClock(task.reminderAt) ?? '00:00',
      task,
    }));
    return [...blockItems, ...reminderItems].sort((a, b) =>
      a.sortTime.localeCompare(b.sortTime)
    );
  }, [blocks, timedReminders]);

  // --- CRUD Bloques / Eventos ---
  const addWorkBlock = useCallback(
    (input: CreateWorkBlockInput) => {
      return insertWorkBlockOfflineFirst({
        ...input,
        dateKey: input.dateKey ?? selectedDateKey,
        userId,
      });
    },
    [selectedDateKey, userId]
  );

  const updateWorkBlock = useCallback(
    (blockId: string, patch: UpdateWorkBlockInput) => {
      const existing = localStore.getWorkBlockById(blockId);
      if (!existing) return;

      const nextDateKey = patch.dateKey ?? existing.dateKey;
      const nextEndDateKey = normalizeMultiDayEndDateKey(
        nextDateKey,
        patch.endDateKey !== undefined ? patch.endDateKey : existing.endDateKey
      );
      const nextIsAllDay = nextEndDateKey
        ? true
        : patch.isAllDay !== undefined
          ? patch.isAllDay
          : Boolean(existing.isAllDay);
      const nextStartTime = nextIsAllDay
        ? '00:00'
        : patch.startTime ?? existing.startTime;
      const nextEndTime = nextIsAllDay
        ? '23:59'
        : patch.endTime ?? existing.endTime;
      const nextAlert =
        nextIsAllDay
          ? null
          : patch.alertMinutesBefore !== undefined
            ? patch.alertMinutesBefore
            : existing.alertMinutesBefore;
      const nextTitle =
        patch.title !== undefined
          ? patch.title.trim() || existing.title
          : existing.title;
      const nextLocation =
        patch.locationOrLink !== undefined
          ? patch.locationOrLink?.trim() || null
          : existing.locationOrLink;

      const scheduleChanged =
        nextDateKey !== existing.dateKey ||
        nextEndDateKey !== (existing.endDateKey ?? null) ||
        nextStartTime !== existing.startTime ||
        nextIsAllDay !== Boolean(existing.isAllDay) ||
        nextAlert !== existing.alertMinutesBefore ||
        nextTitle !== existing.title;

      if (scheduleChanged && existing.notificationId) {
        void cancelWorkBlockNotification(existing.notificationId);
      }

      const now = nextMonotonicTimestamp(existing.updatedAt);
      localStore.updateWorkBlock(blockId, {
        title: nextTitle,
        blockType: patch.blockType ?? existing.blockType,
        dateKey: nextDateKey,
        endDateKey: nextEndDateKey,
        startTime: nextStartTime,
        endTime: nextEndTime,
        isAllDay: nextIsAllDay,
        alertMinutesBefore: nextAlert,
        notificationId: scheduleChanged ? null : existing.notificationId,
        color: patch.color !== undefined ? patch.color : existing.color,
        locationOrLink: nextLocation,
        shiftKind: patch.shiftKind ?? existing.shiftKind ?? 'regular',
        extraMinutes:
          patch.extraMinutes !== undefined
            ? Math.max(0, Math.trunc(patch.extraMinutes))
            : existing.extraMinutes ?? 0,
        plannedStartTime:
          patch.plannedStartTime !== undefined
            ? patch.plannedStartTime
            : existing.plannedStartTime ?? null,
        plannedEndTime:
          patch.plannedEndTime !== undefined
            ? patch.plannedEndTime
            : existing.plannedEndTime ?? null,
        plannedTitle:
          patch.plannedTitle !== undefined
            ? patch.plannedTitle
            : existing.plannedTitle ?? null,
        overtimeNotes:
          patch.overtimeNotes !== undefined
            ? patch.overtimeNotes?.trim() || null
            : existing.overtimeNotes ?? null,
        isDirty: true,
        updatedAt: now,
      });

      const updated = localStore.getWorkBlockById(blockId);
      notifyDatabaseChanged();
      triggerBackgroundSync();

      if (scheduleChanged && updated) {
        scheduleWorkBlockAlertAsync(updated);
      }
    },
    []
  );

  const removeWorkBlock = useCallback((blockId: string) => {
    const existing = localStore.getWorkBlockById(blockId);
    if (existing?.notificationId) {
      void cancelWorkBlockNotification(existing.notificationId);
    }
    const now = nextMonotonicTimestamp(existing?.updatedAt);
    localStore.updateWorkBlock(blockId, {
      deletedAt: now,
      isDirty: true,
      updatedAt: now,
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  // --- Recordatorios y Tareas ---
  const toggleReminderComplete = useCallback((taskId: string) => {
    const existing = localStore.getTaskById(taskId);
    if (!existing) return;

    const now = nextMonotonicTimestamp(existing.updatedAt);
    const nextCompleted = !existing.isCompleted;

    localStore.updateTask(taskId, {
      isCompleted: nextCompleted,
      completedAt: nextCompleted ? now : null,
      isDirty: true,
      updatedAt: now,
    });

    if (nextCompleted && existing.notificationId) {
      void cancelTaskReminderNotification(existing.notificationId);
    } else if (
      !nextCompleted &&
      existing.reminderAt &&
      existing.reminderAt > Date.now()
    ) {
      void scheduleTaskReminderNotification({
        taskId,
        title: existing.title,
        notes: existing.notes,
        reminderAtMs: existing.reminderAt,
      }).then((notificationId) => {
        if (notificationId) {
          const latest = localStore.getTaskById(taskId);
          localStore.updateTask(taskId, {
            notificationId,
            isDirty: true,
            updatedAt: nextMonotonicTimestamp(latest?.updatedAt ?? now),
          });
          notifyDatabaseChanged();
          triggerBackgroundSync();
        }
      });
    }

    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const rescheduleReminderToSlot = useCallback(
    (taskId: string, dateKey: string, startMinutes: number) => {
      const existing = localStore.getTaskById(taskId);
      if (!existing) return;

      const clock = minutesToTime(startMinutes);
      const reminderAtMs = dateKeyAndTimeToEpochMs(dateKey, clock);
      const now = nextMonotonicTimestamp(existing.updatedAt);

      if (existing.notificationId) {
        void cancelTaskReminderNotification(existing.notificationId);
      }

      localStore.updateTask(taskId, {
        dueDate: dateKey,
        reminderAt: reminderAtMs,
        notified: false,
        notificationId: null,
        isCompleted: false,
        completedAt: null,
        isDirty: true,
        updatedAt: now,
      });

      notifyDatabaseChanged();
      triggerBackgroundSync();

      if (reminderAtMs > Date.now()) {
        void scheduleTaskReminderNotification({
          taskId,
          title: existing.title,
          notes: existing.notes,
          reminderAtMs,
        }).then((notificationId) => {
          if (notificationId) {
            const latest = localStore.getTaskById(taskId);
            localStore.updateTask(taskId, {
              notificationId,
              isDirty: true,
              updatedAt: nextMonotonicTimestamp(latest?.updatedAt ?? now),
            });
            notifyDatabaseChanged();
            triggerBackgroundSync();
          }
        });
      }
    },
    []
  );

  const scheduleUnscheduledTaskToSlot = useCallback(
    (
      taskId: string,
      dateKey: string,
      startMinutes: number,
      durationMinutes = 60
    ): WorkBlockRecord | null => {
      const task = localStore.getTaskById(taskId);
      if (!task) return null;

      const startTime = minutesToTime(startMinutes);
      const endTime = minutesToTime(
        Math.min(23 * 60 + 59, startMinutes + Math.max(15, durationMinutes))
      );
      const reminderAtMs = dateKeyAndTimeToEpochMs(dateKey, startTime);
      const now = nextMonotonicTimestamp(task.updatedAt);

      if (task.notificationId) {
        void cancelTaskReminderNotification(task.notificationId);
      }

      localStore.updateTask(taskId, {
        dueDate: dateKey,
        reminderAt: reminderAtMs,
        notified: false,
        notificationId: null,
        isDirty: true,
        updatedAt: now,
      });

      const block = insertWorkBlockOfflineFirst({
        title: task.title,
        blockType: 'personal',
        dateKey,
        startTime,
        endTime,
        alertMinutesBefore: 0,
        linkedTaskId: taskId,
        locationOrLink: task.notes || undefined,
        userId,
      });

      triggerCalendarHaptic('success');
      return block;
    },
    [userId]
  );

  const snoozeReminder = useCallback(
    (taskId: string, preset: SnoozePreset) => {
      return snoozeReminderOfflineFirst(taskId, preset);
    },
    []
  );

  // --- Evaluaciones de Universidad desde el Calendario ---
  const toggleUniversityEvaluationComplete = useCallback(
    (evaluationId: string): UniversityEvaluationStatus | null => {
      const existing = localStore.getUniversityEvaluationById(evaluationId);
      if (!existing) return null;

      const nextStatus: UniversityEvaluationStatus =
        existing.status === 'completed' ? 'pending' : 'completed';
      const now = nextMonotonicTimestamp(existing.updatedAt);
      const updated: UniversityEvaluationRecord = {
        ...existing,
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? now : null,
        isDirty: true,
        updatedAt: now,
      };

      localStore.upsertUniversityEvaluation(updated);

      if (Platform.OS !== 'web') {
        const course = localStore.getUniversityCourseById(updated.courseId);
        if (
          nextStatus === 'completed' ||
          !course ||
          course.deletedAt ||
          course.isArchived
        ) {
          void cancelUniversityEvaluationNotifications(updated.id);
        } else {
          void scheduleUniversityEvaluationNotifications({
            evaluationId: updated.id,
            courseName: course.name,
            title: updated.title,
            startDate: updated.startDate,
            endDate: updated.endDate,
            reminderEnabled: Boolean(updated.reminderEnabled),
            reminderTime: updated.reminderTime || '09:00',
            notifyLastDayEvening: Boolean(updated.notifyLastDayEvening),
            isCompleted: false,
          });
        }
      }

      triggerCalendarHaptic(nextStatus === 'completed' ? 'success' : 'light');
      notifyDatabaseChanged();
      triggerBackgroundSync();
      return nextStatus;
    },
    []
  );

  // --- Hábitos anclados en el calendario ---
  const toggleCalendarHabit = useCallback(
    (habitId: string, targetDateKey = selectedDateKey) => {
      const habit = localStore.getHabitById(habitId);
      if (!habit) return;

      const logId = `${habitId}_${targetDateKey}`;
      const existingLog = localStore.getHabitLogById(logId);
      const now = nextMonotonicTimestamp(
        Math.max(habit.updatedAt, existingLog?.updatedAt ?? 0)
      );
      const currentlyCompleted = Boolean(
        existingLog &&
          !existingLog.deletedAt &&
          (existingLog.isCompleted || existingLog.status === 'completed')
      );
      const willComplete = !currentlyCompleted;
      const beforeSnapshot = captureHabitSaveSnapshot(todayKey);

      localStore.upsertHabitLog({
        id: logId,
        habitId,
        userId: habit.userId || userId || localStore.getActiveUserId(),
        dateKey: targetDateKey,
        completedCount: willComplete ? Math.max(1, habit.targetPerDay) : 0,
        isCompleted: willComplete,
        status: willComplete ? 'completed' : 'partial',
        isDirty: true,
        deletedAt: willComplete ? null : now,
        updatedAt: now,
      });

      const allLogsForHabit = localStore
        .getAllHabitLogs()
        .filter((l) => l.habitId === habitId);
      const { currentStreak, bestStreak } = computeHabitStreakStats(
        habit,
        allLogsForHabit,
        todayKey
      );
      if (habit.streak !== currentStreak || habit.bestStreak !== bestStreak) {
        localStore.updateHabit(habitId, {
          streak: currentStreak,
          bestStreak,
          isDirty: true,
          updatedAt: nextMonotonicTimestamp(now),
        });
      }

      if (willComplete) {
        celebrateAfterHabitLogSave(todayKey, beforeSnapshot, true, { habitId });
      } else {
        triggerCalendarHaptic('light');
      }
      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    [selectedDateKey, todayKey, userId]
  );

  // --- Plantillas de Turnos de Trabajo (1-Tap Shift Painter) ---
  const seedDefaultShiftTemplatesIfEmpty = useCallback(() => {
    if (localStore.getShiftTemplates().length > 0) return;
    let ts = nextMonotonicTimestamp();
    DEFAULT_SHIFT_PRESETS.forEach((preset, idx) => {
      ts = nextMonotonicTimestamp(ts);
      const tpl: ShiftTemplateRecord = {
        id: createLocalId(),
        userId: userId || localStore.getActiveUserId(),
        name: preset.name,
        startTime: preset.startTime,
        endTime: preset.endTime,
        color: preset.color,
        alertMinutesBefore: preset.alertMinutesBefore,
        locationOrLink: preset.locationOrLink,
        sortOrder: idx,
        isDirty: true,
        deletedAt: null,
        createdAt: ts,
        updatedAt: ts,
      };
      localStore.upsertShiftTemplate(tpl);
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, [userId]);

  const createShiftTemplate = useCallback(
    (input: CreateShiftTemplateInput): ShiftTemplateRecord => {
      const existingCount = localStore.getShiftTemplates().length;
      const now = nextMonotonicTimestamp();
      const tpl: ShiftTemplateRecord = {
        id: createLocalId(),
        userId: userId || localStore.getActiveUserId(),
        name: input.name.trim(),
        startTime: input.startTime,
        endTime: input.endTime,
        color: input.color || CALENDAR_COLORS.shiftPurple,
        alertMinutesBefore: input.alertMinutesBefore ?? null,
        locationOrLink: input.locationOrLink?.trim() || null,
        sortOrder: existingCount,
        isDirty: true,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      localStore.upsertShiftTemplate(tpl);
      notifyDatabaseChanged();
      triggerBackgroundSync();
      return tpl;
    },
    [userId]
  );

  const deleteShiftTemplate = useCallback((templateId: string) => {
    const existing = localStore.getShiftTemplateById(templateId);
    if (!existing) return;
    const now = nextMonotonicTimestamp(existing.updatedAt);
    localStore.updateShiftTemplate(templateId, {
      deletedAt: now,
      isDirty: true,
      updatedAt: now,
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const updateShiftTemplate = useCallback(
    (
      templateId: string,
      patch: Partial<CreateShiftTemplateInput>,
      alsoUpdateExistingBlocks = false
    ) => {
      const existing = localStore.getShiftTemplateById(templateId);
      if (!existing) return;
      const now = nextMonotonicTimestamp(existing.updatedAt);
      const nextName =
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
      const nextStart = patch.startTime ?? existing.startTime;
      const nextEnd = patch.endTime ?? existing.endTime;
      const nextColor = patch.color ?? existing.color;
      const nextAlert =
        patch.alertMinutesBefore !== undefined
          ? patch.alertMinutesBefore
          : existing.alertMinutesBefore;
      const nextLoc =
        patch.locationOrLink !== undefined
          ? patch.locationOrLink?.trim() || null
          : existing.locationOrLink;

      localStore.updateShiftTemplate(templateId, {
        name: nextName,
        startTime: nextStart,
        endTime: nextEnd,
        color: nextColor,
        alertMinutesBefore: nextAlert,
        locationOrLink: nextLoc,
        isDirty: true,
        updatedAt: now,
      });

      if (alsoUpdateExistingBlocks) {
        let blockTs = now;
        for (const blk of localStore.getAllWorkBlocks()) {
          if (
            !blk.deletedAt &&
            blk.blockType === 'work_shift' &&
            blk.title === existing.name
          ) {
            blockTs = nextMonotonicTimestamp(Math.max(blockTs, blk.updatedAt));
            localStore.updateWorkBlock(blk.id, {
              title: nextName,
              startTime: nextStart,
              endTime: nextEnd,
              color: nextColor,
              alertMinutesBefore: nextAlert,
              locationOrLink: nextLoc,
              isDirty: true,
              updatedAt: blockTs,
            });
          }
        }
      }

      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    []
  );

  const applyRotation6x4Schedule = useCallback(
    (
      config: Rotation6x4Config
    ): {
      createdShifts: number;
      createdRestDays: number;
      clearedCount: number;
      preservedExtrasCount: number;
    } => {
      const startKey = config.startDateKey;
      const horizon = Math.max(1, Math.min(730, Math.round(config.horizonDays || 365)));
      const endKey = shiftDateKeyLocal(startKey, horizon - 1);
      const resolvedUserId = userId || localStore.getActiveUserId();
      let ts = nextMonotonicTimestamp();
      let clearedCount = 0;
      let preservedExtrasCount = 0;
      const protectedBaseShiftDates = new Set<string>();

      // 1. Limpiar turnos BASE y descansos 6x4 anteriores en [startKey, endKey],
      //    protegiendo siempre turnos extras, dobles turnos, permutas y jornadas extendidas
      for (const blk of localStore.getAllWorkBlocks()) {
        if (blk.deletedAt || blk.dateKey < startKey || blk.dateKey > endKey) {
          continue;
        }
        if (blk.blockType === 'work_shift') {
          if (isShiftModifiedOrExtra(blk)) {
            preservedExtrasCount += 1;
            const kind = blk.shiftKind ?? 'regular';
            if (kind === 'regular' || kind === 'swapped') {
              protectedBaseShiftDates.add(blk.dateKey);
            }
            continue;
          }
          if (blk.notificationId) {
            void cancelWorkBlockNotification(blk.notificationId);
          }
          ts = nextMonotonicTimestamp(Math.max(ts, blk.updatedAt));
          localStore.updateWorkBlock(blk.id, {
            deletedAt: ts,
            isDirty: true,
            updatedAt: ts,
          });
          clearedCount += 1;
        } else if (
          blk.blockType === 'break' &&
          blk.locationOrLink === 'Descanso 6×4'
        ) {
          ts = nextMonotonicTimestamp(Math.max(ts, blk.updatedAt));
          localStore.updateWorkBlock(blk.id, {
            deletedAt: ts,
            isDirty: true,
            updatedAt: ts,
          });
          clearedCount += 1;
        }
      }

      // 2. Generar rotación 6x4 (2 Mañanas, 2 Tardes, 2 Noches + 4 Días Libres)
      let createdShifts = 0;
      let createdRestDays = 0;
      const blocksForAlerts: WorkBlockRecord[] = [];

      for (let i = 0; i < horizon; i += 1) {
        const cyclePos = (i + config.cycleStartDayIndex) % 10;
        const dateKey = shiftDateKeyLocal(startKey, i);
        ts = nextMonotonicTimestamp(ts);

        if (cyclePos < 6) {
          if (protectedBaseShiftDates.has(dateKey)) {
            continue;
          }
          const slot =
            cyclePos < 2
              ? config.morning
              : cyclePos < 4
                ? config.afternoon
                : config.night;

          const record: WorkBlockRecord = {
            id: createLocalId(),
            userId: resolvedUserId,
            title: slot.title.trim() || 'Turno',
            blockType: 'work_shift',
            dateKey,
            endDateKey: null,
            startTime: slot.startTime,
            endTime: slot.endTime,
            isAllDay: false,
            alertMinutesBefore: config.alertMinutesBefore ?? null,
            notificationId: null,
            color: slot.color,
            linkedTaskId: null,
            locationOrLink: 'Rotación 6×4',
            isRecurring: false,
            recurrenceDays: null,
            shiftKind: 'regular',
            extraMinutes: 0,
            plannedStartTime: null,
            plannedEndTime: null,
            plannedTitle: null,
            overtimeNotes: null,
            isDirty: true,
            deletedAt: null,
            createdAt: ts,
            updatedAt: ts,
          };
          localStore.upsertWorkBlock(record);
          createdShifts += 1;

          if (i < 14 && config.alertMinutesBefore !== null) {
            blocksForAlerts.push(record);
          }
        } else if (config.rest.enabled) {
          const restDayIndex = cyclePos - 5; // 1..4
          const restRecord: WorkBlockRecord = {
            id: createLocalId(),
            userId: resolvedUserId,
            title: `${config.rest.title.trim() || 'Día Libre'} (${restDayIndex}/4)`,
            blockType: 'break',
            dateKey,
            endDateKey: null,
            startTime: '00:00',
            endTime: '23:59',
            isAllDay: true,
            alertMinutesBefore: null,
            notificationId: null,
            color: config.rest.color || CALENDAR_COLORS.habitEmerald,
            linkedTaskId: null,
            locationOrLink: 'Descanso 6×4',
            isRecurring: false,
            recurrenceDays: null,
            shiftKind: 'regular',
            extraMinutes: 0,
            plannedStartTime: null,
            plannedEndTime: null,
            plannedTitle: null,
            overtimeNotes: null,
            isDirty: true,
            deletedAt: null,
            createdAt: ts,
            updatedAt: ts,
          };
          localStore.upsertWorkBlock(restRecord);
          createdRestDays += 1;
        }
      }

      triggerCalendarHaptic('success');
      notifyDatabaseChanged();
      triggerBackgroundSync();

      for (const blk of blocksForAlerts) {
        scheduleWorkBlockAlertAsync(blk);
      }

      return {
        createdShifts,
        createdRestDays,
        clearedCount,
        preservedExtrasCount,
      };
    },
    [userId]
  );

  const extendRotation6x4ByOneYear = useCallback(
    (
      overrideConfig?: Partial<Rotation6x4Config>
    ): {
      ok: boolean;
      startDateKey: string;
      endDateKey: string;
      createdShifts: number;
      createdRestDays: number;
      preservedExtrasCount: number;
    } => {
      const detected = detectLastRotation6x4State(localStore.getAllWorkBlocks());
      if (!detected) {
        return {
          ok: false,
          startDateKey: selectedDateKey,
          endDateKey: selectedDateKey,
          createdShifts: 0,
          createdRestDays: 0,
          preservedExtrasCount: 0,
        };
      }

      const defaults = DEFAULT_ROTATION_6X4_CONFIG(detected.nextStartDateKey);
      const mergedConfig: Rotation6x4Config = {
        ...defaults,
        startDateKey: detected.nextStartDateKey,
        cycleStartDayIndex: detected.nextCycleStartDayIndex,
        horizonDays: 365,
        alertMinutesBefore:
          overrideConfig?.alertMinutesBefore !== undefined
            ? overrideConfig.alertMinutesBefore
            : detected.alertMinutesBefore,
        morning: {
          ...defaults.morning,
          color: detected.morningColor,
          ...(overrideConfig?.morning ?? {}),
        },
        afternoon: {
          ...defaults.afternoon,
          color: detected.afternoonColor,
          ...(overrideConfig?.afternoon ?? {}),
        },
        night: {
          ...defaults.night,
          color: detected.nightColor,
          ...(overrideConfig?.night ?? {}),
        },
        rest: {
          ...defaults.rest,
          enabled:
            overrideConfig?.rest?.enabled !== undefined
              ? overrideConfig.rest.enabled
              : detected.restEnabled,
          color: overrideConfig?.rest?.color ?? detected.restColor,
        },
      };

      const res = applyRotation6x4Schedule(mergedConfig);
      return {
        ok: true,
        startDateKey: detected.nextStartDateKey,
        endDateKey: detected.nextEndDateKey,
        createdShifts: res.createdShifts,
        createdRestDays: res.createdRestDays,
        preservedExtrasCount: res.preservedExtrasCount,
      };
    },
    [applyRotation6x4Schedule, selectedDateKey]
  );

  const migrateLegacyFutureShiftsToStandard = useCallback((): number => {
    let ts = nextMonotonicTimestamp();
    let updatedCount = 0;

    for (const blk of localStore.getAllWorkBlocks()) {
      if (!isLegacyUnmodifiedFutureShift(blk, todayKey)) continue;
      const slot = detectStandardShiftSlot(blk.title);
      if (!slot) continue;
      const std = STANDARD_SHIFTS_6X4[slot];
      ts = nextMonotonicTimestamp(Math.max(ts, blk.updatedAt));
      localStore.updateWorkBlock(blk.id, {
        startTime: std.startTime,
        endTime: std.endTime,
        isDirty: true,
        updatedAt: ts,
      });
      updatedCount += 1;
    }

    // También actualizar plantillas legadas si siguen en 06-14 / 14-22 / 22-06
    for (const tpl of localStore.getShiftTemplates()) {
      const slot = detectStandardShiftSlot(tpl.name);
      if (!slot) continue;
      const legacy = LEGACY_6X4_SHIFT_TIMES[slot];
      if (tpl.startTime === legacy.startTime && tpl.endTime === legacy.endTime) {
        const std = STANDARD_SHIFTS_6X4[slot];
        ts = nextMonotonicTimestamp(Math.max(ts, tpl.updatedAt));
        localStore.updateShiftTemplate(tpl.id, {
          startTime: std.startTime,
          endTime: std.endTime,
          isDirty: true,
          updatedAt: ts,
        });
      }
    }

    if (updatedCount > 0) {
      triggerCalendarHaptic('success');
      notifyDatabaseChanged();
      triggerBackgroundSync();
    }
    return updatedCount;
  }, [todayKey]);

  const extendShiftOnDate = useCallback((input: ExtendShiftInput): boolean => {
    const existing = localStore.getWorkBlockById(input.blockId);
    if (!existing || existing.deletedAt || existing.blockType !== 'work_shift') {
      return false;
    }

    const baseStart = existing.plannedStartTime || existing.startTime;
    const baseEnd = existing.plannedEndTime || existing.endTime;
    const baseTitle = existing.plannedTitle || existing.title;
    const safeExtra = Math.max(0, Math.round(input.extraMinutes));

    const computedTimes =
      input.customStartTime && input.customEndTime
        ? {
            startTime: input.customStartTime,
            endTime: input.customEndTime,
          }
        : computeExtendedShiftTimes(
            baseStart,
            baseEnd,
            safeExtra,
            input.direction ?? 'after'
          );

    const now = nextMonotonicTimestamp(existing.updatedAt);
    localStore.updateWorkBlock(existing.id, {
      startTime: computedTimes.startTime,
      endTime: computedTimes.endTime,
      extraMinutes: safeExtra,
      plannedStartTime: safeExtra > 0 || existing.shiftKind === 'swapped' ? baseStart : null,
      plannedEndTime: safeExtra > 0 || existing.shiftKind === 'swapped' ? baseEnd : null,
      plannedTitle: safeExtra > 0 || existing.shiftKind === 'swapped' ? baseTitle : null,
      overtimeNotes:
        input.notes !== undefined
          ? input.notes?.trim() || null
          : existing.overtimeNotes ?? null,
      isDirty: true,
      updatedAt: now,
    });

    triggerCalendarHaptic('success');
    notifyDatabaseChanged();
    triggerBackgroundSync();
    return true;
  }, []);

  const swapShiftOnDate = useCallback((input: SwapShiftInput): boolean => {
    const existing = localStore.getWorkBlockById(input.blockId);
    if (!existing || existing.deletedAt || existing.blockType !== 'work_shift') {
      return false;
    }

    const baseStart = existing.plannedStartTime || existing.startTime;
    const baseEnd = existing.plannedEndTime || existing.endTime;
    const baseTitle = existing.plannedTitle || existing.title;
    const safeExtra = Math.max(0, Math.round(input.extraMinutes ?? 0));
    const now = nextMonotonicTimestamp(existing.updatedAt);

    localStore.updateWorkBlock(existing.id, {
      title: input.newTitle.trim() || existing.title,
      startTime: input.newStartTime,
      endTime: input.newEndTime,
      color: input.newColor,
      shiftKind: 'swapped',
      extraMinutes: safeExtra,
      plannedStartTime: baseStart,
      plannedEndTime: baseEnd,
      plannedTitle: baseTitle,
      overtimeNotes: input.notes?.trim() || null,
      isDirty: true,
      updatedAt: now,
    });

    triggerCalendarHaptic('success');
    notifyDatabaseChanged();
    triggerBackgroundSync();
    return true;
  }, []);

  const addExtraOrDoubleShift = useCallback(
    (input: AddExtraShiftInput): WorkBlockRecord => {
      const duration = computeShiftDurationMinutes(input.startTime, input.endTime);
      const safeExtra = Math.max(
        0,
        Math.round(
          input.extraMinutes !== undefined ? input.extraMinutes : duration
        )
      );
      const created = insertWorkBlockOfflineFirst({
        title: input.title.trim() || 'Turno Extra',
        blockType: 'work_shift',
        dateKey: input.dateKey,
        startTime: input.startTime,
        endTime: input.endTime,
        isAllDay: false,
        alertMinutesBefore: 60,
        color: input.color,
        locationOrLink:
          input.kind === 'double_shift' ? 'Doble turno' : 'Turno extra',
        shiftKind: input.kind,
        extraMinutes: safeExtra,
        overtimeNotes: input.notes?.trim() || null,
        userId,
      });
      triggerCalendarHaptic('success');
      return created;
    },
    [userId]
  );

  const revertShiftAdjustment = useCallback((blockId: string): boolean => {
    const existing = localStore.getWorkBlockById(blockId);
    if (!existing || existing.deletedAt) return false;

    const kind = existing.shiftKind ?? 'regular';
    const now = nextMonotonicTimestamp(existing.updatedAt);

    if (kind === 'extra_shift' || kind === 'double_shift') {
      if (existing.notificationId) {
        void cancelWorkBlockNotification(existing.notificationId);
      }
      localStore.updateWorkBlock(blockId, {
        deletedAt: now,
        isDirty: true,
        updatedAt: now,
      });
    } else {
      const restoredTitle = existing.plannedTitle || existing.title;
      const restoredSlot = detectStandardShiftSlot(restoredTitle);
      const restoredColor = restoredSlot
        ? STANDARD_SHIFTS_6X4[restoredSlot].color
        : existing.color;
      localStore.updateWorkBlock(blockId, {
        title: restoredTitle,
        startTime: existing.plannedStartTime || existing.startTime,
        endTime: existing.plannedEndTime || existing.endTime,
        color: restoredColor,
        shiftKind: 'regular',
        extraMinutes: 0,
        plannedStartTime: null,
        plannedEndTime: null,
        plannedTitle: null,
        overtimeNotes: null,
        isDirty: true,
        updatedAt: now,
      });
    }

    triggerCalendarHaptic('light');
    notifyDatabaseChanged();
    triggerBackgroundSync();
    return true;
  }, []);

  const clearFutureShifts = useCallback(
    (startDateKey: string, horizonDays = 365): number => {
      const horizon = Math.max(1, Math.min(730, Math.round(horizonDays || 365)));
      const endKey = shiftDateKeyLocal(startDateKey, horizon - 1);
      let ts = nextMonotonicTimestamp();
      let cleared = 0;

      for (const blk of localStore.getAllWorkBlocks()) {
        const isManaged =
          blk.blockType === 'work_shift' ||
          (blk.blockType === 'break' && blk.locationOrLink === 'Descanso 6×4');
        if (
          !blk.deletedAt &&
          isManaged &&
          blk.dateKey >= startDateKey &&
          blk.dateKey <= endKey
        ) {
          if (blk.notificationId) {
            void cancelWorkBlockNotification(blk.notificationId);
          }
          ts = nextMonotonicTimestamp(Math.max(ts, blk.updatedAt));
          localStore.updateWorkBlock(blk.id, {
            deletedAt: ts,
            isDirty: true,
            updatedAt: ts,
          });
          cleared += 1;
        }
      }

      if (cleared > 0) {
        triggerCalendarHaptic('light');
        notifyDatabaseChanged();
        triggerBackgroundSync();
      }
      return cleared;
    },
    []
  );

  const paintShiftOnDate = useCallback(
    (templateIdOrErase: string, dateKey: string) => {
      const existingShifts = localStore
        .getAllWorkBlocks()
        .filter((b) => b.dateKey === dateKey && b.blockType === 'work_shift');

      for (const shift of existingShifts) {
        if (shift.notificationId) {
          void cancelWorkBlockNotification(shift.notificationId);
        }
        const delTs = nextMonotonicTimestamp(shift.updatedAt);
        localStore.updateWorkBlock(shift.id, {
          deletedAt: delTs,
          isDirty: true,
          updatedAt: delTs,
        });
      }

      if (templateIdOrErase === 'erase') {
        triggerCalendarHaptic('light');
        notifyDatabaseChanged();
        triggerBackgroundSync();
        return;
      }

      const tpl = localStore.getShiftTemplateById(templateIdOrErase);
      if (!tpl) {
        notifyDatabaseChanged();
        triggerBackgroundSync();
        return;
      }

      triggerCalendarHaptic('medium');
      insertWorkBlockOfflineFirst({
        title: tpl.name,
        blockType: 'work_shift',
        dateKey,
        startTime: tpl.startTime,
        endTime: tpl.endTime,
        color: tpl.color,
        alertMinutesBefore:
          tpl.alertMinutesBefore === 0 ||
          tpl.alertMinutesBefore === 15 ||
          tpl.alertMinutesBefore === 60
            ? tpl.alertMinutesBefore
            : null,
        locationOrLink: tpl.locationOrLink || 'Turno programado',
        userId,
      });
    },
    [userId]
  );

  const paintShiftOnWeekdays = useCallback(
    (templateIdOrErase: string, weekDateKeys: string[]) => {
      // Lunes a Viernes (primeros 5 elementos de la semana L-D)
      const weekdays = weekDateKeys.slice(0, 5);
      for (const dk of weekdays) {
        paintShiftOnDate(templateIdOrErase, dk);
      }
      triggerCalendarHaptic('success');
    },
    [paintShiftOnDate]
  );

  const getShiftBlockForDate = useCallback(
    (dateKey: string): WorkBlockRecord | null => {
      return (
        allWorkBlocks.find(
          (b) =>
            !b.deletedAt && b.dateKey === dateKey && b.blockType === 'work_shift'
        ) ?? null
      );
    },
    [allWorkBlocks]
  );

  const getShiftBlocksForDate = useCallback(
    (dateKey: string): WorkBlockRecord[] => {
      return allWorkBlocks
        .filter(
          (b) =>
            !b.deletedAt && b.dateKey === dateKey && b.blockType === 'work_shift'
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
    },
    [allWorkBlocks]
  );

  const bringOverdueReminderToNow = useCallback(
    (taskId: string) => {
      const targetMin = snapMinutes(nowMinutes, 15);
      rescheduleReminderToSlot(taskId, todayKey, targetMin);
      triggerCalendarHaptic('medium');
    },
    [nowMinutes, rescheduleReminderToSlot, todayKey]
  );

  const handleSelectDateKey = useCallback((nextKey: string) => {
    setSelectedDateKey(nextKey);
    const dt = dateKeyToLocalDate(nextKey);
    setCalendarMonth({ year: dt.getFullYear(), month: dt.getMonth() });
  }, []);

  const goToPrevMonth = useCallback(() => {
    setCalendarMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  }, []);

  const goToNextMonth = useCallback(() => {
    setCalendarMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  }, []);

  const goToToday = useCallback(() => {
    const now = new Date();
    const key = getTodayDateKey(now);
    setSelectedDateKey(key);
    setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() });
  }, []);

  return {
    todayKey,
    nowDate,
    nowMinutes,
    selectedDateKey,
    selectedHoliday,
    setSelectedDateKey: handleSelectDateKey,
    calendarMonth,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    allWorkBlocks,
    allTasks,
    allUniversityCourses: activeUniversityCourses,
    allUniversityEvaluations: activeUniversityEvaluations,
    blocks,
    allDayBlocks,
    allDayReminders,
    allDayUniversityEvaluations,
    timedBlocks,
    timedReminders,
    overdueReminders,
    anchoredHabits,
    unscheduledTasks,
    liveNextUp,
    shiftTemplates,
    upcomingRestPeriods,
    lastRotation6x4State,
    legacyFutureShiftsCount,
    timelineItems,
    reminderDateKeys,
    getDayActivityDots,
    getShiftBlockForDate,
    getShiftBlocksForDate,
    addWorkBlock,
    updateWorkBlock,
    removeWorkBlock,
    toggleReminderComplete,
    toggleUniversityEvaluationComplete,
    rescheduleReminderToSlot,
    scheduleUnscheduledTaskToSlot,
    bringOverdueReminderToNow,
    snoozeReminder,
    toggleCalendarHabit,
    seedDefaultShiftTemplatesIfEmpty,
    createShiftTemplate,
    updateShiftTemplate,
    deleteShiftTemplate,
    paintShiftOnDate,
    paintShiftOnWeekdays,
    applyRotation6x4Schedule,
    extendRotation6x4ByOneYear,
    migrateLegacyFutureShiftsToStandard,
    extendShiftOnDate,
    swapShiftOnDate,
    addExtraOrDoubleShift,
    revertShiftAdjustment,
    clearFutureShifts,
  };
}
