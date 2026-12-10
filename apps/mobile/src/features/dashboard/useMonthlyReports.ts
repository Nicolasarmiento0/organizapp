import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import type { MonthlyReportRecord } from '@organiza/shared/schema';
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

export interface UseMonthlyReportsResult {
  reports: MonthlyReportRecord[];
  selectedReport: MonthlyReportRecord | null;
  selectedDetails: MonthlyReportDetails;
  selectedMonthKey: string | null;
  canGoPrev: boolean;
  canGoNext: boolean;
  nextReportInfo: NextMonthlyReportInfo;
  goToPrevReport: () => void;
  goToNextReport: () => void;
  selectReportMonth: (monthKey: string) => void;
}

/**
 * Gestiona el ciclo de vida de los Reportes Mensuales:
 * - Lee los reportes persistidos y sincronizados desde `localStore`.
 * - Genera/actualiza automáticamente el reporte del mes en curso cuando llega
 *   el día de corte (día 30 de cada mes, o 28 en febrero) una vez hidratada la nube.
 * - Permite navegar mes a mes por todos los reportes generados.
 */
export function useMonthlyReports(userId = ''): UseMonthlyReportsResult {
  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [reports, setReports] = useState<MonthlyReportRecord[]>(() =>
    localStore.getMonthlyReports()
  );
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

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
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
      const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          refreshDateKey();
        }
      });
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
      setReports(localStore.getMonthlyReports());
      setStoreRevision((rev) => rev + 1);
    };
    syncLocal();
    return subscribeDatabaseChanges(syncLocal);
  }, []);

  useEffect(() => {
    return subscribeSyncStatus((snapshot: SyncStatusSnapshot) => {
      setIsHydrated(snapshot.isHydrated);
    });
  }, []);

  // Generación / refresco automático exclusivamente en el día de corte (30 o 28 feb)
  useEffect(() => {
    const cleanUserId = userId.trim();
    if (!cleanUserId || !isHydrated) {
      return;
    }

    const dueCheck = isMonthlyReportDueForDate(todayKey);
    if (!dueCheck.due) {
      return;
    }

    const computed = computeMonthlyReportSnapshot({
      userId: cleanUserId,
      monthKey: dueCheck.monthKey,
      asOfDateKey: todayKey,
      timeZone: getDeviceTimezone(),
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
        workedHolidaysCount: computed.workedHolidaysCount,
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
        workedHolidaysCount: computed.workedHolidaysCount,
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
  }, [userId, isHydrated, todayKey, storeRevision]);

  // Mantener selección válida (por defecto el reporte más reciente)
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

  const nextReportInfo = useMemo(
    () => getNextMonthlyReportInfo(todayKey),
    [todayKey]
  );

  return {
    reports,
    selectedReport,
    selectedDetails,
    selectedMonthKey: selectedReport?.monthKey ?? null,
    canGoPrev,
    canGoNext,
    nextReportInfo,
    goToPrevReport,
    goToNextReport,
    selectReportMonth,
  };
}
