import { Platform } from 'react-native';
import type {
  TaskRecord,
  HabitRecord,
  HabitLogRecord,
  HabitRewardRecord,
  WorkBlockRecord,
  ShiftTemplateRecord,
  NotePageRecord,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  MonthlyReportRecord,
  PayrollSettingsRecord,
  WorkBlockShiftKind,
  SyncChangeset,
  SyncBatchResponse,
} from '@organiza/shared/schema';
import {
  doesWorkBlockCoverDate,
  normalizeMultiDayEndDateKey,
} from '@organiza/shared/shiftInitials';
import {
  createLocalId,
  getTodayDateKey,
  notifyDatabaseChanged,
  rankNotePagesInMemory,
  subscribeDatabaseChanges,
  type LocalDatabaseEngine,
} from './seedData';

export {
  createLocalId,
  getTodayDateKey,
  notifyDatabaseChanged,
  subscribeDatabaseChanges,
  type LocalDatabaseEngine,
};

const LEGACY_STORAGE_KEYS = [
  'organiza_local_web_v1',
  'organiza_offline_guest_enabled',
] as const;

interface CloudCacheState {
  activeUserId: string;
  lastSyncedAt: number;
  tasks: Record<string, TaskRecord>;
  habits: Record<string, HabitRecord>;
  habitLogs: Record<string, HabitLogRecord>;
  habitRewards: Record<string, HabitRewardRecord>;
  workBlocks: Record<string, WorkBlockRecord>;
  shiftTemplates: Record<string, ShiftTemplateRecord>;
  notePages: Record<string, NotePageRecord>;
  universityCourses: Record<string, UniversityCourseRecord>;
  universityEvaluations: Record<string, UniversityEvaluationRecord>;
  monthlyReports: Record<string, MonthlyReportRecord>;
  payrollSettings: Record<string, PayrollSettingsRecord>;
}

let memoryState: CloudCacheState = {
  activeUserId: '',
  lastSyncedAt: 0,
  tasks: {},
  habits: {},
  habitLogs: {},
  habitRewards: {},
  workBlocks: {},
  shiftTemplates: {},
  notePages: {},
  universityCourses: {},
  universityEvaluations: {},
  monthlyReports: {},
  payrollSettings: {},
};

function createEmptyCollections(): Pick<
  CloudCacheState,
  | 'tasks'
  | 'habits'
  | 'habitLogs'
  | 'habitRewards'
  | 'workBlocks'
  | 'shiftTemplates'
  | 'notePages'
  | 'universityCourses'
  | 'universityEvaluations'
  | 'monthlyReports'
  | 'payrollSettings'
> {
  return {
    tasks: {},
    habits: {},
    habitLogs: {},
    habitRewards: {},
    workBlocks: {},
    shiftTemplates: {},
    notePages: {},
    universityCourses: {},
    universityEvaluations: {},
    monthlyReports: {},
    payrollSettings: {},
  };
}

function normalizeHabitRecord(raw: HabitRecord): HabitRecord {
  return {
    ...raw,
    habitType: raw.habitType ?? 'binary',
    unit: raw.unit ?? null,
    scheduledDays:
      raw.scheduledDays ??
      (raw.frequency === 'weekdays'
        ? '[1,2,3,4,5]'
        : raw.frequency === 'weekends'
          ? '[0,6]'
          : '[0,1,2,3,4,5,6]'),
    bestStreak: raw.bestStreak ?? raw.streak ?? 0,
    weeklyGoal: raw.weeklyGoal ?? null,
    isPaused: Boolean(raw.isPaused),
    pausedUntil: raw.pausedUntil ?? null,
    timeOfDay: raw.timeOfDay ?? 'any',
    isArchived: Boolean(raw.isArchived),
  };
}

function normalizeHabitLogRecord(raw: HabitLogRecord): HabitLogRecord {
  return {
    ...raw,
    isCompleted: Boolean(raw.isCompleted),
    status: raw.status ?? (raw.isCompleted ? 'completed' : 'partial'),
  };
}

