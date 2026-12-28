import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import type {
  MonthlyReportRecord,
  PayrollSettingsRecord,
} from '@organiza/shared/schema';
import {
  computeMonthlyReportSnapshot,
  getNextMonthlyReportInfo,
  hasMonthlyReportMetricsChanged,
  isMonthlyReportDueForDate,
  parseMonthlyReportDetails,
  type MonthlyReportDetails,
  type NextMonthlyReportInfo,
} from '@organiza/shared/monthlyReports';
import {
  resolveActivePayrollPeriodForDate,
  resolveEffectivePayrollConfig,
  type EffectivePayrollConfig,
  type PayrollCutoffOverride,
  type PayrollCutoffOverridesMap,
  type ResolvedPayrollPeriod,
} from '@organiza/shared/payrollPeriod';
import {
  getTodayDateKey,
  localStore,
  nextMonotonicTimestamp,
  notifyDatabaseChanged,
  subscribeDatabaseChanges,
} from '../../db/client';
import {
  subscribeSyncStatus,
  triggerBackgroundSync,
  type SyncStatusSnapshot,
} from '../../db/sync';
import { getDeviceTimezone } from '../university/universityUtils';

export interface SavePayrollSettingsInput {
  defaultCutoffDay?: number;
  cutoffOverrides?: PayrollCutoffOverridesMap;
  weeklyHoursRegime?: number;
  ordinaryHourlyRate?: number;
  overtimeMultiplierPercent?: number;
  customOvertimeHourlyRate?: number | null;
}

export interface UseMonthlyReportsResult {
  reports: MonthlyReportRecord[];
  selectedReport: MonthlyReportRecord | null;
  selectedDetails: MonthlyReportDetails;
  selectedMonthKey: string | null;
  isSelectedReportLive: boolean;
  activePayrollPeriod: ResolvedPayrollPeriod;
  payrollConfig: EffectivePayrollConfig;
  canGoPrev: boolean;
  canGoNext: boolean;
  nextReportInfo: NextMonthlyReportInfo;
  goToPrevReport: () => void;
  goToNextReport: () => void;
  selectReportMonth: (monthKey: string) => void;
  savePayrollSettings: (patch: SavePayrollSettingsInput) => void;
  updateMonthCutoffOverride: (
    monthKey: string,
    override: PayrollCutoffOverride | null
  ) => void;
}

/**
 * Gestiona el ciclo de vida de los Reportes Mensuales + Período Laboral en Vivo:
 * - Siempre calcula en vivo el período laboral activo (`activePayrollPeriod`, por defecto
 *   cierre día 28 con arrastre automático de días 29–31 al mes siguiente) para ver horas extras
 *   y monto CLP acumulado antes del cierre.
 * - Persiste y sincroniza automáticamente cada mes al llegar a su fecha de cierre.
 * - Permite modificar el día de cierre global o por mes específico y las tarifas CLP,
 *   recalculando de inmediato todos los reportes afectados.
 */
export function useMonthlyReports(userId = ''): UseMonthlyReportsResult {
  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [savedReports, setSavedReports] = useState<MonthlyReportRecord[]>(() =>
    localStore.getMonthlyReports()
  );
  const [payrollRecord, setPayrollRecord] = useState<
    PayrollSettingsRecord | undefined
  >(() => localStore.getPayrollSettings(userId));
  const [storeRevision, setStoreRevision] = useState(0);
  const [isHydrated, setIsHydrated] = useState(false);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  // Actualizar la fecha local si el usuario deja la app abierta al cambiar de día
  useEffect(() => {
    const refreshDateKey = () => {
      const nextKey = getTodayDateKey();
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    };

    const intervalId = setInterval(refreshDateKey, 60_000);
    const unsubs: Array<() => void> = [() => clearInterval(intervalId)];

    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof document !== 'undefined'
    ) {
      const onVisibility = () => {
        if (document.visibilityState === 'visible') {
          refreshDateKey();
        }
      };
      window.addEventListener('focus', refreshDateKey);
      document.addEventListener('visibilitychange', onVisibility);
      unsubs.push(() => {
        window.removeEventListener('focus', refreshDateKey);
        document.removeEventListener('visibilitychange', onVisibility);
      });
    } else {
      const sub = AppState.addEventListener(
        'change',
        (nextState: AppStateStatus) => {
          if (nextState === 'active') {
            refreshDateKey();
          }
        }
      );
      unsubs.push(() => sub.remove());
    }

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, []);

  useEffect(() => {
    const syncLocal = () => {
      setSavedReports(localStore.getMonthlyReports());
      setPayrollRecord(localStore.getPayrollSettings(userId));
      setStoreRevision((rev) => rev + 1);
    };
    syncLocal();
    return subscribeDatabaseChanges(syncLocal);
  }, [userId]);

  useEffect(() => {
    return subscribeSyncStatus((snapshot: SyncStatusSnapshot) => {
      setIsHydrated(snapshot.isHydrated);
    });
  }, []);

  const payrollConfig = useMemo(
    () => resolveEffectivePayrollConfig(payrollRecord),
    [payrollRecord]
  );

  const activePayrollPeriod = useMemo(
    () => resolveActivePayrollPeriodForDate(todayKey, payrollConfig),
    [todayKey, payrollConfig]
  );

  // Recalcular / persistir el mes en curso cuando ya alcanzó su fecha de cierre configurada
  useEffect(() => {
    const cleanUserId = userId.trim();
    if (!cleanUserId || !isHydrated) {
      return;
    }

    const dueCheck = isMonthlyReportDueForDate(todayKey, payrollRecord);
    if (!dueCheck.due) {
      return;
    }

    const computed = computeMonthlyReportSnapshot({
      userId: cleanUserId,
      monthKey: dueCheck.monthKey,
      asOfDateKey: todayKey,
      timeZone: getDeviceTimezone(),
      payrollSettings: payrollRecord ?? null,
      workBlocks: localStore.getAllWorkBlocks(),
      habits: localStore.getHabits(),
      habitLogs: localStore.getAllHabitLogs(),
      tasks: localStore.getTasks(),
      universityCourses: localStore.getUniversityCourses(true),
      universityEvaluations: localStore.getUniversityEvaluations(),
    });

    const existing = localStore.getMonthlyReportByMonth(dueCheck.monthKey);
    if (!existing) {
      const now = nextMonotonicTimestamp();
      localStore.upsertMonthlyReport({
        id: computed.id,
        userId: computed.userId,
        monthKey: computed.monthKey,
        cutoffDateKey: computed.cutoffDateKey,
        periodStartDateKey: computed.periodStartDateKey,
        periodEndDateKey: computed.periodEndDateKey,
        workedHolidaysCount: computed.workedHolidaysCount,
        extraShiftsDaysCount: computed.extraShiftsDaysCount,
        extraMinutesTotal: computed.extraMinutesTotal,
        estimatedOvertimePayClp: computed.estimatedOvertimePayClp,
        eventsCount: computed.eventsCount,
        habitsCompletionPercent: computed.habitsCompletionPercent,
        habitsCompletedCount: computed.habitsCompletedCount,
        habitsScheduledCount: computed.habitsScheduledCount,
        evaluationsCompleted: computed.evaluationsCompleted,
        evaluationsTotal: computed.evaluationsTotal,
        remindersCompleted: computed.remindersCompleted,
        remindersTotal: computed.remindersTotal,
        summaryText: computed.summaryText,
        detailsJson: computed.detailsJson,
        generatedAt: now,
        isDirty: true,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      notifyDatabaseChanged();
      triggerBackgroundSync(400);
      return;
    }

    if (hasMonthlyReportMetricsChanged(existing, computed)) {
      const now = nextMonotonicTimestamp(existing.updatedAt);
      localStore.updateMonthlyReport(existing.id, {
        cutoffDateKey: computed.cutoffDateKey,
        periodStartDateKey: computed.periodStartDateKey,
        periodEndDateKey: computed.periodEndDateKey,
        workedHolidaysCount: computed.workedHolidaysCount,
        extraShiftsDaysCount: computed.extraShiftsDaysCount,
        extraMinutesTotal: computed.extraMinutesTotal,
        estimatedOvertimePayClp: computed.estimatedOvertimePayClp,
        eventsCount: computed.eventsCount,
        habitsCompletionPercent: computed.habitsCompletionPercent,
        habitsCompletedCount: computed.habitsCompletedCount,
        habitsScheduledCount: computed.habitsScheduledCount,
        evaluationsCompleted: computed.evaluationsCompleted,
        evaluationsTotal: computed.evaluationsTotal,
        remindersCompleted: computed.remindersCompleted,
        remindersTotal: computed.remindersTotal,
        summaryText: computed.summaryText,
        detailsJson: computed.detailsJson,
        generatedAt: now,
        isDirty: true,
        updatedAt: now,
      });
      notifyDatabaseChanged();
      triggerBackgroundSync(500);
    }
  }, [userId, isHydrated, todayKey, storeRevision, payrollRecord]);

  // Reporte EN VIVO para el período laboral activo (siempre visible, sin esperar al cierre)
  const liveActiveReport = useMemo<MonthlyReportRecord | null>(() => {
    const cleanUserId = userId.trim() || localStore.getActiveUserId();
    if (!cleanUserId) return null;

    const computed = computeMonthlyReportSnapshot({
      userId: cleanUserId,
      monthKey: activePayrollPeriod.monthKey,
      asOfDateKey: todayKey,
      timeZone: getDeviceTimezone(),
      payrollSettings: payrollRecord ?? null,
      workBlocks: localStore.getAllWorkBlocks(),
      habits: localStore.getHabits(),
      habitLogs: localStore.getAllHabitLogs(),
      tasks: localStore.getTasks(),
      universityCourses: localStore.getUniversityCourses(true),
      universityEvaluations: localStore.getUniversityEvaluations(),
    });

    const now = Date.now();
    return {
      id: computed.id,
      userId: computed.userId,
      monthKey: computed.monthKey,
      cutoffDateKey: computed.cutoffDateKey,
      periodStartDateKey: computed.periodStartDateKey,
      periodEndDateKey: computed.periodEndDateKey,
      workedHolidaysCount: computed.workedHolidaysCount,
      extraShiftsDaysCount: computed.extraShiftsDaysCount,
      extraMinutesTotal: computed.extraMinutesTotal,
      estimatedOvertimePayClp: computed.estimatedOvertimePayClp,
      eventsCount: computed.eventsCount,
      habitsCompletionPercent: computed.habitsCompletionPercent,
      habitsCompletedCount: computed.habitsCompletedCount,
      habitsScheduledCount: computed.habitsScheduledCount,
      evaluationsCompleted: computed.evaluationsCompleted,
      evaluationsTotal: computed.evaluationsTotal,
      remindersCompleted: computed.remindersCompleted,
      remindersTotal: computed.remindersTotal,
      summaryText: computed.summaryText,
      detailsJson: computed.detailsJson,
      generatedAt: now,
      isDirty: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, activePayrollPeriod.monthKey, todayKey, payrollRecord, storeRevision]);

  // Combinar historial guardado + período activo en vivo (el período activo siempre usa el cálculo en vivo más reciente)
  const reports = useMemo<MonthlyReportRecord[]>(() => {
    const byMonth = new Map<string, MonthlyReportRecord>();
    for (const rep of savedReports) {
      byMonth.set(rep.monthKey, rep);
    }
    if (liveActiveReport) {
      byMonth.set(liveActiveReport.monthKey, liveActiveReport);
    }
    return Array.from(byMonth.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );
  }, [savedReports, liveActiveReport]);

  // Mantener selección válida (por defecto el período activo/más reciente)
  useEffect(() => {
    if (reports.length === 0) {
      setSelectedMonthKey(null);
      return;
    }
    setSelectedMonthKey((prev) => {
      if (prev && reports.some((r) => r.monthKey === prev)) {
        return prev;
      }
      return reports[reports.length - 1]?.monthKey ?? null;
    });
  }, [reports]);

  const selectedIndex = useMemo(() => {
    if (reports.length === 0) return -1;
    if (!selectedMonthKey) return reports.length - 1;
    const idx = reports.findIndex((r) => r.monthKey === selectedMonthKey);
    return idx >= 0 ? idx : reports.length - 1;
  }, [reports, selectedMonthKey]);

  const selectedReport =
    selectedIndex >= 0 ? (reports[selectedIndex] ?? null) : null;

  const selectedDetails = useMemo(
    () => parseMonthlyReportDetails(selectedReport?.detailsJson),
    [selectedReport?.detailsJson]
  );

  const isSelectedReportLive = useMemo(() => {
    if (!selectedReport) return false;
    const endKey =
      selectedReport.periodEndDateKey || selectedReport.cutoffDateKey;
    return (
      selectedReport.monthKey === activePayrollPeriod.monthKey &&
      todayKey < endKey
    );
  }, [selectedReport, activePayrollPeriod.monthKey, todayKey]);

  const canGoPrev = selectedIndex > 0;
  const canGoNext = selectedIndex >= 0 && selectedIndex < reports.length - 1;

  const goToPrevReport = useCallback(() => {
    if (selectedIndex <= 0) return;
    const prevReport = reports[selectedIndex - 1];
    if (prevReport) {
      setSelectedMonthKey(prevReport.monthKey);
    }
  }, [reports, selectedIndex]);

  const goToNextReport = useCallback(() => {
    if (selectedIndex < 0 || selectedIndex >= reports.length - 1) return;
    const nextReport = reports[selectedIndex + 1];
    if (nextReport) {
      setSelectedMonthKey(nextReport.monthKey);
    }
  }, [reports, selectedIndex]);

  const selectReportMonth = useCallback(
    (monthKey: string) => {
      if (reports.some((r) => r.monthKey === monthKey)) {
        setSelectedMonthKey(monthKey);
      }
    },
    [reports]
  );

  // Recalcula todos los reportes persistidos existentes cuando cambian las tarifas o fechas de cierre
  const recomputePersistedReports = useCallback(
    (cleanUserId: string, nextSettings: PayrollSettingsRecord) => {
      const persisted = localStore.getMonthlyReports();
      if (persisted.length === 0) return;

      const workBlocks = localStore.getAllWorkBlocks();
      const habits = localStore.getHabits();
      const habitLogs = localStore.getAllHabitLogs();
      const tasks = localStore.getTasks();
      const courses = localStore.getUniversityCourses(true);
      const evaluations = localStore.getUniversityEvaluations();
      const tz = getDeviceTimezone();

      let ts = nextMonotonicTimestamp(nextSettings.updatedAt);
      for (const existing of persisted) {
        const computed = computeMonthlyReportSnapshot({
          userId: cleanUserId,
          monthKey: existing.monthKey,
          timeZone: tz,
          payrollSettings: nextSettings,
          workBlocks,
          habits,
          habitLogs,
          tasks,
          universityCourses: courses,
          universityEvaluations: evaluations,
        });

        if (hasMonthlyReportMetricsChanged(existing, computed)) {
          ts = nextMonotonicTimestamp(Math.max(ts, existing.updatedAt));
          localStore.updateMonthlyReport(existing.id, {
            cutoffDateKey: computed.cutoffDateKey,
            periodStartDateKey: computed.periodStartDateKey,
            periodEndDateKey: computed.periodEndDateKey,
            workedHolidaysCount: computed.workedHolidaysCount,
            extraShiftsDaysCount: computed.extraShiftsDaysCount,
            extraMinutesTotal: computed.extraMinutesTotal,
            estimatedOvertimePayClp: computed.estimatedOvertimePayClp,
            eventsCount: computed.eventsCount,
            habitsCompletionPercent: computed.habitsCompletionPercent,
            habitsCompletedCount: computed.habitsCompletedCount,
            habitsScheduledCount: computed.habitsScheduledCount,
            evaluationsCompleted: computed.evaluationsCompleted,
            evaluationsTotal: computed.evaluationsTotal,
            remindersCompleted: computed.remindersCompleted,
            remindersTotal: computed.remindersTotal,
            summaryText: computed.summaryText,
            detailsJson: computed.detailsJson,
            generatedAt: ts,
            isDirty: true,
            updatedAt: ts,
          });
        }
      }
    },
    []
  );

  const savePayrollSettings = useCallback(
    (patch: SavePayrollSettingsInput) => {
      const cleanUserId = (userId || localStore.getActiveUserId()).trim();
      if (!cleanUserId) return;

      const existing = localStore.getPayrollSettings(cleanUserId);
      const current = resolveEffectivePayrollConfig(existing);
      const now = nextMonotonicTimestamp(existing?.updatedAt);

      const nextRecord: PayrollSettingsRecord = {
        id: cleanUserId,
        userId: cleanUserId,
        defaultCutoffDay:
          patch.defaultCutoffDay !== undefined
            ? Math.max(1, Math.min(31, Math.trunc(patch.defaultCutoffDay)))
            : current.defaultCutoffDay,
        cutoffOverridesJson: JSON.stringify(
          patch.cutoffOverrides !== undefined
            ? patch.cutoffOverrides
            : current.cutoffOverrides
        ),
        weeklyHoursRegime:
          patch.weeklyHoursRegime !== undefined
            ? Math.max(1, Math.min(60, Math.trunc(patch.weeklyHoursRegime)))
            : current.weeklyHoursRegime,
        ordinaryHourlyRate:
          patch.ordinaryHourlyRate !== undefined
            ? Math.max(0, Math.round(patch.ordinaryHourlyRate))
            : current.ordinaryHourlyRate,
        overtimeMultiplierPercent:
          patch.overtimeMultiplierPercent !== undefined
            ? Math.max(
                100,
                Math.min(400, Math.round(patch.overtimeMultiplierPercent))
              )
            : current.overtimeMultiplierPercent,
        customOvertimeHourlyRate:
          patch.customOvertimeHourlyRate !== undefined
            ? patch.customOvertimeHourlyRate && patch.customOvertimeHourlyRate > 0
              ? Math.round(patch.customOvertimeHourlyRate)
              : null
            : current.customOvertimeHourlyRate,
        isDirty: true,
        deletedAt: null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      localStore.upsertPayrollSettings(nextRecord);
      recomputePersistedReports(cleanUserId, nextRecord);
      notifyDatabaseChanged();
      triggerBackgroundSync(250);
    },
    [userId, recomputePersistedReports]
  );

  const updateMonthCutoffOverride = useCallback(
    (monthKey: string, override: PayrollCutoffOverride | null) => {
      const nextOverrides = { ...payrollConfig.cutoffOverrides };
      if (override) {
        nextOverrides[monthKey] = override;
      } else {
        delete nextOverrides[monthKey];
      }
      savePayrollSettings({ cutoffOverrides: nextOverrides });
    },
    [payrollConfig.cutoffOverrides, savePayrollSettings]
  );

  const nextReportInfo = useMemo(
    () => getNextMonthlyReportInfo(todayKey, payrollRecord),
    [todayKey, payrollRecord]
  );

  return {
    reports,
    selectedReport,
    selectedDetails,
    selectedMonthKey: selectedReport?.monthKey ?? null,
    isSelectedReportLive,
    activePayrollPeriod,
    payrollConfig,
    canGoPrev,
    canGoNext,
    nextReportInfo,
    goToPrevReport,
    goToNextReport,
    selectReportMonth,
    savePayrollSettings,
    updateMonthCutoffOverride,
  };
}