function normalizeTaskRecord(raw: TaskRecord): TaskRecord {
  return {
    ...raw,
    isFlagged: Boolean(raw.isFlagged),
    isCompleted: Boolean(raw.isCompleted),
    notified: Boolean(raw.notified),
    sourcePageId: raw.sourcePageId ?? null,
    sourceBlockId: raw.sourceBlockId ?? null,
  };
}

function normalizeNotePageRecord(raw: NotePageRecord): NotePageRecord {
  return {
    ...raw,
    blocksJson: raw.blocksJson ?? null,
    isPinned: Boolean(raw.isPinned),
    sortOrder: raw.sortOrder ?? 0,
  };
}

const VALID_SHIFT_KINDS: ReadonlySet<WorkBlockShiftKind> = new Set([
  'regular',
  'extra_shift',
  'double_shift',
  'swapped',
]);

function normalizeWorkBlockRecord(raw: WorkBlockRecord): WorkBlockRecord {
  const safeKind: WorkBlockShiftKind = VALID_SHIFT_KINDS.has(
    raw.shiftKind as WorkBlockShiftKind
  )
    ? (raw.shiftKind as WorkBlockShiftKind)
    : 'regular';
  return {
    ...raw,
    endDateKey: normalizeMultiDayEndDateKey(raw.dateKey, raw.endDateKey),
    isAllDay: Boolean(raw.isAllDay),
    alertMinutesBefore: raw.alertMinutesBefore ?? null,
    notificationId: raw.notificationId ?? null,
    color: raw.color ?? null,
    linkedTaskId: raw.linkedTaskId ?? null,
    locationOrLink: raw.locationOrLink ?? null,
    isRecurring: Boolean(raw.isRecurring),
    recurrenceDays: raw.recurrenceDays ?? null,
    shiftKind: safeKind,
    extraMinutes: Math.max(0, Math.trunc(Number(raw.extraMinutes ?? 0) || 0)),
    plannedStartTime: raw.plannedStartTime ?? null,
    plannedEndTime: raw.plannedEndTime ?? null,
    plannedTitle: raw.plannedTitle ?? null,
    overtimeNotes: raw.overtimeNotes ?? null,
  };
}

function normalizeShiftTemplateRecord(raw: ShiftTemplateRecord): ShiftTemplateRecord {
  return {
    ...raw,
    color: raw.color || '#7C3AED',
    alertMinutesBefore: raw.alertMinutesBefore ?? null,
    locationOrLink: raw.locationOrLink ?? null,
    sortOrder: raw.sortOrder ?? 0,
  };
}

function normalizeUniversityCourseRecord(
  raw: UniversityCourseRecord
): UniversityCourseRecord {
  return {
    ...raw,
    color: raw.color || 'sand',
    sortOrder: raw.sortOrder ?? 0,
    isArchived: Boolean(raw.isArchived),
  };
}

function normalizeUniversityEvaluationRecord(
  raw: UniversityEvaluationRecord
): UniversityEvaluationRecord {
  return {
    ...raw,
    status: raw.status || 'pending',
    reminderEnabled:
      raw.reminderEnabled !== undefined ? Boolean(raw.reminderEnabled) : true,
    reminderTime: raw.reminderTime || '09:00',
    notifyLastDayEvening:
      raw.notifyLastDayEvening !== undefined
        ? Boolean(raw.notifyLastDayEvening)
        : true,
    timezone: raw.timezone || 'America/Santiago',
    lastNotifiedDate: raw.lastNotifiedDate ?? null,
    lastEveningNotifiedDate: raw.lastEveningNotifiedDate ?? null,
    notes: raw.notes ?? null,
    completedAt: raw.completedAt ?? null,
    sortOrder: raw.sortOrder ?? 0,
  };
}

function normalizeMonthlyReportRecord(
  raw: MonthlyReportRecord
): MonthlyReportRecord {
  return {
    ...raw,
    periodStartDateKey: raw.periodStartDateKey ?? null,
    periodEndDateKey: raw.periodEndDateKey ?? null,
    workedHolidaysCount: Number(raw.workedHolidaysCount ?? 0) || 0,
    extraShiftsDaysCount: Math.max(0, Number(raw.extraShiftsDaysCount ?? 0) || 0),
    extraMinutesTotal: Math.max(0, Number(raw.extraMinutesTotal ?? 0) || 0),
    estimatedOvertimePayClp: Math.max(
      0,
      Number(raw.estimatedOvertimePayClp ?? 0) || 0
    ),
    eventsCount: Number(raw.eventsCount ?? 0) || 0,
    habitsCompletionPercent: Math.max(
      0,
      Math.min(100, Number(raw.habitsCompletionPercent ?? 0) || 0)
    ),
    habitsCompletedCount: Number(raw.habitsCompletedCount ?? 0) || 0,
    habitsScheduledCount: Number(raw.habitsScheduledCount ?? 0) || 0,
    evaluationsCompleted: Number(raw.evaluationsCompleted ?? 0) || 0,
    evaluationsTotal: Number(raw.evaluationsTotal ?? 0) || 0,
    remindersCompleted: Number(raw.remindersCompleted ?? 0) || 0,
    remindersTotal: Number(raw.remindersTotal ?? 0) || 0,
    summaryText: raw.summaryText ?? '',
    detailsJson: raw.detailsJson ?? '{}',
    generatedAt: raw.generatedAt || raw.createdAt || Date.now(),
  };
}

function normalizePayrollSettingsRecord(
  raw: PayrollSettingsRecord
): PayrollSettingsRecord {
  const cutoff = Number(raw.defaultCutoffDay);
  const weekly = Number(raw.weeklyHoursRegime);
  const ordinary = Number(raw.ordinaryHourlyRate);
  const mult = Number(raw.overtimeMultiplierPercent);
  const custom =
    raw.customOvertimeHourlyRate !== null &&
    raw.customOvertimeHourlyRate !== undefined
      ? Number(raw.customOvertimeHourlyRate)
      : null;

  return {
    ...raw,
    defaultCutoffDay:
      Number.isFinite(cutoff) && cutoff >= 1 && cutoff <= 31
        ? Math.trunc(cutoff)
        : 28,
    cutoffOverridesJson: raw.cutoffOverridesJson || '{}',
    weeklyHoursRegime:
      Number.isFinite(weekly) && weekly >= 1 && weekly <= 60
        ? Math.trunc(weekly)
        : 42,
    ordinaryHourlyRate:
      Number.isFinite(ordinary) && ordinary >= 0 ? Math.round(ordinary) : 3072,
    overtimeMultiplierPercent:
      Number.isFinite(mult) && mult >= 100 && mult <= 400
        ? Math.round(mult)
        : 150,
    customOvertimeHourlyRate:
      custom !== null && Number.isFinite(custom) && custom > 0
        ? Math.round(custom)
        : null,
  };
}

function parseRecurrenceDaysList(raw?: string | null): number[] {
  if (!raw) return [1, 2, 3, 4, 5];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fallback
  }
  return [1, 2, 3, 4, 5];
}

function getDayOfWeekFromKey(dateKey: string): number {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date().getDay();
  }
  return new Date(y, m - 1, d).getDay();
}

/**
 * Garantiza marcas de tiempo estrictamente crecientes para evitar conflictos
 * por desfase de reloj entre dispositivos.
 */
export function nextMonotonicTimestamp(previousUpdatedAt?: number | null): number {
  return Math.max(Date.now(), (previousUpdatedAt ?? 0) + 1);
}

/**
 * Elimina claves heredadas del antiguo modo local en Web.
 */
export function clearLegacyLocalStorageData(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignorar restricciones de almacenamiento del navegador
  }
}

/**
 * Caché reactivo en memoria sincronizado 100% con Cloudflare D1.
 * Unificado para Web, iOS y Android sin persistencia local independiente.
 */
export const localStore: LocalDatabaseEngine = {
  getActiveUserId(): string {
    return memoryState.activeUserId;
  },

  getLastSyncedAt(): number {
    return memoryState.lastSyncedAt;
  },

  resetForUser(userId: string): void {
    const cleanId = userId.trim();
    if (memoryState.activeUserId === cleanId) {
      return;
    }
    memoryState = {
      activeUserId: cleanId,
      lastSyncedAt: 0,
      ...createEmptyCollections(),
    };
    notifyDatabaseChanged();
  },

  clearAll(): void {
    memoryState = {
      activeUserId: '',
      lastSyncedAt: 0,
      ...createEmptyCollections(),
    };
    notifyDatabaseChanged();
  },

  replaceAllFromCloud(response: SyncBatchResponse): void {
    const nextCollections = createEmptyCollections();

    for (const remoteTask of response.changes.tasks ?? []) {
      nextCollections.tasks[remoteTask.id] = normalizeTaskRecord({
        ...remoteTask,
        isDirty: false,
      });
    }
    for (const remoteHabit of response.changes.habits ?? []) {
      nextCollections.habits[remoteHabit.id] = normalizeHabitRecord({
        ...remoteHabit,
        isDirty: false,
      });
    }
    for (const remoteLog of response.changes.habitLogs ?? []) {
      nextCollections.habitLogs[remoteLog.id] = normalizeHabitLogRecord({
        ...remoteLog,
        isDirty: false,
      });
    }
    for (const remoteReward of response.changes.habitRewards ?? []) {
      nextCollections.habitRewards[remoteReward.id] = {
        ...remoteReward,
        isDirty: false,
      };
    }
    for (const remoteBlock of response.changes.workBlocks ?? []) {
      nextCollections.workBlocks[remoteBlock.id] = normalizeWorkBlockRecord({
        ...remoteBlock,
        isDirty: false,
      });
    }
    for (const remoteTpl of response.changes.shiftTemplates ?? []) {
      nextCollections.shiftTemplates[remoteTpl.id] = normalizeShiftTemplateRecord({
        ...remoteTpl,
        isDirty: false,
      });
    }
    for (const remoteNote of response.changes.notePages ?? []) {
      nextCollections.notePages[remoteNote.id] = normalizeNotePageRecord({
        ...remoteNote,
        isDirty: false,
      });
    }
    for (const remoteCourse of response.changes.universityCourses ?? []) {
      nextCollections.universityCourses[remoteCourse.id] =
        normalizeUniversityCourseRecord({
          ...remoteCourse,
          isDirty: false,
        });
    }
    for (const remoteEval of response.changes.universityEvaluations ?? []) {
      nextCollections.universityEvaluations[remoteEval.id] =
        normalizeUniversityEvaluationRecord({
          ...remoteEval,
          isDirty: false,
        });
    }
    for (const remoteReport of response.changes.monthlyReports ?? []) {
      nextCollections.monthlyReports[remoteReport.id] =
        normalizeMonthlyReportRecord({
          ...remoteReport,
          isDirty: false,
        });
    }
    for (const remotePayroll of response.changes.payrollSettings ?? []) {
      nextCollections.payrollSettings[remotePayroll.id] =
        normalizePayrollSettingsRecord({
          ...remotePayroll,
          isDirty: false,
        });
    }

    memoryState = {
      activeUserId: memoryState.activeUserId,
      lastSyncedAt: response.serverTimestamp,
      ...nextCollections,
    };
    notifyDatabaseChanged();
  },

  getTasks(): TaskRecord[] {
    return Object.values(memoryState.tasks)
      .filter((t) => !t.deletedAt)
      .sort((a, b) => {
        if (a.priority !== b.priority) return b.priority - a.priority;
        return b.createdAt - a.createdAt;
      });
  },

  getTaskById(id: string): TaskRecord | undefined {
    return memoryState.tasks[id];
  },

  upsertTask(record: TaskRecord): void {
    memoryState.tasks[record.id] = normalizeTaskRecord({ ...record });
  },

  updateTask(id: string, patch: Partial<TaskRecord>): void {
    const existing = memoryState.tasks[id];
    if (!existing) return;
    memoryState.tasks[id] = normalizeTaskRecord({ ...existing, ...patch });
  },

  getHabits(): HabitRecord[] {
    return Object.values(memoryState.habits)
      .filter((h) => !h.deletedAt && !h.isArchived)
      .map(normalizeHabitRecord)
      .sort((a, b) => {
        if (a.streak !== b.streak) return b.streak - a.streak;
        return b.createdAt - a.createdAt;
      });
  },

  getHabitById(id: string): HabitRecord | undefined {
    const found = memoryState.habits[id];
    return found ? normalizeHabitRecord(found) : undefined;
  },

  upsertHabit(record: HabitRecord): void {
    memoryState.habits[record.id] = normalizeHabitRecord({ ...record });
  },

  updateHabit(id: string, patch: Partial<HabitRecord>): void {
    const existing = memoryState.habits[id];
    if (!existing) return;
    memoryState.habits[id] = normalizeHabitRecord({ ...existing, ...patch });
  },

  getHabitLogsForDate(dateKey: string): HabitLogRecord[] {
    return Object.values(memoryState.habitLogs)
      .filter((log) => log.dateKey === dateKey && !log.deletedAt)
      .map(normalizeHabitLogRecord);
  },

  getHabitLogsInRange(startDateKey: string, endDateKey: string): HabitLogRecord[] {
    return Object.values(memoryState.habitLogs)
      .filter(
        (log) =>
          !log.deletedAt &&
          log.dateKey >= startDateKey &&
          log.dateKey <= endDateKey
      )
      .map(normalizeHabitLogRecord);
  },

  getAllHabitLogs(): HabitLogRecord[] {
    return Object.values(memoryState.habitLogs)
      .filter((log) => !log.deletedAt)
      .map(normalizeHabitLogRecord);
  },

  getHabitLogById(id: string): HabitLogRecord | undefined {
    const found = memoryState.habitLogs[id];
    return found ? normalizeHabitLogRecord(found) : undefined;
  },

  upsertHabitLog(record: HabitLogRecord): void {
    memoryState.habitLogs[record.id] = normalizeHabitLogRecord({ ...record });
  },

  getHabitRewards(): HabitRewardRecord[] {
    return Object.values(memoryState.habitRewards)
      .filter((r) => !r.deletedAt)
      .sort((a, b) => {
        if (a.costPoints !== b.costPoints) return a.costPoints - b.costPoints;
        return b.createdAt - a.createdAt;
      });
  },

  getHabitRewardById(id: string): HabitRewardRecord | undefined {
    return memoryState.habitRewards[id];
  },

  upsertHabitReward(record: HabitRewardRecord): void {
    memoryState.habitRewards[record.id] = { ...record };
  },

  updateHabitReward(id: string, patch: Partial<HabitRewardRecord>): void {
    const existing = memoryState.habitRewards[id];
    if (!existing) return;
    memoryState.habitRewards[id] = { ...existing, ...patch };
  },

  getAllWorkBlocks(): WorkBlockRecord[] {
    return Object.values(memoryState.workBlocks)
      .filter((b) => !b.deletedAt)
      .map(normalizeWorkBlockRecord)
      .sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return a.startTime.localeCompare(b.startTime);
      });
  },

  getWorkBlocksForDate(dateKey: string): WorkBlockRecord[] {
    const allActive = Object.values(memoryState.workBlocks)
      .filter((b) => !b.deletedAt)
      .map(normalizeWorkBlockRecord);
    const exactRows = allActive.filter((b) => doesWorkBlockCoverDate(b, dateKey));
    const exactIds = new Set(exactRows.map((b) => b.id));
    const dow = getDayOfWeekFromKey(dateKey);

    const recurringRows = allActive.filter(
      (b) =>
        b.isRecurring &&
        !exactIds.has(b.id) &&
        b.dateKey <= dateKey &&
        parseRecurrenceDaysList(b.recurrenceDays).includes(dow)
    );

    return [...exactRows, ...recurringRows].sort((a, b) => {
      if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
      return a.startTime.localeCompare(b.startTime);
    });
  },

  getWorkBlockById(id: string): WorkBlockRecord | undefined {
    const found = memoryState.workBlocks[id];
    return found ? normalizeWorkBlockRecord(found) : undefined;
  },

  upsertWorkBlock(record: WorkBlockRecord): void {
    memoryState.workBlocks[record.id] = normalizeWorkBlockRecord({ ...record });
  },

  updateWorkBlock(id: string, patch: Partial<WorkBlockRecord>): void {
    const existing = memoryState.workBlocks[id];
    if (!existing) return;
    memoryState.workBlocks[id] = normalizeWorkBlockRecord({
      ...existing,
      ...patch,
    });
  },

  getShiftTemplates(): ShiftTemplateRecord[] {
    return Object.values(memoryState.shiftTemplates)
      .filter((t) => !t.deletedAt)
      .map(normalizeShiftTemplateRecord)
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.createdAt - b.createdAt;
      });
  },

  getShiftTemplateById(id: string): ShiftTemplateRecord | undefined {
    const found = memoryState.shiftTemplates[id];
    return found ? normalizeShiftTemplateRecord(found) : undefined;
  },

  upsertShiftTemplate(record: ShiftTemplateRecord): void {
    memoryState.shiftTemplates[record.id] = normalizeShiftTemplateRecord({
      ...record,
    });
  },

  updateShiftTemplate(id: string, patch: Partial<ShiftTemplateRecord>): void {
    const existing = memoryState.shiftTemplates[id];
    if (!existing) return;
    memoryState.shiftTemplates[id] = normalizeShiftTemplateRecord({
      ...existing,
      ...patch,
    });
  },

  getNotePages(): NotePageRecord[] {
    return Object.values(memoryState.notePages)
      .filter((p) => !p.deletedAt)
      .map(normalizeNotePageRecord)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return b.updatedAt - a.updatedAt;
      });
  },

  getDeletedNotePages(): NotePageRecord[] {
    return Object.values(memoryState.notePages)
      .filter((p) => Boolean(p.deletedAt))
      .map(normalizeNotePageRecord)
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  },

  getNotePageById(id: string): NotePageRecord | undefined {
    const found = memoryState.notePages[id];
    return found ? normalizeNotePageRecord(found) : undefined;
  },

  searchNotePages(query: string, limit = 20): NotePageRecord[] {
    return rankNotePagesInMemory(this.getNotePages(), query, limit);
  },

  upsertNotePage(record: NotePageRecord): void {
    memoryState.notePages[record.id] = normalizeNotePageRecord({ ...record });
  },

  updateNotePage(id: string, patch: Partial<NotePageRecord>): void {
    const existing = memoryState.notePages[id];
    if (!existing) return;
    memoryState.notePages[id] = normalizeNotePageRecord({ ...existing, ...patch });
  },

  getUniversityCourses(includeArchived = false): UniversityCourseRecord[] {
    return Object.values(memoryState.universityCourses)
      .filter((c) => !c.deletedAt && (includeArchived || !c.isArchived))
      .map(normalizeUniversityCourseRecord)
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.createdAt - b.createdAt;
      });
  },

  getUniversityCourseById(id: string): UniversityCourseRecord | undefined {
    const found = memoryState.universityCourses[id];
    return found ? normalizeUniversityCourseRecord(found) : undefined;
  },

  upsertUniversityCourse(record: UniversityCourseRecord): void {
    memoryState.universityCourses[record.id] = normalizeUniversityCourseRecord({
      ...record,
    });
  },

  updateUniversityCourse(
    id: string,
    patch: Partial<UniversityCourseRecord>
  ): void {
    const existing = memoryState.universityCourses[id];
    if (!existing) return;
    memoryState.universityCourses[id] = normalizeUniversityCourseRecord({
      ...existing,
      ...patch,
    });
  },

  getUniversityEvaluations(): UniversityEvaluationRecord[] {
    return Object.values(memoryState.universityEvaluations)
      .filter((e) => !e.deletedAt)
      .map(normalizeUniversityEvaluationRecord)
      .sort((a, b) => {
        if (a.startDate !== b.startDate) {
          return a.startDate.localeCompare(b.startDate);
        }
        if (a.endDate !== b.endDate) {
          return a.endDate.localeCompare(b.endDate);
        }
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.createdAt - b.createdAt;
      });
  },

  getUniversityEvaluationById(
    id: string
  ): UniversityEvaluationRecord | undefined {
    const found = memoryState.universityEvaluations[id];
    return found ? normalizeUniversityEvaluationRecord(found) : undefined;
  },

  upsertUniversityEvaluation(record: UniversityEvaluationRecord): void {
    memoryState.universityEvaluations[record.id] =
      normalizeUniversityEvaluationRecord({ ...record });
  },

  updateUniversityEvaluation(
    id: string,
    patch: Partial<UniversityEvaluationRecord>
  ): void {
    const existing = memoryState.universityEvaluations[id];
    if (!existing) return;
    memoryState.universityEvaluations[id] = normalizeUniversityEvaluationRecord({
      ...existing,
      ...patch,
    });
  },

  getMonthlyReports(): MonthlyReportRecord[] {
    return Object.values(memoryState.monthlyReports)
      .filter((r) => !r.deletedAt)
      .map(normalizeMonthlyReportRecord)
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  },

  getMonthlyReportById(id: string): MonthlyReportRecord | undefined {
    const found = memoryState.monthlyReports[id];
    return found ? normalizeMonthlyReportRecord(found) : undefined;
  },

  getMonthlyReportByMonth(monthKey: string): MonthlyReportRecord | undefined {
    const found = Object.values(memoryState.monthlyReports).find(
      (r) => !r.deletedAt && r.monthKey === monthKey
    );
    return found ? normalizeMonthlyReportRecord(found) : undefined;
  },

  upsertMonthlyReport(record: MonthlyReportRecord): void {
    memoryState.monthlyReports[record.id] = normalizeMonthlyReportRecord({
      ...record,
    });
  },

  updateMonthlyReport(id: string, patch: Partial<MonthlyReportRecord>): void {
    const existing = memoryState.monthlyReports[id];
    if (!existing) return;
    memoryState.monthlyReports[id] = normalizeMonthlyReportRecord({
      ...existing,
      ...patch,
    });
  },

  getPayrollSettings(userId?: string): PayrollSettingsRecord | undefined {
    const targetUserId = (userId || memoryState.activeUserId || '').trim();
    if (targetUserId) {
      const exact = memoryState.payrollSettings[targetUserId];
      if (exact && !exact.deletedAt) {
        return normalizePayrollSettingsRecord(exact);
      }
      const byUser = Object.values(memoryState.payrollSettings).find(
        (row) => !row.deletedAt && row.userId === targetUserId
      );
      if (byUser) return normalizePayrollSettingsRecord(byUser);
    }
    const anyActive = Object.values(memoryState.payrollSettings).find(
      (row) => !row.deletedAt
    );
    return anyActive ? normalizePayrollSettingsRecord(anyActive) : undefined;
  },

  upsertPayrollSettings(record: PayrollSettingsRecord): void {
    memoryState.payrollSettings[record.id] = normalizePayrollSettingsRecord({
      ...record,
    });
  },

  updatePayrollSettings(
    id: string,
    patch: Partial<PayrollSettingsRecord>
  ): void {
    const existing = memoryState.payrollSettings[id];
    if (!existing) return;
    memoryState.payrollSettings[id] = normalizePayrollSettingsRecord({
      ...existing,
      ...patch,
    });
  },

  getDirtyChangeset(): SyncChangeset {
    return {
      tasks: Object.values(memoryState.tasks).filter((r) => r.isDirty),
      habits: Object.values(memoryState.habits).filter((r) => r.isDirty),
      habitLogs: Object.values(memoryState.habitLogs).filter((r) => r.isDirty),
      habitRewards: Object.values(memoryState.habitRewards).filter((r) => r.isDirty),
      workBlocks: Object.values(memoryState.workBlocks).filter((r) => r.isDirty),
      shiftTemplates: Object.values(memoryState.shiftTemplates).filter((r) => r.isDirty),
      notePages: Object.values(memoryState.notePages).filter((r) => r.isDirty),
      universityCourses: Object.values(memoryState.universityCourses).filter(
        (r) => r.isDirty
      ),
      universityEvaluations: Object.values(
        memoryState.universityEvaluations
      ).filter((r) => r.isDirty),
      monthlyReports: Object.values(memoryState.monthlyReports).filter(
        (r) => r.isDirty
      ),
      payrollSettings: Object.values(memoryState.payrollSettings).filter(
        (r) => r.isDirty
      ),
    };
  },

  countDirtyRecords(): number {
    const dirty = this.getDirtyChangeset();
    return (
      dirty.tasks.length +
      dirty.habits.length +
      dirty.habitLogs.length +
      dirty.habitRewards.length +
      dirty.workBlocks.length +
      dirty.shiftTemplates.length +
      dirty.notePages.length +
      (dirty.universityCourses?.length ?? 0) +
      (dirty.universityEvaluations?.length ?? 0) +
      (dirty.monthlyReports?.length ?? 0) +
      (dirty.payrollSettings?.length ?? 0)
    );
  },

  applySyncBatchResponse(sent: SyncChangeset, response: SyncBatchResponse): void {
    let didChange = false;

    const markSentClean = <T extends { id: string; updatedAt: number; isDirty: boolean }>(
      sentItems: T[] | undefined,
      collection: Record<string, T>
    ) => {
      for (const item of sentItems ?? []) {
        const current = collection[item.id];
        if (current && current.updatedAt === item.updatedAt && current.isDirty) {
          current.isDirty = false;
          didChange = true;
        }
      }
    };

    const mergeRemote = <T extends { id: string; updatedAt: number; isDirty: boolean }>(
      remoteItems: T[] | undefined,
      collection: Record<string, T>,
      normalize: (row: T) => T
    ) => {
      for (const remoteItem of remoteItems ?? []) {
        const localRow = collection[remoteItem.id];
        if (!localRow) {
          collection[remoteItem.id] = normalize({
            ...remoteItem,
            isDirty: false,
          });
          didChange = true;
        } else if (localRow.isDirty) {
          const bumped = Math.max(localRow.updatedAt, remoteItem.updatedAt + 1);
          if (bumped !== localRow.updatedAt) {
            localRow.updatedAt = bumped;
            didChange = true;
          }
        } else if (remoteItem.updatedAt >= localRow.updatedAt) {
          const nextRow = normalize({
            ...remoteItem,
            isDirty: false,
          });
          if (
            remoteItem.updatedAt > localRow.updatedAt ||
            JSON.stringify(nextRow) !== JSON.stringify(localRow)
          ) {
            collection[remoteItem.id] = nextRow;
            didChange = true;
          }
        }
      }
    };

    markSentClean(sent.tasks, memoryState.tasks);
    markSentClean(sent.habits, memoryState.habits);
    markSentClean(sent.habitLogs, memoryState.habitLogs);
    markSentClean(sent.habitRewards, memoryState.habitRewards);
    markSentClean(sent.workBlocks, memoryState.workBlocks);
    markSentClean(sent.shiftTemplates, memoryState.shiftTemplates);
    markSentClean(sent.notePages, memoryState.notePages);
    markSentClean(sent.universityCourses, memoryState.universityCourses);
    markSentClean(sent.universityEvaluations, memoryState.universityEvaluations);
    markSentClean(sent.monthlyReports, memoryState.monthlyReports);
    markSentClean(sent.payrollSettings, memoryState.payrollSettings);

    mergeRemote(response.changes.tasks, memoryState.tasks, normalizeTaskRecord);
    mergeRemote(response.changes.habits, memoryState.habits, normalizeHabitRecord);
    mergeRemote(
      response.changes.habitLogs,
      memoryState.habitLogs,
      normalizeHabitLogRecord
    );
    mergeRemote(response.changes.habitRewards, memoryState.habitRewards, (r) => r);
    mergeRemote(
      response.changes.workBlocks,
      memoryState.workBlocks,
      normalizeWorkBlockRecord
    );
    mergeRemote(
      response.changes.shiftTemplates,
      memoryState.shiftTemplates,
      normalizeShiftTemplateRecord
    );
    mergeRemote(
      response.changes.notePages,
      memoryState.notePages,
      normalizeNotePageRecord
    );
    mergeRemote(
      response.changes.universityCourses,
      memoryState.universityCourses,
      normalizeUniversityCourseRecord
    );
    mergeRemote(
      response.changes.universityEvaluations,
      memoryState.universityEvaluations,
      normalizeUniversityEvaluationRecord
    );
    mergeRemote(
      response.changes.monthlyReports,
      memoryState.monthlyReports,
      normalizeMonthlyReportRecord
    );
    mergeRemote(
      response.changes.payrollSettings,
      memoryState.payrollSettings,
      normalizePayrollSettingsRecord
    );

    memoryState.lastSyncedAt = Math.max(
      memoryState.lastSyncedAt,
      response.serverTimestamp
    );
    if (didChange) {
      notifyDatabaseChanged();
    }
  },
};
